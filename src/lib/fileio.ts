/**
 * File dialogs and project (de)serialisation.
 *
 * Tauri uses the native dialog + fs plugins, which also handle Android content:// URIs.
 * In a normal browser the same functions fall back to file inputs and downloads, so the
 * app stays fully usable in the web preview.
 */
import type { AnyTrack, AudioAsset, AudioClip, BackgroundLayer, Character, ImageAsset, Project, Rig, RigPart } from './types';
import { DEFAULT_FACE_SLOT_OFFSETS, DEFAULT_PART_POSE, FACE_SLOTS, faceHostRole, hasArms } from './types';
import { aspectFromSize, aspectDimensions, convertRigBodyType, createBlankCharacter, createScaffoldRig } from './templates';
import { repairRig } from './rigUtils';
import { uid, nowIso } from './ids';
import { clamp } from './math';

export function isTauriApp(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return '__TAURI_INTERNALS__' in w || '__TAURI__' in w;
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ')
      .slice(0, 80) || 'quickwright-project'
  );
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ------------------------------------------------------------------ */
/* File pickers (imports work through a standard file input everywhere) */
/* ------------------------------------------------------------------ */

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';
    document.body.appendChild(input);
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    // Some WebViews do not fire 'cancel'; a focus check helps clean up.
    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => {
          if (!settled && document.body.contains(input) && (!input.files || input.files.length === 0)) finish([]);
        }, 800);
      },
      { once: true },
    );
    input.click();
  });
}

/* ------------------------------------------------------------------ */
/* Saving and opening                                                   */
/* ------------------------------------------------------------------ */

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface SaveResult {
  saved: boolean;
  path?: string;
}

/** Save any binary blob. Uses a native Save dialog in Tauri, a download in the browser. */
export async function saveBinaryFile(
  bytes: Uint8Array,
  suggestedName: string,
  mime: string,
  filters?: FileFilter[],
): Promise<SaveResult> {
  const name = sanitizeFilename(suggestedName).replace(/ /g, '-');
  if (isTauriApp()) {
    try {
      const [{ save }, { writeFile }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/plugin-fs'),
      ]);
      const path = await save({ defaultPath: name, filters });
      if (!path) return { saved: false };
      await writeFile(path, bytes);
      return { saved: true, path };
    } catch (err) {
      // Fall back to the download path if the native plugin is unavailable for any reason.
      console.warn('[fileio] native save failed, falling back to download', err);
    }
  }
  triggerDownload(new Blob([bytes.slice().buffer], { type: mime }), name);
  return { saved: true };
}

export async function saveTextFile(
  text: string,
  suggestedName: string,
  mime: string,
  filters?: FileFilter[],
): Promise<SaveResult> {
  return saveBinaryFile(new TextEncoder().encode(text), suggestedName, mime, filters);
}

/** Save a project as a single `.qwr` bundle. */
export async function saveProjectToFile(project: Project): Promise<SaveResult> {
  const filename = `${sanitizeFilename(project.name).replace(/ /g, '-')}.qwr`;
  const text = serializeProject(project);
  const res = await saveTextFile(text, filename, 'application/json', [{ name: 'Quickwright Project', extensions: ['qwr'] }]);
  return res;
}

export async function openProjectFromFile(): Promise<{ project: Project; filename: string } | null> {
  if (isTauriApp()) {
    try {
      const [{ open }, { readTextFile }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/plugin-fs'),
      ]);
      const selected = await open({
        multiple: false,
        directory: false,
        filters: [{ name: 'Quickwright Project', extensions: ['qwr'] }],
      });
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (!path) return null;
      const text = await readTextFile(path);
      const filename = String(path).split(/[\\/]/).pop() ?? 'project.qwr';
      return { project: parseProjectText(text), filename };
    } catch (err) {
      console.warn('[fileio] native open failed, falling back to file input', err);
    }
  }
  const files = await pickFiles('.qwr,.json,application/json', false);
  if (files.length === 0) return null;
  const text = await files[0].text();
  return { project: parseProjectText(text), filename: files[0].name };
}

/* ------------------------------------------------------------------ */
/* Project serialisation & validation                                  */
/* ------------------------------------------------------------------ */

export function serializeProject(project: Project): string {
  const out: Project = { ...project, updatedAt: nowIso(), app: 'Quickwright 1.2.0' };
  return JSON.stringify(out);
}

export function parseProjectText(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON and cannot be opened as a Quickwright project.');
  }
  return normalizeProject(raw);
}

