/**
 * Quickwright application store (Zustand).
 *
 * The project is the single source of truth for content. A small slice of UI state
 * (active tab, docks, selection, modals) lives alongside it. Edits go through actions
 * so undo/redo, autosave and selection always stay in sync.
 */
import { create } from 'zustand';
import type {
  AnyTrack,
  AspectPreset,
  AudioAsset,
  AudioClip,
  BackgroundLayer,
  BeatGrid,
  BodyTrack,
  BodyType,
  CameraPose,
  CameraTrack,
  Character,
  EasingType,
  FaceSlot,
  FaceTrack,
  FaceVariant,
  IKTrack,
  ImageAsset,
  Keyframe,
  Marker,
  PartPose,
  PartRest,
  PartTrack,
  Project,
  Rig,
  RigLibraryEntry,
  RigPart,
  RotationLimit,
  Vec2,
} from './lib/types';
import { BODY_TYPE_INFO, DEFAULT_CAMERA, DEFAULT_PART_POSE, FACE_SLOTS, PART_ROLE_LABELS, faceSlotOffset } from './lib/types';
import { uid, nowIso } from './lib/ids';
import { clamp, matApply, matCompose } from './lib/math';
import {
  aspectDimensions,
  aspectFromSize,
  cloneRigWithNewIds,
  collectRigImages,
  convertRigBodyType,
  createBlankCharacter,
  createBlankProject,
  createScaffoldRig,
  defaultIKTarget,
  faceStateForRig,
  mergeRigIntoProject,
  partArtSize,
  pruneCharacterTracks,
  pruneRigTracks,
} from './lib/templates';
import {
  findBodyTrack,
  findCameraTrack,
  findFaceTrack,
  findIKTrack,
  findPartTrack,
  sampleTrack,
} from './lib/evaluate';
import { computeReparentRest, swapZ } from './lib/rigUtils';
import { saveRigLibrary } from './lib/storage';

export type TabId = 'animate' | 'rig' | 'audio' | 'backgrounds' | 'draw' | 'futures';
export type DockPanel = 'layers' | 'assets' | 'properties';
export type StageViewMode = 'art' | 'rig' | 'split';
export type StageTool = 'select' | 'camera' | 'move';
export type ModalId = 'new' | 'newCharacter' | 'export' | 'about' | 'rigLibrary' | 'shortcuts' | null;
export type MobileSheet = DockPanel | 'clip' | 'key' | null;
export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error';

export interface KeyRef {
  trackId: string;
  keyId: string;
}

interface ClipboardEntry {
  trackId: string;
  timeOffset: number;
  value: unknown;
  easing: EasingType;
  bezier?: [number, number, number, number];
}

type Snapshot = Pick<
  Project,
  | 'name'
  | 'settings'
  | 'characters'
  | 'activeCharacterId'
  | 'tracks'
  | 'audioClips'
  | 'beatGrid'
  | 'beatSnap'
  | 'backgrounds'
  | 'markers'
>;

export interface PartPatch {
  name?: string;
  role?: RigPart['role'];
  imageId?: string | null;
  parentId?: string | null;
  z?: number;
  visible?: boolean;
  tint?: string;
  flipX?: boolean;
  extra?: boolean;
  rest?: Partial<PartRest>;
  pivot?: Partial<Vec2>;
  bone?: Partial<Vec2>;
  slotSize?: { w: number; h: number };
  artScale?: number;
  rotationLimit?: RotationLimit | null;
}

export interface ToastItem {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'error';
}

export interface QuickState {
  project: Project;
  time: number;
  playing: boolean;
  loop: boolean;

  history: { past: Snapshot[]; future: Snapshot[]; labels: string[] };
  lastCoalesce: { key: string; at: number } | null;

  // Selection
  selectedPartId: string | null;
  selectedKeys: KeyRef[];
  selectedChainId: string | null;
  selectedClipId: string | null;
  selectedLayerId: string | null;
  selectedMarkerId: string | null;
  clipboardKeys: ClipboardEntry[] | null;

  // Workspace UI
  tab: TabId;
  viewMode: StageViewMode;
  stageTool: StageTool;
  leftDock: DockPanel[];
  rightDock: DockPanel[];
  leftActive: DockPanel | null;
  rightActive: DockPanel | null;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  timelineCollapsed: boolean;
  leftWidth: number;
  rightWidth: number;
  timelineHeight: number;
  mobileSheet: MobileSheet;
  modal: ModalId;
  library: RigLibraryEntry[];
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  toasts: ToastItem[];