function finite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function normalizeImageAsset(raw: any, id: string): ImageAsset | null {
  if (!raw || typeof raw !== 'object' || typeof raw.dataUrl !== 'string') return null;
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : 'Image',
    mime: typeof raw.mime === 'string' ? raw.mime : 'image/png',
    dataUrl: raw.dataUrl,
    width: Math.max(1, Math.round(finite(raw.width, 256))),
    height: Math.max(1, Math.round(finite(raw.height, 256))),
    bytes: finite(raw.bytes, raw.dataUrl.length),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
  };
}

function normalizePart(raw: any): RigPart | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const slot = raw.slotSize && typeof raw.slotSize === 'object' ? raw.slotSize : {};
  const rest = raw.rest && typeof raw.rest === 'object' ? raw.rest : {};
  const pivot = raw.pivot && typeof raw.pivot === 'object' ? raw.pivot : {};
  const bone = raw.bone && typeof raw.bone === 'object' ? raw.bone : {};
  const limit = raw.rotationLimit && typeof raw.rotationLimit === 'object' ? raw.rotationLimit : null;
  const role = typeof raw.role === 'string' ? raw.role : 'extra';
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : 'Part',
    role,
    imageId: typeof raw.imageId === 'string' ? raw.imageId : null,
    parentId: typeof raw.parentId === 'string' ? raw.parentId : null,
    pivot: { x: finite(pivot.x, 0.5), y: finite(pivot.y, 0.5) },
    rest: {
      x: finite(rest.x, 0),
      y: finite(rest.y, 0),
      rotation: finite(rest.rotation, 0),
      scaleX: finite(rest.scaleX, 1),
      scaleY: finite(rest.scaleY, 1),
      opacity: clamp(finite(rest.opacity, 1), 0, 1),
    },
    bone: { x: finite(bone.x, 0), y: finite(bone.y, 50) },
    z: finite(raw.z, 20),
    visible: raw.visible !== false,
    tint: typeof raw.tint === 'string' ? raw.tint : '',
    flipX: Boolean(raw.flipX),
    rotationLimit: limit ? { min: finite(limit.min, -180), max: finite(limit.max, 180) } : null,
    slotSize: { w: Math.max(1, finite(slot.w, 120)), h: Math.max(1, finite(slot.h, 120)) },
    artScale: clamp(finite(raw.artScale, 1), 0.05, 8),
    extra: raw.extra ? true : undefined,
  };
}

function normalizeRig(raw: any, fallbackName: string): Rig {
  const parts: RigPart[] = Array.isArray(raw?.parts)
    ? raw.parts.map(normalizePart).filter((p: RigPart | null): p is RigPart => Boolean(p))
    : [];
  const variantsRaw = raw?.face?.variants ?? {};
  const variants: any = {};
  for (const slot of FACE_SLOTS) {
    const list = Array.isArray(variantsRaw[slot]) ? variantsRaw[slot] : [];
    variants[slot] = list
      .filter((v: any) => v && typeof v.id === 'string')
      .map((v: any) => ({
        id: v.id,
        name: typeof v.name === 'string' ? v.name : 'Shape',
        imageId: typeof v.imageId === 'string' ? v.imageId : null,
      }));
    if (variants[slot].length === 0) variants[slot] = [{ id: uid('fv'), name: 'Default', imageId: null }];
  }
  const slotOffsetsRaw = raw?.face?.slotOffsets ?? {};
  const slotOffsets = {} as Record<(typeof FACE_SLOTS)[number], { x: number; y: number }>;
  for (const slot of FACE_SLOTS) {
    slotOffsets[slot] = {
      x: finite(slotOffsetsRaw?.[slot]?.x, DEFAULT_FACE_SLOT_OFFSETS[slot].x),
      y: finite(slotOffsetsRaw?.[slot]?.y, DEFAULT_FACE_SLOT_OFFSETS[slot].y),
    };
  }
  const rig: Rig = {
    id: typeof raw?.id === 'string' ? raw.id : uid('rig'),
    name: typeof raw?.name === 'string' ? raw.name : fallbackName,
    parts,
    face: {
      parentPartId: typeof raw?.face?.parentPartId === 'string' ? raw.face.parentPartId : null,
      offset: { x: finite(raw?.face?.offset?.x, 0), y: finite(raw?.face?.offset?.y, 0) },
      scale: finite(raw?.face?.scale, 1),
      variants,
      slotOffsets,
    },
    ikChains: Array.isArray(raw?.ikChains)
      ? raw.ikChains
          .filter((c: any) => c && typeof c.id === 'string' && typeof c.upperPartId === 'string' && typeof c.lowerPartId === 'string')
          .map((c: any) => ({
            id: c.id,
            name: typeof c.name === 'string' ? c.name : 'IK Chain',
            upperPartId: c.upperPartId,
            lowerPartId: c.lowerPartId,
            enabled: Boolean(c.enabled),
            target: { x: finite(c.target?.x, 0), y: finite(c.target?.y, 0) },
            bend: c.bend === -1 ? -1 : 1,
          }))
      : [],
  };
  repairRig(rig);
  return rig;
}

function normalizeCharacter(raw: any, index: number): Character {
  // Older projects used the "noArms" body type. It is now the South Park cutout body type.
  const legacyNoArms = raw?.bodyType === 'noArms';
  const rawType = legacyNoArms ? 'southPark' : raw?.bodyType;
  const bodyType: Character['bodyType'] = rawType === 'southPark' || rawType === 'objectShow' ? rawType : 'regular';
  let bodies: Rig[] = Array.isArray(raw?.bodies)
    ? raw.bodies.map((r: any, i: number) => normalizeRig(r, i === 0 ? 'Default' : `Body ${i + 1}`))
    : [];
  if (bodies.length === 0) bodies = [createScaffoldRig(bodyType, 'Default')];
  if (legacyNoArms) {
    // Old No Arms rigs become South Park rigs: existing parts stay, missing arm parts are added.
    bodies = bodies.map((r) => {
      const converted = convertRigBodyType(r, 'southPark');
      converted.id = r.id;
      converted.name = r.name;
      return converted;
    });
  }
  const activeBodyId = bodies.some((b) => b.id === raw?.activeBodyId) ? raw.activeBodyId : bodies[0].id;
  const faceState: Character['faceState'] = { eyes: '', brows: '', mouth: '' };
  const activeRig = bodies.find((b) => b.id === activeBodyId)!;
  for (const slot of FACE_SLOTS) {
    const wanted = raw?.faceState?.[slot];
    faceState[slot] = activeRig.face.variants[slot].some((v) => v.id === wanted)
      ? wanted
      : activeRig.face.variants[slot][0]?.id ?? '';
  }
  return {
    id: typeof raw?.id === 'string' ? raw.id : uid('char'),
    name: typeof raw?.name === 'string' ? raw.name : `Character ${index + 1}`,
    bodyType,
    origin: { x: finite(raw?.origin?.x, 640), y: finite(raw?.origin?.y, 420) },
    scale: Math.max(0.05, finite(raw?.scale, 0.8)),
    bodies,
    activeBodyId,
    faceState,
  };
}

function normalizeTrack(raw: any): AnyTrack | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !Array.isArray(raw.keys)) return null;
  const keys = raw.keys
    .filter((k: any) => k && typeof k.id === 'string' && typeof k.time === 'number' && Number.isFinite(k.time))
    .map((k: any) => ({
      id: k.id,
      time: Math.max(0, k.time),
      value: k.value,
      easing: typeof k.easing === 'string' ? k.easing : 'easeInOut',
      bezier: Array.isArray(k.bezier) && k.bezier.length === 4 ? k.bezier : undefined,
    }))
    .sort((a: any, b: any) => a.time - b.time);
  if (keys.length === 0) return null;
  const kind = raw.kind;
  if (kind === 'part' && typeof raw.characterId === 'string' && typeof raw.partId === 'string') {
    return {
      id: raw.id,
      kind: 'part',
      characterId: raw.characterId,
      partId: raw.partId,
      keys: keys.map((k: any) => {
        const v = k.value ?? {};
        return {
          ...k,
          value: {
            x: finite(v.x, 0),
            y: finite(v.y, 0),
            rotation: finite(v.rotation, 0),
            scaleX: finite(v.scaleX, 1),
            scaleY: finite(v.scaleY, 1),
            opacity: finite(v.opacity, 1),
          },
        };
      }),
    } as AnyTrack;
  }
  if (kind === 'face' && typeof raw.characterId === 'string' && FACE_SLOTS.includes(raw.slot)) {
    return { id: raw.id, kind: 'face', characterId: raw.characterId, slot: raw.slot, keys } as AnyTrack;
  }
  if (kind === 'body' && typeof raw.characterId === 'string') {
    return { id: raw.id, kind: 'body', characterId: raw.characterId, keys } as AnyTrack;
  }
  if (kind === 'ik' && typeof raw.characterId === 'string' && typeof raw.chainId === 'string') {
    return {
      id: raw.id,
      kind: 'ik',
      characterId: raw.characterId,
      chainId: raw.chainId,
      keys: keys.map((k: any) => ({ ...k, value: { x: finite(k.value?.x, 0), y: finite(k.value?.y, 0) } })),
    } as AnyTrack;
  }
  if (kind === 'camera') {
    return {
      id: raw.id,
      kind: 'camera',
      keys: keys.map((k: any) => ({
        ...k,
        value: { x: finite(k.value?.x, 0), y: finite(k.value?.y, 0), zoom: Math.max(0.05, finite(k.value?.zoom, 1)) },
      })),
    } as AnyTrack;
  }
  return null;
}