  // History & project actions
  pushHistory: (label: string, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;
  replaceProject: (project: Project) => void;
  newBlankProject: (name: string, bodyType: BodyType, aspect: AspectPreset, customW?: number, customH?: number) => void;
  changeBodyType: (bodyType: BodyType) => void;
  renameProject: (name: string) => void;
  updateSettings: (patch: Partial<Project['settings']>, opts?: { coalesce?: string }) => void;

  // Transport
  setTime: (t: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  stop: () => void;
  toggleLoop: () => void;
  toggleBeatSnap: () => void;

  // UI
  setTab: (tab: TabId) => void;
  setViewMode: (mode: StageViewMode) => void;
  setStageTool: (tool: StageTool) => void;
  activateDockPanel: (side: 'left' | 'right', panel: DockPanel) => void;
  moveDockPanel: (panel: DockPanel, to: 'left' | 'right') => void;
  toggleDockCollapsed: (side: 'left' | 'right') => void;
  setDockWidth: (side: 'left' | 'right', width: number) => void;
  setTimelineCollapsed: (collapsed: boolean) => void;
  setTimelineHeight: (height: number) => void;
  setMobileSheet: (sheet: MobileSheet) => void;
  openModal: (modal: ModalId) => void;
  closeModal: () => void;
  setLibrary: (entries: RigLibraryEntry[]) => void;
  setSaveStatus: (status: SaveStatus, at?: number) => void;
  showToast: (message: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;

  // Selection
  selectPart: (partId: string | null, opts?: { keepKeys?: boolean }) => void;
  selectChain: (chainId: string | null) => void;
  selectKey: (trackId: string, keyId: string, additive?: boolean) => void;
  setSelectedKeys: (keys: KeyRef[]) => void;
  clearSelection: () => void;
  selectClip: (clipId: string | null) => void;
  selectLayer: (layerId: string | null) => void;
  selectMarker: (markerId: string | null) => void;

  // Characters & bodies
  setActiveCharacter: (id: string) => void;
  addCharacter: (name: string, bodyType: BodyType) => void;
  updateCharacter: (id: string, patch: Partial<Pick<Character, 'name' | 'origin' | 'scale'>>, opts?: { coalesce?: string }) => void;
  deleteCharacter: (id: string) => void;
  switchBody: (rigId: string, makeKey: boolean) => void;
  renameBody: (rigId: string, name: string) => void;
  duplicateBody: (rigId: string) => void;
  deleteBody: (rigId: string) => void;
  addBlankBody: () => void;
  saveRigToLibrary: (rigId?: string) => void;
  deleteLibraryEntry: (entryId: string) => void;
  importRigFromLibrary: (entryId: string) => void;
  replaceCurrentBodyFromLibrary: (entryId: string) => void;

  // Images & assets
  addImageOnly: (asset: ImageAsset) => void;
  assignImageToPart: (partId: string, asset: ImageAsset | null, existingImageId?: string) => void;
  deleteImageAsset: (imageId: string) => boolean;
  assignImageToFaceVariant: (slot: FaceSlot, variantId: string, asset: ImageAsset | null, existingImageId?: string) => void;

  // Rig editing (rest pose)
  updatePart: (partId: string, patch: PartPatch, opts?: { label?: string; coalesce?: string }) => void;
  movePivot: (partId: string, pivot: Vec2) => void;
  addExtraPart: () => void;
  deletePart: (partId: string) => void;
  setPartParent: (partId: string, parentId: string | null) => void;
  movePartZ: (partId: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  updateRigFace: (patch: Partial<{ parentPartId: string | null; offset: Partial<Vec2>; scale: number; slotOffsets: Partial<Record<FaceSlot, Partial<Vec2>>> }>) => void;
  setFaceVariant: (slot: FaceSlot, variantId: string, makeKey: boolean) => void;
  addFaceVariant: (slot: FaceSlot, name: string, asset: ImageAsset | null, makeKey?: boolean) => void;
  renameFaceVariant: (slot: FaceSlot, variantId: string, name: string) => void;
  removeFaceVariant: (slot: FaceSlot, variantId: string) => void;
  addIKChain: (lowerPartId?: string) => void;
  updateIKChain: (chainId: string, patch: Partial<{ name: string; enabled: boolean; bend: 1 | -1 }>) => void;
  removeIKChain: (chainId: string) => void;
  setIKTarget: (chainId: string, target: Vec2, mode: 'rest' | 'key', coalesce?: string) => void;

  // Animation
  upsertPartKey: (characterId: string, partId: string, pose: PartPose, opts?: { label?: string; coalesce?: string }) => void;
  addKeyForPart: (characterId: string, partId: string) => void;
  setFaceKey: (slot: FaceSlot, variantId: string) => void;
  setCamera: (pose: CameraPose, opts?: { label?: string; coalesce?: string }) => void;
  updateKeyframe: (trackId: string, keyId: string, patch: { time?: number; easing?: EasingType; bezier?: [number, number, number, number]; value?: unknown }, opts?: { coalesce?: string }) => void;
  deleteKeys: (refs: KeyRef[]) => void;
  setSelectedKeysEasing: (easing: EasingType, bezier?: [number, number, number, number], opts?: { coalesce?: string }) => void;
  copySelectedKeys: () => void;
  pasteKeysAtPlayhead: () => void;
  addMarkerAtPlayhead: () => void;
  updateMarker: (id: string, patch: Partial<Pick<Marker, 'label' | 'color' | 'time'>>) => void;
  removeMarker: (id: string) => void;

  // Audio
  importAudioAsset: (asset: AudioAsset, atTime?: number) => void;
  updateAudioClip: (clipId: string, patch: Partial<AudioClip>, opts?: { coalesce?: string; label?: string }) => void;
  deleteAudioClip: (clipId: string) => void;
  setBeatGrid: (grid: BeatGrid | null, opts?: { enableSnap?: boolean }) => void;

  // Backgrounds
  addBackgroundFromAsset: (asset: ImageAsset, name?: string) => void;
  addBackgroundFromExisting: (imageId: string) => void;
  updateBackgroundLayer: (id: string, patch: Partial<BackgroundLayer>, opts?: { coalesce?: string; label?: string }) => void;
  removeBackgroundLayer: (id: string) => void;
  duplicateBackgroundLayer: (id: string) => void;
  moveBackgroundLayer: (id: string, dir: 1 | -1) => void;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function makeSnapshot(p: Project): Snapshot {
  return structuredClone({
    name: p.name,
    settings: p.settings,
    characters: p.characters,
    activeCharacterId: p.activeCharacterId,
    tracks: p.tracks,
    audioClips: p.audioClips,
    beatGrid: p.beatGrid,
    beatSnap: p.beatSnap,
    backgrounds: p.backgrounds,
    markers: p.markers,
  });
}

function applySnapshot(p: Project, s: Snapshot): Project {
  return {
    ...p,
    ...structuredClone(s),
    images: p.images,
    audioAssets: p.audioAssets,
    updatedAt: nowIso(),
  };
}

function draftOf(p: Project): Project {
  return {
    ...p,
    settings: { ...p.settings },
    characters: structuredClone(p.characters),
    tracks: structuredClone(p.tracks),
    audioClips: structuredClone(p.audioClips),
    beatGrid: p.beatGrid ? { ...p.beatGrid, beats: [...p.beatGrid.beats] } : null,
    backgrounds: structuredClone(p.backgrounds),
    markers: structuredClone(p.markers),
  };
}

function activeCharOf(p: Project): Character | undefined {
  return p.characters.find((c) => c.id === p.activeCharacterId) ?? p.characters[0];
}

function rigOfChar(c: Character | undefined): Rig | undefined {
  if (!c) return undefined;
  return c.bodies.find((b) => b.id === c.activeBodyId) ?? c.bodies[0];
}

function activeChar(state: QuickState): Character | undefined {
  return activeCharOf(state.project);
}

function activeRigOf(p: Project): { character?: Character; rig?: Rig } {
  const character = activeCharOf(p);
  return { character, rig: rigOfChar(character) };
}

const UPSERT_EPS = 0.002;

function upsertKey<T>(track: { keys: Keyframe<T>[] }, time: number, value: T, easing: EasingType = 'easeInOut'): string {
  const t = Math.max(0, Math.round(time * 10000) / 10000);
  const existing = track.keys.find((k) => Math.abs(k.time - t) <= UPSERT_EPS);
  if (existing) {
    existing.value = structuredClone(value);
    return existing.id;
  }
  const k: Keyframe<T> = { id: uid('k'), time: t, value: structuredClone(value), easing };
  track.keys.push(k);
  track.keys.sort((a, b) => a.time - b.time);
  return k.id;
}

function ensurePartTrack(draft: Project, characterId: string, partId: string): PartTrack {
  let track = draft.tracks.find(
    (t): t is PartTrack => t.kind === 'part' && t.characterId === characterId && t.partId === partId,
  );
  if (!track) {
    track = { id: uid('track'), kind: 'part', characterId, partId, keys: [] };
    draft.tracks.push(track);
  }
  return track;
}

function ensureFaceTrack(draft: Project, characterId: string, slot: FaceSlot): FaceTrack {
  let track = draft.tracks.find(
    (t): t is FaceTrack => t.kind === 'face' && t.characterId === characterId && t.slot === slot,
  );
  if (!track) {
    track = { id: uid('track'), kind: 'face', characterId, slot, keys: [] };
    draft.tracks.push(track);
  }
  return track;
}

function ensureBodyTrack(draft: Project, characterId: string): BodyTrack {
  let track = draft.tracks.find((t): t is BodyTrack => t.kind === 'body' && t.characterId === characterId);
  if (!track) {
    track = { id: uid('track'), kind: 'body', characterId, keys: [] };
    draft.tracks.push(track);
  }
  return track;
}

function ensureCameraTrack(draft: Project): CameraTrack {
  let track = draft.tracks.find((t): t is CameraTrack => t.kind === 'camera');
  if (!track) {
    track = { id: uid('track'), kind: 'camera', keys: [] };
    draft.tracks.push(track);
  }
  return track;
}

function ensureIKTrack(draft: Project, characterId: string, chainId: string): IKTrack {
  let track = draft.tracks.find(
    (t): t is IKTrack => t.kind === 'ik' && t.characterId === characterId && t.chainId === chainId,
  );
  if (!track) {
    track = { id: uid('track'), kind: 'ik', characterId, chainId, keys: [] };
    draft.tracks.push(track);
  }
  return track;
}

function findTrack(draft: Project, trackId: string): AnyTrack | undefined {
  return draft.tracks.find((t) => t.id === trackId);
}

/** Make sure a character's faceState points at variants that exist in the active rig. */
function syncFaceState(character: Character, rig: Rig): void {
  for (const slot of FACE_SLOTS) {
    const variants = rig.face.variants[slot] ?? [];
    if (!variants.some((v) => v.id === character.faceState[slot])) {
      character.faceState[slot] = variants[0]?.id ?? '';
    }
  }
}

function normalizePose(pose: Partial<PartPose> | undefined | null): PartPose {
  return {
    x: Number.isFinite(pose?.x) ? (pose!.x as number) : 0,
    y: Number.isFinite(pose?.y) ? (pose!.y as number) : 0,
    rotation: Number.isFinite(pose?.rotation) ? (pose!.rotation as number) : 0,
    scaleX: Number.isFinite(pose?.scaleX) ? (pose!.scaleX as number) : 1,
    scaleY: Number.isFinite(pose?.scaleY) ? (pose!.scaleY as number) : 1,
    opacity: Number.isFinite(pose?.opacity) ? (pose!.opacity as number) : 1,
  };
}

const SIGNALS = [
  { label: 'Production', color: '#57e6ff' },
  { label: 'Action', color: '#c8ff4d' },
  { label: 'My Marker', color: '#ff6bcb' },
];

const CLIP_COLORS = ['#c8ff4d', '#57e6ff', '#ff6bcb', '#ffb347', '#a78bfa', '#4ade80'];

function clipLength(asset: AudioAsset | undefined, clip: AudioClip): number {
  const total = asset?.duration ?? 0;
  return Math.max(0.05, total - clip.trimStart - clip.trimEnd);
}

function pickLane(draft: Project, clipId: string | null, start: number, length: number, preferred?: number): number {
  const end = start + length;
  const overlaps = (lane: number) =>
    draft.audioClips.some((c) => {
      if (c.id === clipId) return false;
      if (c.lane !== lane) return false;
      const otherLen = clipLength(draft.audioAssets[c.assetId], c);
      return start < c.start + otherLen - 1e-4 && end > c.start + 1e-4;
    });
  if (preferred !== undefined && preferred >= 0 && !overlaps(preferred)) return preferred;
  let lane = 0;
  while (overlaps(lane) && lane < 64) lane++;
  return lane;
}

function makeKeyRefs(trackId: string, keyId: string): KeyRef[] {
  return [{ trackId, keyId }];
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

export const useStore = create<QuickState>()((set, get) => {
  /** Apply a project edit with undo support. The mutator receives a safe draft. */
  const edit = (
    label: string,
    mutator: (draft: Project) => void,
    opts?: { coalesce?: string; noHistory?: boolean },
  ): Project => {
    const state = get();
    if (!opts?.noHistory) state.pushHistory(label, opts?.coalesce);
    const draft = draftOf(get().project);
    mutator(draft);
    draft.updatedAt = nowIso();
    set({ project: draft });
    return draft;
  };

  return {
    project: createBlankProject('Untitled Project', 'regular', '16:9'),
    time: 0,
    playing: false,
    loop: false,

    history: { past: [], future: [], labels: [] },
    lastCoalesce: null,

    selectedPartId: null,
    selectedKeys: [],
    selectedChainId: null,
    selectedClipId: null,
    selectedLayerId: null,
    selectedMarkerId: null,
    clipboardKeys: null,

    tab: 'animate',
    viewMode: 'art',
    stageTool: 'select',
    leftDock: ['layers', 'assets'],
    rightDock: ['properties'],
    leftActive: 'layers',
    rightActive: 'properties',
    leftCollapsed: false,
    rightCollapsed: false,
    timelineCollapsed: false,
    leftWidth: 268,
    rightWidth: 304,
    timelineHeight: 252,
    mobileSheet: null,
    modal: null,
    library: [],
    saveStatus: 'saved',
    lastSavedAt: null,
    toasts: [],

    /* ------------------------------ history ------------------------------ */

    pushHistory: (label, coalesceKey) => {
      const { project, history, lastCoalesce } = get();
      const now = Date.now();
      if (coalesceKey && lastCoalesce && lastCoalesce.key === coalesceKey && now - lastCoalesce.at < 1600) {
        set({ lastCoalesce: { key: coalesceKey, at: now } });
        return;
      }
      const past = [...history.past, makeSnapshot(project)];
      if (past.length > 80) past.shift();
      set({
        history: {
          past,
          future: [],
          labels: [...history.labels, label].slice(-80),
        },
        lastCoalesce: coalesceKey ? { key: coalesceKey, at: now } : null,
      });
    },

    undo: () => {
      const { history, project } = get();
      if (history.past.length === 0) {
        get().showToast('Nothing to undo', 'info');
        return;
      }
      const past = [...history.past];
      const snap = past.pop()!;
      const future = [makeSnapshot(project), ...history.future].slice(0, 80);
      set({
        project: applySnapshot(project, snap),
        history: { past, future, labels: history.labels.slice(0, -1) },
        lastCoalesce: null,
        playing: false,
        selectedPartId: null,
        selectedKeys: [],
        selectedChainId: null,
        selectedClipId: null,
        selectedLayerId: null,
        selectedMarkerId: null,
      });
    },

    redo: () => {
      const { history, project } = get();
      if (history.future.length === 0) return;
      const future = [...history.future];
      const snap = future.shift()!;
      const past = [...history.past, makeSnapshot(project)].slice(-80);
      set({
        project: applySnapshot(project, snap),
        history: { past, future, labels: [...history.labels, 'Redo'] },
        lastCoalesce: null,
        playing: false,
        selectedPartId: null,
        selectedKeys: [],
        selectedChainId: null,
        selectedClipId: null,
        selectedLayerId: null,
        selectedMarkerId: null,
      });
    },

    replaceProject: (project) => {
      set({
        project,
        time: 0,
        playing: false,
        history: { past: [], future: [], labels: [] },
        lastCoalesce: null,
        selectedPartId: null,
        selectedKeys: [],
        selectedChainId: null,
        selectedClipId: project.audioClips[0]?.id ?? null,
        selectedLayerId: project.backgrounds[project.backgrounds.length - 1]?.id ?? null,
        selectedMarkerId: null,
        tab: 'animate',
        viewMode: 'art',
        stageTool: 'select',
        leftDock: ['layers', 'assets'],
        rightDock: ['properties'],
        leftActive: 'layers',
        rightActive: 'properties',
        leftCollapsed: false,
        rightCollapsed: false,
        timelineCollapsed: false,
        mobileSheet: null,
        modal: null,
        saveStatus: 'dirty',
      });
    },

    newBlankProject: (name, bodyType, aspect, customW = 1280, customH = 720) => {
      const project = createBlankProject(name, bodyType, aspect, customW, customH);
      get().replaceProject(project);
      get().showToast('New project ready — select a part and import its image in the Rig tab', 'success');
    },

    changeBodyType: (bodyType) => {
      const character = activeChar(get());
      if (!character || character.bodyType === bodyType) return;
      edit('Change body type', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const oldRig = ch.bodies.find((b) => b.id === ch.activeBodyId) ?? ch.bodies[0];
        if (!oldRig) return;
        const rig = convertRigBodyType(oldRig, bodyType);
        ch.bodies[ch.bodies.indexOf(oldRig)] = rig;
        ch.bodyType = bodyType;
        d.tracks = pruneRigTracks(d, ch.id, rig);
        syncFaceState(ch, rig);
      });
      const nowChar = activeChar(get());
      const nowRig = nowChar?.bodies.find((b) => b.id === nowChar.activeBodyId);
      if (get().selectedPartId && nowRig && !nowRig.parts.some((p) => p.id === get().selectedPartId)) {
        set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
      }
      const label = BODY_TYPE_INFO[bodyType]?.name ?? bodyType;
      get().showToast(`Body type changed to ${label}. Existing parts keep their place.`, 'success');
    },

    renameProject: (name) => {
      edit('Rename project', (d) => {
        d.name = name.trim() || 'Untitled Project';
      });
    },

    updateSettings: (patch, opts) => {
      edit(
        'Change project settings',
        (d) => {
          const prev = d.settings;
          const next = { ...prev, ...patch };
          if (patch.aspect && patch.aspect !== prev.aspect) {
            if (patch.aspect !== 'custom') {
              const dims = aspectDimensions(patch.aspect);
              next.width = dims.width;
              next.height = dims.height;
            }
          }
          next.width = clamp(Math.round(next.width), 64, 4096);
          next.height = clamp(Math.round(next.height), 64, 4096);
          next.fps = clamp(Math.round(next.fps), 1, 60);
          next.duration = clamp(Math.round(next.duration * 100) / 100, 0.5, 600);
          next.aspect = patch.aspect ? next.aspect : aspectFromSize(next.width, next.height);
          d.settings = next;
        },
        { coalesce: opts?.coalesce },
      );
      if (get().time > get().project.settings.duration) set({ time: get().project.settings.duration });
    },

    /* ------------------------------ transport ------------------------------ */

    setTime: (t) => {
      const duration = get().project.settings.duration;
      set({ time: clamp(t, 0, duration) });
    },

    setPlaying: (playing) => {
      if (playing) {
        const { time, project } = get();
        if (time >= project.settings.duration - 0.005) set({ time: 0 });
      }
      set({ playing });
    },

    togglePlay: () => get().setPlaying(!get().playing),
    stop: () => set({ playing: false, time: 0 }),
    toggleLoop: () => set({ loop: !get().loop }),

    toggleBeatSnap: () => {
      const draft = draftOf(get().project);
      draft.beatSnap = !draft.beatSnap;
      set({ project: draft });
    },

    /* --------------------------------- UI --------------------------------- */

    setTab: (tab) => {
      const { project } = get();
      set({
        tab,
        mobileSheet: null,
        modal: null,
        ...(tab === 'audio' && !get().selectedClipId && project.audioClips[0] ? { selectedClipId: project.audioClips[0].id } : {}),
        ...(tab === 'backgrounds' && !get().selectedLayerId && project.backgrounds.length
          ? { selectedLayerId: project.backgrounds[project.backgrounds.length - 1].id }
          : {}),
      });
    },

    setViewMode: (viewMode) => set({ viewMode }),
    setStageTool: (stageTool) => set({ stageTool }),

    activateDockPanel: (side, panel) => {
      if (side === 'left') {
        if (!get().leftDock.includes(panel)) return;
        set({ leftActive: panel, leftCollapsed: false });
      } else {
        if (!get().rightDock.includes(panel)) return;
        set({ rightActive: panel, rightCollapsed: false });
      }
    },

    moveDockPanel: (panel, to) => {
      const s = get();
      const remaining = (arr: DockPanel[]) => arr.filter((p) => p !== panel);
      if (to === 'left') {
        let left = s.leftDock.includes(panel) ? s.leftDock : [...s.leftDock, panel];
        // Keep the usual order: layers, assets, properties.
        left = (['layers', 'assets', 'properties'] as DockPanel[]).filter((p) => left.includes(p));
        const right = remaining(s.rightDock);
        set({
          leftDock: left,
          rightDock: right,
          leftActive: panel,
          leftCollapsed: false,
          rightActive: right.includes(s.rightActive ?? 'properties') ? s.rightActive : right[0] ?? null,
          rightCollapsed: right.length === 0 ? true : s.rightCollapsed,
        });
      } else {
        let right = s.rightDock.includes(panel) ? s.rightDock : [...s.rightDock, panel];
        right = (['properties', 'layers', 'assets'] as DockPanel[]).filter((p) => right.includes(p));
        const left = remaining(s.leftDock);
        set({
          rightDock: right,
          leftDock: left,
          rightActive: panel,
          rightCollapsed: false,
          leftActive: left.includes(s.leftActive ?? 'layers') ? s.leftActive : left[0] ?? null,
          leftCollapsed: left.length === 0 ? true : s.leftCollapsed,
        });
      }
    },

    toggleDockCollapsed: (side) => {
      const s = get();
      if (side === 'left') {
        if (!s.leftCollapsed && s.leftDock.length === 0) return;
        set({ leftCollapsed: !s.leftCollapsed });
      } else {
        if (!s.rightCollapsed && s.rightDock.length === 0) return;
        set({ rightCollapsed: !s.rightCollapsed });
      }
    },

    setDockWidth: (side, width) => {
      const w = clamp(Math.round(width), 220, 440);
      if (side === 'left') set({ leftWidth: w });
      else set({ rightWidth: w });
    },

    setTimelineCollapsed: (timelineCollapsed) => set({ timelineCollapsed }),
    setTimelineHeight: (height) => set({ timelineHeight: clamp(Math.round(height), 150, 560) }),
    setMobileSheet: (mobileSheet) => set({ mobileSheet }),
    openModal: (modal) => set({ modal, mobileSheet: null }),
    closeModal: () => set({ modal: null }),
    setLibrary: (library) => set({ library }),
    setSaveStatus: (saveStatus, at) =>
      set(at !== undefined ? { saveStatus, lastSavedAt: at } : { saveStatus }),

    showToast: (message, kind = 'info') => {
      const id = uid('toast');
      set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
      setTimeout(() => get().dismissToast(id), 3600);
    },
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    /* ------------------------------ selection ------------------------------ */

    selectPart: (partId, opts) => {
      set((s) => ({
        selectedPartId: partId,
        selectedChainId: null,
        ...(opts?.keepKeys ? {} : { selectedKeys: [] as KeyRef[] }),
      }));
    },

    selectChain: (chainId) => set({ selectedChainId: chainId, selectedPartId: chainId ? null : get().selectedPartId, selectedKeys: [] }),

    selectKey: (trackId, keyId, additive) => {
      const { project, selectedKeys } = get();
      const track = project.tracks.find((t) => t.id === trackId);
      const ref = { trackId, keyId };
      let keys: KeyRef[];
      if (additive) {
        keys = selectedKeys.some((k) => k.trackId === trackId && k.keyId === keyId)
          ? selectedKeys.filter((k) => !(k.trackId === trackId && k.keyId === keyId))
          : [...selectedKeys, ref];
      } else {
        keys = [ref];
      }
      let selectedPartId = get().selectedPartId;
      let selectedChainId = get().selectedChainId;
      if (track) {
        if (track.kind === 'part') {
          selectedPartId = track.partId;
          selectedChainId = null;
        } else if (track.kind === 'ik') {
          selectedChainId = track.chainId;
          selectedPartId = null;
        } else {
          selectedPartId = null;
          selectedChainId = null;
        }
      }
      set({ selectedKeys: keys, selectedPartId, selectedChainId });
    },

    setSelectedKeys: (selectedKeys) => set({ selectedKeys }),
    clearSelection: () => set({ selectedPartId: null, selectedChainId: null, selectedKeys: [], selectedMarkerId: null }),
    selectClip: (selectedClipId) => set({ selectedClipId }),
    selectLayer: (selectedLayerId) => set({ selectedLayerId }),
    selectMarker: (selectedMarkerId) => set({ selectedMarkerId }),

    /* --------------------------- characters & bodies --------------------------- */

    setActiveCharacter: (id) => {
      const p = get().project;
      if (!p.characters.some((c) => c.id === id)) return;
      const draft = draftOf(p);
      draft.activeCharacterId = id;
      set({
        project: draft,
        selectedPartId: null,
        selectedChainId: null,
        selectedKeys: [],
        mobileSheet: null,
      });
    },

    addCharacter: (name, bodyType) => {
      let newId = '';
      const draft = edit('Add character', (d) => {
        const ch = createBlankCharacter(d, name, bodyType);
        d.characters.push(ch);
        d.activeCharacterId = ch.id;
        newId = ch.id;
      });
      set({ selectedPartId: rigOfChar(activeCharOf(draft))?.parts.find((p) => p.role === 'torso')?.id ?? null, selectedChainId: null, selectedKeys: [] });
      get().showToast(`${activeCharOf(draft)?.name ?? 'Character'} added — select a body part and import its image`, 'success');
      void newId;
    },

    updateCharacter: (id, patch, opts) => {
      edit(
        'Edit character',
        (d) => {
          const ch = d.characters.find((c) => c.id === id);
          if (!ch) return;
          if (patch.name !== undefined) ch.name = patch.name.trim() || ch.name;
          if (patch.origin) ch.origin = { x: patch.origin.x, y: patch.origin.y };
          if (patch.scale !== undefined) ch.scale = clamp(patch.scale, 0.05, 10);
        },
        { coalesce: opts?.coalesce },
      );
    },

    deleteCharacter: (id) => {
      const p = get().project;
      if (p.characters.length <= 1) {
        get().showToast('A project needs at least one character', 'error');
        return;
      }
      edit('Delete character', (d) => {
        d.characters = d.characters.filter((c) => c.id !== id);
        d.tracks = pruneCharacterTracks(d, id);
        if (d.activeCharacterId === id) d.activeCharacterId = d.characters[0]?.id ?? '';
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
    },

    switchBody: (rigId, makeKey) => {
      const character = activeChar(get());
      if (!character || !character.bodies.some((b) => b.id === rigId)) return;
      let keyId: string | null = null;
      let trackId = '';
      edit(makeKey ? 'Body swap key' : 'Switch body', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const rig = ch.bodies.find((b) => b.id === rigId);
        if (!rig) return;
        ch.activeBodyId = rigId;
        syncFaceState(ch, rig);
        if (makeKey) {
          const track = ensureBodyTrack(d, ch.id);
          trackId = track.id;
          keyId = upsertKey(track, get().time, rigId, 'step');
        }
      });
      set({
        selectedPartId: null,
        selectedChainId: null,
        selectedKeys: keyId ? makeKeyRefs(trackId, keyId) : [],
      });
    },

    renameBody: (rigId, name) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Rename body', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = ch?.bodies.find((b) => b.id === rigId);
        if (rig) rig.name = name.trim() || rig.name;
      });
    },

    duplicateBody: (rigId) => {
      const character = activeChar(get());
      if (!character) return;
      let newId = '';
      edit('Duplicate body', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = ch?.bodies.find((b) => b.id === rigId);
        if (!ch || !rig) return;
        const copy = cloneRigWithNewIds(rig, `${rig.name} copy`);
        ch.bodies.push(copy);
        ch.activeBodyId = copy.id;
        syncFaceState(ch, copy);
        newId = copy.id;
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
      if (newId) get().showToast('Body duplicated — edit its name and parts', 'success');
    },

    deleteBody: (rigId) => {
      const character = activeChar(get());
      if (!character) return;
      if (character.bodies.length <= 1) {
        get().showToast('A character needs at least one body', 'error');
        return;
      }
      edit('Delete body', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const rig = ch.bodies.find((b) => b.id === rigId);
        if (!rig) return;
        ch.bodies = ch.bodies.filter((b) => b.id !== rigId);
        d.tracks = pruneRigTracks(d, ch.id, rig);
        if (ch.activeBodyId === rigId) {
          ch.activeBodyId = ch.bodies[0].id;
          syncFaceState(ch, ch.bodies[0]);
        }
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
    },

    addBlankBody: () => {
      const character = activeChar(get());
      if (!character) return;
      edit('Add body', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const rig = createScaffoldRig(ch.bodyType, `Body ${ch.bodies.length + 1}`);
        ch.bodies.push(rig);
        ch.activeBodyId = rig.id;
        syncFaceState(ch, rig);
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
      get().showToast('Blank body added. Duplicate an existing body to keep your images and rigging.', 'info');
    },

    saveRigToLibrary: (rigId) => {
      const { project, library } = get();
      const character = activeCharOf(project);
      if (!character) return;
      const rig = character.bodies.find((b) => b.id === (rigId ?? character.activeBodyId)) ?? character.bodies[0];
      if (!rig) return;
      const entry: RigLibraryEntry = {
        id: uid('lib'),
        name: `${character.name} · ${rig.name}`,
        bodyType: character.bodyType,
        rig: structuredClone(rig),
        images: collectRigImages(project, rig),
        updatedAt: nowIso(),
      };
      const next = [entry, ...library];
      set({ library: next });
      void saveRigLibrary(next);
      get().showToast('Rig saved to your library', 'success');
    },

    deleteLibraryEntry: (entryId) => {
      const next = get().library.filter((e) => e.id !== entryId);
      set({ library: next });
      void saveRigLibrary(next);
    },

    importRigFromLibrary: (entryId) => {
      const entry = get().library.find((e) => e.id === entryId);
      const character = activeChar(get());
      if (!entry || !character) return;
      let newRigId = '';
      let newVariants: Rig | null = null;
      edit('Import rig from library', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const rig = mergeRigIntoProject(d, entry.rig, entry.images, ch.id);
        rig.name = entry.rig.name;
        ch.bodies.push(rig);
        ch.activeBodyId = rig.id;
        syncFaceState(ch, rig);
        newRigId = rig.id;
        newVariants = rig;
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
      if (newRigId) get().showToast(`"${entry.rig.name}" added as a new body`, 'success');
      void newVariants;
    },

    replaceCurrentBodyFromLibrary: (entryId) => {
      const entry = get().library.find((e) => e.id === entryId);
      const character = activeChar(get());
      if (!entry || !character) return;
      edit('Replace body from library', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const index = ch.bodies.findIndex((b) => b.id === ch.activeBodyId);
        const oldRig = ch.bodies[index];
        if (!oldRig) return;
        const rig = mergeRigIntoProject(d, entry.rig, entry.images, ch.id);
        rig.name = oldRig.name;
        // Keep the old rig id so body-swap keyframes continue to work.
        rig.id = oldRig.id;
        d.tracks = pruneRigTracks(d, ch.id, oldRig);
        ch.bodies[index] = rig;
        ch.activeBodyId = rig.id;
        syncFaceState(ch, rig);
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
      get().showToast('Body replaced from library', 'success');
    },

    /* ------------------------------ images & assets ------------------------------ */

    addImageOnly: (asset) => {
      const draft = draftOf(get().project);
      draft.images = { ...draft.images, [asset.id]: asset };
      draft.updatedAt = nowIso();
      set({ project: draft });
    },

    assignImageToPart: (partId, asset, existingImageId) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Set part image', (d) => {
        if (asset) d.images = { ...d.images, [asset.id]: asset };
        const imageId = asset ? asset.id : existingImageId ?? null;
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        const rig = rigOfChar(ch);
        const part = rig?.parts.find((p) => p.id === partId);
        if (!part) return;
        part.imageId = imageId;
        part.artScale = 1;
      });
    },

    deleteImageAsset: (imageId) => {
      const p = get().project;
      const usedInParts = p.characters.some((c) => c.bodies.some((r) => r.parts.some((part) => part.imageId === imageId)));
      const usedInFace = p.characters.some((c) =>
        c.bodies.some((r) => FACE_SLOTS.some((s) => r.face.variants[s]?.some((v) => v.imageId === imageId))),
      );
      const usedInBg = p.backgrounds.some((b) => b.imageId === imageId);
      if (usedInParts || usedInFace || usedInBg) {
        get().showToast('This image is still used by a part, face or background. Detach it first.', 'error');
        return false;
      }
      const draft = draftOf(p);
      const nextImages = { ...draft.images };
      delete nextImages[imageId];
      draft.images = nextImages;
      draft.updatedAt = nowIso();
      set({ project: draft });
      return true;
    },

    assignImageToFaceVariant: (slot, variantId, asset, existingImageId) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Set face image', (d) => {
        if (asset) d.images = { ...d.images, [asset.id]: asset };
        const imageId = asset ? asset.id : existingImageId ?? null;
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        const variant = rig?.face.variants[slot]?.find((v) => v.id === variantId);
        if (variant) variant.imageId = imageId;
      });
    },

    /* ------------------------------ rig editing ------------------------------ */

    updatePart: (partId, patch, opts) => {
      const character = activeChar(get());
      if (!character) return;
      edit(
        opts?.label ?? 'Edit part',
        (d) => {
          const ch = d.characters.find((c) => c.id === character.id);
          const rig = rigOfChar(ch);
          const part = rig?.parts.find((p) => p.id === partId);
          if (!part) return;
          if (patch.name !== undefined) part.name = patch.name;
          if (patch.role !== undefined) part.role = patch.role;
          if (patch.imageId !== undefined) part.imageId = patch.imageId;
          if (patch.parentId !== undefined) part.parentId = patch.parentId;
          if (patch.z !== undefined) part.z = patch.z;
          if (patch.visible !== undefined) part.visible = patch.visible;
          if (patch.tint !== undefined) part.tint = patch.tint;
          if (patch.flipX !== undefined) part.flipX = patch.flipX;
          if (patch.extra !== undefined) part.extra = patch.extra;
          if (patch.slotSize) part.slotSize = { ...patch.slotSize };
          if (patch.artScale !== undefined) part.artScale = clamp(patch.artScale, 0.05, 8);
          if (patch.rest) part.rest = { ...part.rest, ...patch.rest };
          if (patch.pivot) part.pivot = { ...part.pivot, ...patch.pivot };
          if (patch.bone) part.bone = { ...part.bone, ...patch.bone };
          if ('rotationLimit' in patch) part.rotationLimit = patch.rotationLimit ?? null;
        },
        { coalesce: opts?.coalesce },
      );
    },

    movePivot: (partId, pivot) => {
      const character = activeChar(get());
      if (!character) return;
      edit(
        'Move pivot',
        (d) => {
          const ch = d.characters.find((c) => c.id === character.id);
          const rig = rigOfChar(ch);
          const part = rig?.parts.find((p) => p.id === partId);
          if (!rig || !part) return;
          const img = part.imageId ? d.images[part.imageId] : undefined;
          const { w, h } = partArtSize(part, img);
          const p0 = part.pivot;
          const p1 = { x: clamp(pivot.x, 0, 1), y: clamp(pivot.y, 0, 1) };
          // Keep the image fixed on stage and move its pivot: shift rest by linear * (p1 - p0) * size.
          const dx = (p1.x - p0.x) * w;
          const dy = (p1.y - p0.y) * h;
          const linear = matCompose(0, 0, part.rest.rotation, part.rest.scaleX * (part.flipX ? -1 : 1), part.rest.scaleY);
          const shiftParent = matApply(linear, dx, dy);
          part.rest.x += shiftParent.x;
          part.rest.y += shiftParent.y;
          // Keep bone and face anchored to the same spots on the artwork.
          part.bone.x -= dx;
          part.bone.y -= dy;
          if (rig.face.parentPartId === part.id) {
            rig.face.offset.x -= dx;
            rig.face.offset.y -= dy;
          }
          part.pivot = p1;
        },
        { coalesce: `pivot:${partId}` },
      );
    },

    addExtraPart: () => {
      const character = activeChar(get());
      if (!character) return;
      let newId = '';
      edit('Add extra part', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        if (!rig) return;
        const torso = rig.parts.find((p) => p.role === 'torso') ?? rig.parts[0];
        const count = rig.parts.filter((p) => p.extra).length + 1;
        let name = `Extra Part ${count}`;
        let n = count;
        while (rig.parts.some((p) => p.name === name)) {
          n += 1;
          name = `Extra Part ${n}`;
        }
        const maxZ = rig.parts.reduce((m, p) => Math.max(m, p.z), 0);
        const part: RigPart = {
          id: uid('part'),
          name,
          role: 'extra',
          imageId: null,
          parentId: torso?.id ?? null,
          pivot: { x: 0.5, y: 0.5 },
          rest: { x: 70, y: -40, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 },
          bone: { x: 0, y: 50 },
          z: maxZ + 5,
          visible: true,
          tint: '',
          flipX: false,
          rotationLimit: null,
          slotSize: { w: 120, h: 120 },
          extra: true,
        };
        rig.parts.push(part);
        newId = part.id;
      });
      if (newId) set({ selectedPartId: newId, selectedChainId: null, selectedKeys: [] });
      get().showToast('Extra part added. Import an image in Properties, or drag its placeholder on stage.', 'success');
    },

    deletePart: (partId) => {
      const character = activeChar(get());
      if (!character) return;
      const rig = rigOfChar(character);
      if (!rig) return;
      if (rig.parts.some((p) => p.parentId === partId)) {
        get().showToast('This part has children. Change or delete its children first.', 'error');
        return;
      }
      edit('Delete part', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const r = rigOfChar(ch);
        if (!r || !ch) return;
        r.parts = r.parts.filter((p) => p.id !== partId);
        r.ikChains = r.ikChains.filter((c) => c.upperPartId !== partId && c.lowerPartId !== partId);
        d.tracks = d.tracks.filter((t) => {
          if (t.kind === 'part' && t.characterId === ch.id && t.partId === partId) return false;
          if (t.kind === 'ik' && t.characterId === ch.id) return r.ikChains.some((c) => c.id === t.chainId);
          return true;
        });
        if (r.face.parentPartId === partId) {
          r.face.parentPartId = r.parts.find((p) => p.role === 'head' || p.role === 'torso')?.id ?? null;
        }
      });
      set({ selectedPartId: null, selectedChainId: null, selectedKeys: [] });
    },

    setPartParent: (partId, parentId) => {
      const character = activeChar(get());
      if (!character) return;
      const rig = rigOfChar(character);
      if (!rig) return;
      const result = computeReparentRest(rig, partId, parentId);
      if (!result) {
        get().showToast('That parent would create a loop in the hierarchy.', 'error');
        return;
      }
      edit('Change parent', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const r = rigOfChar(ch);
        const part = r?.parts.find((p) => p.id === partId);
        if (!part) return;
        part.parentId = parentId;
        part.rest.x = result.x;
        part.rest.y = result.y;
        part.rest.rotation = result.rotation;
      });
    },

    movePartZ: (partId, direction) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Reorder layer', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        if (rig) swapZ(rig, partId, direction);
      });
    },

    updateRigFace: (patch) => {
      const character = activeChar(get());
      if (!character) return;
      edit(
        'Edit face anchor',
        (d) => {
          const ch = d.characters.find((c) => c.id === character.id);
          const rig = rigOfChar(ch);
          if (!rig) return;
          if (patch.parentPartId !== undefined) rig.face.parentPartId = patch.parentPartId;
          if (patch.offset) rig.face.offset = { ...rig.face.offset, ...patch.offset };
          if (patch.scale !== undefined) rig.face.scale = clamp(patch.scale, 0.05, 8);
          if (patch.slotOffsets) {
            const next = { ...(rig.face.slotOffsets ?? {}) } as Record<FaceSlot, Vec2>;
            for (const slot of FACE_SLOTS) {
              const cur = faceSlotOffset(rig.face, slot);
              const part = patch.slotOffsets[slot];
              next[slot] = {
                x: Number.isFinite(part?.x) ? (part!.x as number) : cur.x,
                y: Number.isFinite(part?.y) ? (part!.y as number) : cur.y,
              };
            }
            rig.face.slotOffsets = next;
          }
        },
        { coalesce: 'rig-face' },
      );
    },

    setFaceVariant: (slot, variantId, makeKey) => {
      const character = activeChar(get());
      if (!character) return;
      edit(makeKey ? 'Face swap key' : 'Set face', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        if (!ch) return;
        ch.faceState[slot] = variantId;
        if (makeKey) {
          const track = ensureFaceTrack(d, ch.id, slot);
          upsertKey(track, get().time, variantId, 'step');
        }
      });
      // Keep the character face list open (do not switch the panel to the key inspector)
      // so several expression shapes can be tried and keyed in a row.
    },

    addFaceVariant: (slot, name, asset, makeKey = false) => {
      const character = activeChar(get());
      if (!character) return;
      edit(makeKey ? 'Add and key face shape' : 'Add face shape', (d) => {
        if (asset) d.images = { ...d.images, [asset.id]: asset };
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        if (!rig || !ch) return;
        const variantId = uid('fv');
        rig.face.variants[slot].push({
          id: variantId,
          name: name.trim() || `Shape ${rig.face.variants[slot].length + 1}`,
          imageId: asset?.id ?? null,
        });
        // Make the new shape active right away so it shows on the stage.
        ch.faceState[slot] = variantId;
        if (makeKey) {
          const track = ensureFaceTrack(d, ch.id, slot);
          upsertKey(track, get().time, variantId, 'step');
        }
      });
    },

    renameFaceVariant: (slot, variantId, name) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Rename face shape', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const v = rigOfChar(ch)?.face.variants[slot]?.find((x) => x.id === variantId);
        if (v) v.name = name.trim() || v.name;
      });
    },

    removeFaceVariant: (slot, variantId) => {
      const character = activeChar(get());
      if (!character) return;
      if ((rigOfChar(character)?.face.variants[slot]?.length ?? 0) <= 1) {
        get().showToast('Keep at least one shape per face slot.', 'error');
        return;
      }
      edit('Delete face shape', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        if (!rig || !ch) return;
        rig.face.variants[slot] = rig.face.variants[slot].filter((v) => v.id !== variantId);
        if (ch.faceState[slot] === variantId) ch.faceState[slot] = rig.face.variants[slot][0]?.id ?? '';
        for (const t of d.tracks) {
          if (t.kind === 'face' && t.characterId === ch.id && t.slot === slot) {
            t.keys = t.keys.filter((k) => k.value !== variantId);
          }
        }
        d.tracks = d.tracks.filter((t) => !(t.kind === 'face' && t.keys.length === 0));
      });
    },

    addIKChain: (lowerPartId) => {
      const state = get();
      const character = activeChar(state);
      const rig = rigOfChar(character);
      if (!character || !rig) return;
      const targetId = lowerPartId ?? state.selectedPartId;
      const lower = rig.parts.find((p) => p.id === targetId);
      if (!lower) {
        get().showToast('Select the lower limb part first (for example Lower Arm R).', 'info');
        return;
      }
      const upper = rig.parts.find((p) => p.id === lower.parentId);
      if (!upper) {
        get().showToast('The selected part needs a parent to form a two-bone IK chain.', 'error');
        return;
      }
      if (rig.ikChains.some((c) => c.upperPartId === upper.id && c.lowerPartId === lower.id)) {
        get().showToast('Those parts already have an IK chain.', 'info');
        return;
      }
      let chainId = '';
      edit('Add IK chain', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const r = rigOfChar(ch);
        if (!r) return;
        const chain = {
          id: uid('ik'),
          name: `${upper.name} → ${lower.name}`,
          upperPartId: upper.id,
          lowerPartId: lower.id,
          enabled: true,
          target: defaultIKTarget(upper, lower),
          bend: (lower.role.endsWith('L') ? -1 : 1) as 1 | -1,
        };
        r.ikChains.push(chain);
        chainId = chain.id;
      });
      set({ selectedChainId: chainId, selectedPartId: null, selectedKeys: [] });
      get().showToast('IK chain added. Drag the pink target on stage.', 'success');
    },

    updateIKChain: (chainId, patch) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Update IK chain', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        const chain = rig?.ikChains.find((c) => c.id === chainId);
        if (!chain) return;
        if (patch.name !== undefined) chain.name = patch.name;
        if (patch.enabled !== undefined) chain.enabled = patch.enabled;
        if (patch.bend !== undefined) chain.bend = patch.bend;
      });
    },

    removeIKChain: (chainId) => {
      const character = activeChar(get());
      if (!character) return;
      edit('Delete IK chain', (d) => {
        const ch = d.characters.find((c) => c.id === character.id);
        const rig = rigOfChar(ch);
        if (!rig || !ch) return;
        rig.ikChains = rig.ikChains.filter((c) => c.id !== chainId);
        d.tracks = d.tracks.filter((t) => !(t.kind === 'ik' && t.characterId === ch.id && t.chainId === chainId));
      });
      set({ selectedChainId: null });
    },

    setIKTarget: (chainId, target, mode, coalesce) => {
      const character = activeChar(get());
      if (!character) return;
      let trackId = '';
      let keyId: string | null = null;
      edit(
        mode === 'key' ? 'Keyframe IK target' : 'Move IK target',
        (d) => {
          const ch = d.characters.find((c) => c.id === character.id);
          const rig = rigOfChar(ch);
          const chain = rig?.ikChains.find((c) => c.id === chainId);
          if (!ch || !rig || !chain) return;
          chain.target = { x: Math.round(target.x * 100) / 100, y: Math.round(target.y * 100) / 100 };
          // Only Animate mode writes keys. Rig-tab edits change the rest target without
          // touching the animation.
          if (mode === 'key') {
            const track = findIKTrack(d, ch.id, chainId) ?? ensureIKTrack(d, ch.id, chainId);
            trackId = track.id;
            keyId = upsertKey(track, get().time, chain.target, 'easeInOut');
          }
        },
        { coalesce },
      );
      if (keyId && trackId) set({ selectedKeys: makeKeyRefs(trackId, keyId), selectedChainId: chainId, selectedPartId: null });
    },

    /* ------------------------------ animation ------------------------------ */

    upsertPartKey: (characterId, partId, pose, opts) => {
      let trackId = '';
      let keyId = '';
      edit(
        opts?.label ?? 'Keyframe pose',
        (d) => {
          const ch = d.characters.find((c) => c.id === characterId);
          if (!ch) return;
          if (!ch.bodies.some((b) => b.parts.some((p) => p.id === partId))) return;
          const track = ensurePartTrack(d, characterId, partId);
          trackId = track.id;
          keyId = upsertKey(track, get().time, normalizePose(pose), 'easeInOut');
        },
        { coalesce: opts?.coalesce },
      );
      if (keyId) set({ selectedKeys: makeKeyRefs(trackId, keyId), selectedPartId: partId, selectedChainId: null });
    },

    addKeyForPart: (characterId, partId) => {
      const p = get().project;
      const t = get().time;
      const existing = findPartTrack(p, characterId, partId);
      const sampled = sampleTrack<PartPose>(existing, t);
      const pose = normalizePose(sampled ?? { ...DEFAULT_PART_POSE });
      get().upsertPartKey(characterId, partId, pose, { label: 'Add keyframe' });
    },

    setFaceKey: (slot, variantId) => {
      get().setFaceVariant(slot, variantId, true);
    },

    setCamera: (pose, opts) => {
      let trackId = '';
      let keyId = '';
      edit(
        opts?.label ?? 'Keyframe camera',
        (d) => {
          const track = ensureCameraTrack(d);
          trackId = track.id;
          const value: CameraPose = {
            x: Number.isFinite(pose.x) ? pose.x : 0,
            y: Number.isFinite(pose.y) ? pose.y : 0,
            zoom: clamp(Number.isFinite(pose.zoom) ? pose.zoom : 1, 0.1, 8),
          };
          keyId = upsertKey(track, get().time, value, 'easeInOut');
        },
        { coalesce: opts?.coalesce },
      );
      if (keyId) set({ selectedKeys: makeKeyRefs(trackId, keyId), selectedPartId: null, selectedChainId: null });
    },

    updateKeyframe: (trackId, keyId, patch, opts) => {
      edit(
        'Edit keyframe',
        (d) => {
          const track = findTrack(d, trackId);
          const k = track?.keys.find((x) => x.id === keyId);
          if (!track || !k) return;
          if (patch.time !== undefined) k.time = clamp(Math.round(patch.time * 10000) / 10000, 0, d.settings.duration);
          if (patch.easing !== undefined) k.easing = patch.easing;
          if (patch.bezier !== undefined) k.bezier = patch.bezier;
          if (patch.value !== undefined) (k as Keyframe<unknown>).value = structuredClone(patch.value);
          (track.keys as Keyframe<unknown>[]).sort((a, b) => a.time - b.time);
        },
        { coalesce: opts?.coalesce },
      );
    },

    deleteKeys: (refs) => {
      if (refs.length === 0) return;
      edit('Delete keyframes', (d) => {
        const byTrack = new Map<string, Set<string>>();
        for (const r of refs) {
          if (!byTrack.has(r.trackId)) byTrack.set(r.trackId, new Set());
          byTrack.get(r.trackId)!.add(r.keyId);
        }
        for (const t of d.tracks) {
          const ids = byTrack.get(t.id);
          if (ids) {
            const keys = t.keys as Keyframe<unknown>[];
            t.keys = keys.filter((k) => !ids.has(k.id)) as typeof t.keys;
          }
        }
        d.tracks = d.tracks.filter((t) => t.keys.length > 0);
      });
      set({ selectedKeys: [] });
    },

    setSelectedKeysEasing: (easing, bezier, opts) => {
      const { selectedKeys } = get();
      if (selectedKeys.length === 0) return;
      edit(
        'Change easing',
        (d) => {
          for (const ref of selectedKeys) {
            const track = findTrack(d, ref.trackId) as { keys: Keyframe<unknown>[] } | undefined;
            const k = track?.keys.find((x) => x.id === ref.keyId);
            if (!k) continue;
            k.easing = easing;
            if (easing === 'bezier') k.bezier = bezier ?? k.bezier ?? [0.34, 1.56, 0.64, 1];
          }
        },
        { coalesce: opts?.coalesce },
      );
    },

    copySelectedKeys: () => {
      const { project, selectedKeys } = get();
      const entries: ClipboardEntry[] = [];
      for (const ref of selectedKeys) {
        const track = project.tracks.find((t) => t.id === ref.trackId) as { keys: Keyframe<unknown>[] } | undefined;
        const k = track?.keys.find((x) => x.id === ref.keyId);
        if (k) {
          entries.push({
            trackId: ref.trackId,
            timeOffset: k.time,
            value: structuredClone(k.value),
            easing: k.easing,
            bezier: k.bezier,
          });
        }
      }
      if (entries.length === 0) {
        get().showToast('Select a keyframe to copy first', 'info');
        return;
      }
      const minTime = Math.min(...entries.map((e) => e.timeOffset));
      const normalized = entries.map((e) => ({ ...e, timeOffset: e.timeOffset - minTime }));
      set({ clipboardKeys: normalized });
      get().showToast(`Copied ${entries.length} keyframe${entries.length > 1 ? 's' : ''}`, 'success');
    },

    pasteKeysAtPlayhead: () => {
      const clip = get().clipboardKeys;
      if (!clip || clip.length === 0) {
        get().showToast('Nothing to paste — copy a keyframe first', 'info');
        return;
      }
      const base = get().time;
      const newRefs: KeyRef[] = [];
      let skipped = 0;
      edit('Paste keyframes', (d) => {
        for (const entry of clip) {
          const track = findTrack(d, entry.trackId);
          if (!track) {
            skipped++;
            continue;
          }
          const time = clamp(Math.round((base + entry.timeOffset) * 10000) / 10000, 0, d.settings.duration);
          const keys = track.keys as Keyframe<unknown>[];
          // Remove an existing key at the destination time (within epsilon) to keep tracks tidy.
          track.keys = keys.filter((k) => Math.abs(k.time - time) > UPSERT_EPS) as typeof track.keys;
          const k: Keyframe<unknown> = {
            id: uid('k'),
            time,
            value: structuredClone(entry.value),
            easing: entry.easing,
            bezier: entry.bezier ? ([...entry.bezier] as [number, number, number, number]) : undefined,
          };
          const nextKeys = [...(track.keys as Keyframe<unknown>[]), k];
          nextKeys.sort((a, b) => a.time - b.time);
          track.keys = nextKeys as typeof track.keys;
          newRefs.push({ trackId: track.id, keyId: k.id });
        }
        // Pasting into a body track should not leave empty tracks behind.
        d.tracks = d.tracks.filter((t) => t.keys.length > 0);
      });
      const validRefs = newRefs.filter((r) => get().project.tracks.some((t) => t.id === r.trackId));
      set({ selectedKeys: validRefs });
      get().showToast(
        validRefs.length > 0
          ? `Pasted ${validRefs.length} keyframe${validRefs.length > 1 ? 's' : ''} at ${base.toFixed(2)}s`
          : 'Could not paste here — the target track no longer exists',
        validRefs.length > 0 ? 'success' : 'error',
      );
      void skipped;
    },

    addMarkerAtPlayhead: () => {
      const t = Math.round(get().time * 1000) / 1000;
      let newId = '';
      edit('Add marker', (d) => {
        const count = d.markers.length;
        const sig = SIGNALS[count % SIGNALS.length];
        const marker: Marker = { id: uid('marker'), time: t, label: `${sig.label} ${count + 1}`, color: sig.color };
        d.markers.push(marker);
        d.markers.sort((a, b) => a.time - b.time);
        newId = marker.id;
      });
      set({ selectedMarkerId: newId });
    },

    updateMarker: (id, patch) => {
      edit(
        'Edit marker',
        (d) => {
          const m = d.markers.find((x) => x.id === id);
          if (!m) return;
          if (patch.label !== undefined) m.label = patch.label;
          if (patch.color !== undefined) m.color = patch.color;
          if (patch.time !== undefined) m.time = clamp(patch.time, 0, d.settings.duration);
          d.markers.sort((a, b) => a.time - b.time);
        },
        { coalesce: `marker:${id}` },
      );
    },

    removeMarker: (id) => {
      edit('Delete marker', (d) => {
        d.markers = d.markers.filter((m) => m.id !== id);
      });
      if (get().selectedMarkerId === id) set({ selectedMarkerId: null });
    },

    /* -------------------------------- audio -------------------------------- */

    importAudioAsset: (asset, atTime) => {
      let clipId = '';
      edit('Import audio', (d) => {
        d.audioAssets = { ...d.audioAssets, [asset.id]: asset };
        const start = clamp(atTime ?? get().time, 0, d.settings.duration);
        const len = asset.duration;
        const lane = pickLane(d, null, start, len);
        const color = CLIP_COLORS[lane % CLIP_COLORS.length];
        const clip: AudioClip = {
          id: uid('clip'),
          assetId: asset.id,
          name: asset.name,
          start: Math.round(start * 1000) / 1000,
          trimStart: 0,
          trimEnd: 0,
          lane,
          volume: 1,
          fadeIn: 0.02,
          fadeOut: 0.15,
          muted: false,
          solo: false,
          color,
        };
        d.audioClips.push(clip);
        clipId = clip.id;
      });
      if (clipId) set({ selectedClipId: clipId, selectedLayerId: null });
      get().showToast(`${asset.name} added to the timeline`, 'success');
    },

    updateAudioClip: (clipId, patch, opts) => {
      edit(
        opts?.label ?? 'Edit audio clip',
        (d) => {
          const clip = d.audioClips.find((c) => c.id === clipId);
          if (!clip) return;
          const asset = d.audioAssets[clip.assetId];
          const prevStart = clip.start;
          const prevTrimStart = clip.trimStart;
          const prevTrimEnd = clip.trimEnd;
          if (patch.name !== undefined) clip.name = patch.name;
          if (patch.start !== undefined) clip.start = Math.max(0, Math.round(patch.start * 1000) / 1000);
          if (patch.lane !== undefined) clip.lane = Math.max(0, Math.round(patch.lane));
          if (patch.trimStart !== undefined) clip.trimStart = Math.max(0, patch.trimStart);
          if (patch.trimEnd !== undefined) clip.trimEnd = Math.max(0, patch.trimEnd);
          if (asset) {
            const total = asset.duration;
            if (clip.trimStart + clip.trimEnd > total - 0.05) {
              clip.trimStart = prevTrimStart;
              clip.trimEnd = prevTrimEnd;
            }
          }
          if (patch.volume !== undefined) clip.volume = clamp(patch.volume, 0, 2);
          if (patch.fadeIn !== undefined) clip.fadeIn = Math.max(0, patch.fadeIn);
          if (patch.fadeOut !== undefined) clip.fadeOut = Math.max(0, patch.fadeOut);
          if (asset) {
            const len = clipLength(asset, clip);
            if (clip.fadeIn + clip.fadeOut > len) {
              // Keep fades from overlapping; prefer the most recently edited one.
              if (patch.fadeIn !== undefined) clip.fadeIn = Math.max(0, len - clip.fadeOut);
              else clip.fadeOut = Math.max(0, len - clip.fadeIn);
            }
          }
          if (patch.muted !== undefined) clip.muted = patch.muted;
          if (patch.solo !== undefined) clip.solo = patch.solo;
          if (patch.color !== undefined) clip.color = patch.color;
          if (asset && (clip.start !== prevStart || clip.trimStart !== prevTrimStart || clip.trimEnd !== prevTrimEnd || patch.lane !== undefined)) {
            const preferred = patch.lane !== undefined ? clip.lane : clip.lane;
            clip.lane = pickLane(d, clip.id, clip.start, clipLength(asset, clip), preferred);
          }
        },
        { coalesce: opts?.coalesce },
      );
    },

    deleteAudioClip: (clipId) => {
      edit('Delete audio clip', (d) => {
        d.audioClips = d.audioClips.filter((c) => c.id !== clipId);
      });
      if (get().selectedClipId === clipId) {
        set({ selectedClipId: get().project.audioClips[0]?.id ?? null });
      }
    },

    setBeatGrid: (grid, opts) => {
      edit('Beat detection', (d) => {
        d.beatGrid = grid;
        if (opts?.enableSnap !== undefined) d.beatSnap = opts.enableSnap;
      });
    },

    /* ------------------------------ backgrounds ------------------------------ */

    addBackgroundFromAsset: (asset, name) => {
      let layerId = '';
      edit('Add background', (d) => {
        d.images = { ...d.images, [asset.id]: asset };
        const layer: BackgroundLayer = {
          id: uid('layer'),
          name: name ?? asset.name,
          imageId: asset.id,
          visible: true,
          opacity: 1,
          x: 0,
          y: 0,
          scale: 1,
          parallax: 0.35,
          fit: 'cover',
        };
        d.backgrounds.push(layer);
        layerId = layer.id;
      });
      if (layerId) set({ selectedLayerId: layerId });
      get().showToast('Background layer added. Set parallax and opacity in the panel.', 'success');
    },

    addBackgroundFromExisting: (imageId) => {
      const img = get().project.images[imageId];
      if (!img) return;
      let layerId = '';
      edit('Add background layer', (d) => {
        const layer: BackgroundLayer = {
          id: uid('layer'),
          name: img.name,
          imageId,
          visible: true,
          opacity: 1,
          x: 0,
          y: 0,
          scale: 1,
          parallax: 0.35,
          fit: 'cover',
        };
        d.backgrounds.push(layer);
        layerId = layer.id;
      });
      if (layerId) set({ selectedLayerId: layerId });
    },

    updateBackgroundLayer: (id, patch, opts) => {
      edit(
        opts?.label ?? 'Edit background',
        (d) => {
          const layer = d.backgrounds.find((b) => b.id === id);
          if (!layer) return;
          if (patch.name !== undefined) layer.name = patch.name;
          if (patch.imageId !== undefined) layer.imageId = patch.imageId;
          if (patch.visible !== undefined) layer.visible = patch.visible;
          if (patch.opacity !== undefined) layer.opacity = clamp(patch.opacity, 0, 1);
          if (patch.x !== undefined) layer.x = patch.x;
          if (patch.y !== undefined) layer.y = patch.y;
          if (patch.scale !== undefined) layer.scale = clamp(patch.scale, 0.05, 10);
          if (patch.parallax !== undefined) layer.parallax = clamp(patch.parallax, 0, 2);
          if (patch.fit !== undefined) layer.fit = patch.fit;
          if (patch.locked !== undefined) layer.locked = patch.locked;
        },
        { coalesce: opts?.coalesce },
      );
    },

    removeBackgroundLayer: (id) => {
      edit('Delete background layer', (d) => {
        d.backgrounds = d.backgrounds.filter((b) => b.id !== id);
      });
      if (get().selectedLayerId === id) {
        const bgs = get().project.backgrounds;
        set({ selectedLayerId: bgs[bgs.length - 1]?.id ?? null });
      }
    },

    duplicateBackgroundLayer: (id) => {
      let newId = '';
      edit('Duplicate background layer', (d) => {
        const idx = d.backgrounds.findIndex((b) => b.id === id);
        if (idx < 0) return;
        const copy: BackgroundLayer = { ...structuredClone(d.backgrounds[idx]), id: uid('layer'), name: `${d.backgrounds[idx].name} copy`, x: d.backgrounds[idx].x + 24, y: d.backgrounds[idx].y + 12 };
        d.backgrounds.splice(idx + 1, 0, copy);
        newId = copy.id;
      });
      if (newId) set({ selectedLayerId: newId });
    },

    moveBackgroundLayer: (id, dir) => {
      edit('Reorder background layer', (d) => {
        const idx = d.backgrounds.findIndex((b) => b.id === id);
        const target = idx + dir;
        if (idx < 0 || target < 0 || target >= d.backgrounds.length) return;
        const [layer] = d.backgrounds.splice(idx, 1);
        d.backgrounds.splice(target, 0, layer);
      });
    },

  };
});

/* Convenience selectors used across the UI. */
export function getActiveCharacter(state: QuickState): Character | undefined {
  return activeCharOf(state.project);
}

export function getDisplayedRig(state: QuickState): Rig | undefined {
  return rigOfChar(activeCharOf(state.project));
}

export function getSelectedPart(state: QuickState): RigPart | undefined {
  if (!state.selectedPartId) return undefined;
  return rigOfChar(activeCharOf(state.project))?.parts.find((p) => p.id === state.selectedPartId);
}

export function getSelectedTrack(state: QuickState): AnyTrack | undefined {
  const ref = state.selectedKeys[0];
  if (!ref) return undefined;
  return state.project.tracks.find((t) => t.id === ref.trackId);
}

export function getSelectedKey(state: QuickState): Keyframe<unknown> | undefined {
  const ref = state.selectedKeys[0];
  if (!ref) return undefined;
  return state.project.tracks.find((t) => t.id === ref.trackId)?.keys.find((k) => k.id === ref.keyId);
}

export { FACE_SLOTS, DEFAULT_CAMERA };
export type { Character, Rig, RigPart, ImageAsset, AudioAsset, AudioClip, Project, BackgroundLayer };