/** Validate and repair a raw object into a Project. Throws a friendly error for non-project files. */
export function normalizeProject(raw: any): Project {
  if (!raw || typeof raw !== 'object' || raw.format !== 'quickwright-project') {
    throw new Error('This is not a Quickwright project file (.qwr).');
  }
  const settingsRaw = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const width = clamp(Math.round(finite(settingsRaw.width, 1280)), 64, 4096);
  const height = clamp(Math.round(finite(settingsRaw.height, 720)), 64, 4096);
  const aspect = ['16:9', '9:16', '1:1', '4:5', 'custom'].includes(settingsRaw.aspect)
    ? settingsRaw.aspect
    : aspectFromSize(width, height);
  const project: Project = {
    format: 'quickwright-project',
    version: 1,
    app: 'Quickwright 1.2.0',
    id: typeof raw.id === 'string' ? raw.id : uid('proj'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled Project',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
    settings: {
      width,
      height,
      aspect,
      fps: clamp(Math.round(finite(settingsRaw.fps, 30)), 1, 60),
      duration: clamp(finite(settingsRaw.duration, 8), 0.5, 600),
      backgroundColor: typeof settingsRaw.backgroundColor === 'string' ? settingsRaw.backgroundColor : '#0f1322',
    },
    images: {},
    characters: [],
    activeCharacterId: '',
    tracks: [],
    audioAssets: {},
    audioClips: [],
    beatGrid: null,
    beatSnap: Boolean(raw.beatSnap),
    backgrounds: [],
    markers: [],
  };

  // Images
  if (raw.images && typeof raw.images === 'object') {
    for (const [id, value] of Object.entries(raw.images)) {
      const asset = normalizeImageAsset(value, id);
      if (asset) project.images[id] = asset;
    }
  }

  // Audio assets
  if (raw.audioAssets && typeof raw.audioAssets === 'object') {
    for (const [id, value] of Object.entries(raw.audioAssets)) {
      const a = value as any;
      if (!a || typeof a.dataUrl !== 'string') continue;
      const asset: AudioAsset = {
        id,
        name: typeof a.name === 'string' ? a.name : 'Audio',
        mime: typeof a.mime === 'string' ? a.mime : 'audio/wav',
        dataUrl: a.dataUrl,
        duration: Math.max(0, finite(a.duration, 0)),
        sampleRate: finite(a.sampleRate, 44100),
        channels: Math.max(1, Math.round(finite(a.channels, 1))),
        peaks: Array.isArray(a.peaks) ? a.peaks.map((n: number) => clamp(finite(n, 0), 0, 1)) : [],
        bytes: finite(a.bytes, a.dataUrl.length),
      };
      project.audioAssets[id] = asset;
    }
  }

  // Characters
  if (Array.isArray(raw.characters)) {
    project.characters = raw.characters.map((c: any, i: number) => normalizeCharacter(c, i));
  }
  if (project.characters.length === 0) {
    const ch = createBlankCharacter(project, 'Character 1', 'regular');
    project.characters.push(ch);
  }
  project.activeCharacterId = project.characters.some((c) => c.id === raw.activeCharacterId)
    ? raw.activeCharacterId
    : project.characters[0].id;

  // Characters must keep at least one body; faceState must be valid.
  for (const ch of project.characters) {
    if (ch.bodies.length === 0) ch.bodies.push(createScaffoldRig(ch.bodyType, 'Default'));
    if (!ch.bodies.some((b) => b.id === ch.activeBodyId)) ch.activeBodyId = ch.bodies[0].id;
  }

  // Tracks
  if (Array.isArray(raw.tracks)) {
    const charIds = new Set(project.characters.map((c) => c.id));
    project.tracks = (raw.tracks as unknown[])
      .map((t) => normalizeTrack(t))
      .filter((t: AnyTrack | null): t is AnyTrack => Boolean(t))
      .filter((t) => t.kind === 'camera' || (t as any).characterId === undefined || charIds.has((t as any).characterId));
    // Drop part tracks that reference parts no longer present in any body.
    const partIds = new Set<string>();
    const chainIds = new Set<string>();
    for (const ch of project.characters) {
      for (const b of ch.bodies) {
        for (const p of b.parts) partIds.add(p.id);
        for (const c of b.ikChains) chainIds.add(c.id);
      }
    }
    project.tracks = project.tracks.filter((t: AnyTrack) => {
      if (t.kind === 'part') return partIds.has(t.partId);
      if (t.kind === 'ik') return chainIds.has(t.chainId);
      return true;
    });
  }

  // Audio clips
  if (Array.isArray(raw.audioClips)) {
    for (const c of raw.audioClips as any[]) {
      if (!c || typeof c.id !== 'string' || typeof c.assetId !== 'string' || !project.audioAssets[c.assetId]) continue;
      const clip: AudioClip = {
        id: c.id,
        assetId: c.assetId,
        name: typeof c.name === 'string' ? c.name : project.audioAssets[c.assetId].name,
        start: Math.max(0, finite(c.start, 0)),
        trimStart: Math.max(0, finite(c.trimStart, 0)),
        trimEnd: Math.max(0, finite(c.trimEnd, 0)),
        lane: Math.max(0, Math.round(finite(c.lane, 0))),
        volume: clamp(finite(c.volume, 1), 0, 2),
        fadeIn: Math.max(0, finite(c.fadeIn, 0)),
        fadeOut: Math.max(0, finite(c.fadeOut, 0)),
        muted: Boolean(c.muted),
        solo: Boolean(c.solo),
        color: typeof c.color === 'string' ? c.color : '#c8ff4d',
      };
      const total = project.audioAssets[clip.assetId].duration;
      if (total > 0 && clip.trimStart + clip.trimEnd > total - 0.01) {
        clip.trimStart = 0;
        clip.trimEnd = 0;
      }
      project.audioClips.push(clip);
    }
  }

  // Beat grid
  if (raw.beatGrid && typeof raw.beatGrid === 'object' && Array.isArray(raw.beatGrid.beats)) {
    const beats = raw.beatGrid.beats.filter((n: any) => typeof n === 'number' && Number.isFinite(n) && n >= 0).sort((a: number, b: number) => a - b);
    if (beats.length > 0) {
      project.beatGrid = {
        bpm: Math.max(0, finite(raw.beatGrid.bpm, 0)),
        offset: Math.max(0, finite(raw.beatGrid.offset, 0)),
        beats,
        sourceClipId: typeof raw.beatGrid.sourceClipId === 'string' ? raw.beatGrid.sourceClipId : undefined,
      };
    }
  }

  // Backgrounds
  if (Array.isArray(raw.backgrounds)) {
    for (const b of raw.backgrounds as any[]) {
      if (!b || typeof b.id !== 'string' || typeof b.imageId !== 'string' || !project.images[b.imageId]) continue;
      const layer: BackgroundLayer = {
        id: b.id,
        name: typeof b.name === 'string' ? b.name : 'Background',
        imageId: b.imageId,
        visible: b.visible !== false,
        opacity: clamp(finite(b.opacity, 1), 0, 1),
        x: finite(b.x, 0),
        y: finite(b.y, 0),
        scale: clamp(finite(b.scale, 1), 0.05, 10),
        parallax: clamp(finite(b.parallax, 0.35), 0, 2),
        fit: b.fit === 'contain' || b.fit === 'stretch' ? b.fit : 'cover',
        locked: Boolean(b.locked),
      };
      project.backgrounds.push(layer);
    }
  }

  // Markers
  if (Array.isArray(raw.markers)) {
    for (const m of raw.markers as any[]) {
      if (!m || typeof m.id !== 'string') continue;
      project.markers.push({
        id: m.id,
        time: clamp(finite(m.time, 0), 0, project.settings.duration),
        label: typeof m.label === 'string' ? m.label : 'Marker',
        color: typeof m.color === 'string' ? m.color : '#57e6ff',
      });
    }
    project.markers.sort((a, b) => a.time - b.time);
  }

  // Make sure helper exports stay referenced so tree-shaking keeps the module tidy.
  void hasArms;
  void faceHostRole;
  void DEFAULT_PART_POSE;
  void aspectDimensions;
  return project;
}
