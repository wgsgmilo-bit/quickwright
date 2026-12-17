import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon, type IconName } from './Icon';
import { useStore, type KeyRef } from '../store';
import {
  FACE_SLOTS,
  PART_ROLE_LABELS,
  type AudioAsset,
  type AudioClip,
  type BodyTrack,
  type CameraTrack,
  type Character,
  type FaceSlot,
  type FaceTrack,
  type IKTrack,
  type Keyframe,
  type PartRole,
  type PartTrack,
  type Project,
  type Vec2,
} from '../lib/types';
import { clamp, hexToRgba } from '../lib/math';
import { evaluateScene } from '../lib/evaluate';

const HEAD_W = 172;
const ROW_H = 30;
const GROUP_H = 28;
const LANE_H = 48;
const RULER_H = 28;
const MIN_PPS = 30;
const MAX_PPS = 460;

const KIND_COLORS: Record<string, string> = {
  camera: '#ff63c8',
  body: '#ffb347',
  face: '#57e6ff',
  ik: '#a78bfa',
  part: '#c8ff4d',
};

const PART_COLORS: Record<PartRole, string> = {
  head: '#7dd3fc',
  torso: '#a78bfa',
  upperArmL: '#34d399',
  lowerArmL: '#34d399',
  handL: '#f472b6',
  upperArmR: '#34d399',
  lowerArmR: '#34d399',
  handR: '#f472b6',
  upperLegL: '#fbbf24',
  lowerLegL: '#fbbf24',
  footL: '#fb923c',
  upperLegR: '#fbbf24',
  lowerLegR: '#fbbf24',
  footR: '#fb923c',
  extra: '#94a3b8',
};

const FACE_LABELS: Record<FaceSlot, string> = { eyes: 'Eyes', brows: 'Brows', mouth: 'Mouth' };

function formatClock(t: number): string {
  const safe = Math.max(0, t);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function formatTick(t: number, step: number): string {
  if (t >= 60) {
    const m = Math.floor(t / 60);
    const s = Math.round(t - m * 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  if (step < 0.1) return `${t.toFixed(2)}s`;
  if (step < 1) return `${t.toFixed(1)}s`;
  return `${Math.round(t)}s`;
}

function tickStep(pps: number): number {
  const steps = [0.02, 0.04, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  for (const s of steps) {
    if (s * pps >= 66) return s;
  }
  return steps[steps.length - 1];
}

/** Snap to the nearest beat/marker when close (and snap is on), otherwise to a frame. */
function snapTime(raw: number, project: Project, enabled: boolean, pps: number, thresholdPx = 9): number {
  const fps = Math.max(1, project.settings.fps || 24);
  const duration = project.settings.duration;
  const t = clamp(raw, 0, duration);
  const frameT = clamp(Math.round(t * fps) / fps, 0, duration);
  if (!enabled) return frameT;
  const threshold = Math.max(1.4 / fps, thresholdPx / pps);
  let best: number | null = null;
  let bestD = Infinity;
  if (project.beatGrid) {
    for (const b of project.beatGrid.beats) {
      const d = Math.abs(b - t);
      if (d < bestD && b >= 0 && b <= duration) {
        bestD = d;
        best = b;
      }
    }
  }
  for (const m of project.markers) {
    const d = Math.abs(m.time - t);
    if (d < bestD) {
      bestD = d;
      best = m.time;
    }
  }
  if (best !== null && bestD <= threshold) return clamp(Math.round(best * 10000) / 10000, 0, duration);
  return frameT;
}

function partInfoFor(char: Character, partId: string): { name: string; role: PartRole } {
  for (const rig of char.bodies) {
    const p = rig.parts.find((x) => x.id === partId);
    if (p) return { name: p.name, role: p.role };
  }
  return { name: 'Part', role: 'extra' };
}

function faceVariantName(char: Character, slot: FaceSlot, variantId: string): string {
  for (const rig of char.bodies) {
    const v = rig.face.variants[slot]?.find((x) => x.id === variantId);
    if (v) return v.name;
  }
  return '—';
}

function describeKeyValue(kind: string, value: unknown): string {
  if (kind === 'part') {
    const p = value as { x: number; y: number; rotation: number; scaleX: number; scaleY: number; opacity: number };
    return `x ${p.x.toFixed(1)} · y ${p.y.toFixed(1)} · rot ${p.rotation.toFixed(1)}° · scale ${p.scaleX.toFixed(2)} · opacity ${Math.round(p.opacity * 100)}%`;
  }
  if (kind === 'camera') {
    const c = value as { x: number; y: number; zoom: number };
    return `camera x ${c.x.toFixed(0)} · y ${c.y.toFixed(0)} · zoom ${c.zoom.toFixed(2)}×`;
  }
  if (kind === 'ik') {
    const v = value as Vec2;
    return `IK target ${v.x.toFixed(0)}, ${v.y.toFixed(0)}`;
  }
  return String(value ?? '');
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type Row =
  | { key: string; kind: 'camera'; track?: CameraTrack }
  | { key: string; kind: 'group'; characterId: string }
  | { key: string; kind: 'body'; characterId: string; track?: BodyTrack }
  | { key: string; kind: 'face'; characterId: string; slot: FaceSlot; track?: FaceTrack }
  | { key: string; kind: 'ik'; characterId: string; chainId: string; chainName: string; track: IKTrack }
  | { key: string; kind: 'part'; characterId: string; partId: string; partName: string; role: PartRole; track: PartTrack }
  | { key: string; kind: 'audioGroup' }
  | { key: string; kind: 'audioEmpty' }
  | { key: string; kind: 'audioLane'; lane: number; clips: AudioClip[] };

/* ------------------------------------------------------------------ */
/* Waveform + clip block                                               */
/* ------------------------------------------------------------------ */

function drawWaveform(
  canvas: HTMLCanvasElement,
  widthCss: number,
  asset: AudioAsset,
  clip: AudioClip,
) {
  const h = 30;
  const w = Math.max(2, Math.floor(widthCss));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(2, Math.floor(w * dpr));
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const peaks = asset.peaks;
  const total = Math.max(0.01, asset.duration);
  const len = Math.max(0.01, total - clip.trimStart - clip.trimEnd);
  const srcStart = clip.trimStart / total;
  const srcEnd = Math.min(1, (clip.trimStart + len) / total);
  const mid = h / 2;
  const volScale = clamp(clip.volume, 0, 1.6);

  // Center line.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, mid - 0.5, w, 1);

  if (peaks.length > 0) {
    const barW = 2;
    const gap = 1;
    const count = Math.max(1, Math.floor(w / (barW + gap)));
    ctx.fillStyle = hexToRgba(clip.color, 0.92);
    for (let i = 0; i < count; i++) {
      const u0 = i / count;
      const u1 = (i + 1) / count;
      const i0 = Math.floor((srcStart + u0 * (srcEnd - srcStart)) * peaks.length);
      const i1 = Math.max(i0 + 1, Math.floor((srcStart + u1 * (srcEnd - srcStart)) * peaks.length));
      let peak = 0;
      for (let j = i0; j < i1 && j < peaks.length; j++) peak = Math.max(peak, peaks[j]);
      const amp = Math.max(1.2, Math.min(mid - 1, peak * (mid - 1) * 1.15 * volScale));
      ctx.fillRect(i * (barW + gap), mid - amp, barW, amp * 2);
    }
  } else {
    ctx.fillStyle = hexToRgba(clip.color, 0.45);
    for (let x = 0; x < w; x += 4) {
      const amp = 2 + ((x * 7) % 5);
      ctx.fillRect(x, mid - amp, 2, amp * 2);
    }
  }

  // Fade-in / fade-out veils.
  if (clip.fadeIn > 0.001) {
    const fw = Math.min(w, (clip.fadeIn / len) * w);
    const g = ctx.createLinearGradient(0, 0, fw, 0);
    g.addColorStop(0, 'rgba(6,9,15,0.72)');
    g.addColorStop(1, 'rgba(6,9,15,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, fw, h);
  }
  if (clip.fadeOut > 0.001) {
    const fw = Math.min(w, (clip.fadeOut / len) * w);
    const g = ctx.createLinearGradient(w - fw, 0, w, 0);
    g.addColorStop(0, 'rgba(6,9,15,0)');
    g.addColorStop(1, 'rgba(6,9,15,0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(w - fw, 0, fw, h);
  }
}

interface ClipBlockProps {
  clip: AudioClip;
  asset: AudioAsset | undefined;
  pps: number;
  duration: number;
  laneCount: number;
  fps: number;
  beatSnap: boolean;
  project: Project;
  selected: boolean;
}

function ClipBlock({ clip, asset, pps, duration, laneCount, fps, beatSnap, project, selected }: ClipBlockProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const updateAudioClip = useStore((s) => s.updateAudioClip);
  const selectClip = useStore((s) => s.selectClip);
  const dragRef = useRef<{
    mode: 'move' | 'trimL' | 'trimR';
    pointerId: number;
    startX: number;
    startY: number;
    origStart: number;
    origLane: number;
    origTrimStart: number;
    origTrimEnd: number;
    total: number;
  } | null>(null);

  const total = asset?.duration ?? 0.01;
  const len = Math.max(0.05, total - clip.trimStart - clip.trimEnd);
  const widthPx = Math.max(18, len * pps);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !asset) return;
    drawWaveform(canvas, widthPx - 2, asset, clip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widthPx, asset, asset?.peaks, clip.trimStart, clip.trimEnd, clip.fadeIn, clip.fadeOut, clip.volume, clip.color, clip.muted]);

  const begin = (e: ReactPointerEvent<HTMLDivElement>, mode: 'move' | 'trimL' | 'trimR') => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    selectClip(clip.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = {
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origStart: clip.start,
      origLane: clip.lane,
      origTrimStart: clip.trimStart,
      origTrimEnd: clip.trimEnd,
      total,
    };
  };

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const st = useStore.getState();
    if (d.mode === 'move') {
      const raw = d.origStart + dx / pps;
      const snapped = snapTime(raw, project, beatSnap, pps);
      const origLen = Math.max(0.05, d.total - d.origTrimStart - d.origTrimEnd);
      const maxStart = Math.max(0, duration - Math.min(origLen, duration));
      const start = clamp(Math.round(clamp(snapped, 0, maxStart) * fps) / fps, 0, maxStart);
      const laneDelta = Math.round(dy / LANE_H);
      const lane = clamp(d.origLane + laneDelta, 0, laneCount - 1);
      st.updateAudioClip(clip.id, { start, lane }, { coalesce: `clip-move:${clip.id}`, label: 'Move audio clip' });
    } else if (d.mode === 'trimL') {
      const maxTS = d.total - d.origTrimEnd - 0.05;
      const rawTS = clamp(d.origTrimStart + dx / pps, 0, maxTS);
      const deltaTS = rawTS - d.origTrimStart;
      const newStart = Math.max(0, d.origStart + deltaTS);
      const actual = newStart - d.origStart;
      st.updateAudioClip(
        clip.id,
        { trimStart: d.origTrimStart + actual, start: newStart },
        { coalesce: `clip-trim:${clip.id}`, label: 'Trim audio clip' },
      );
    } else {
      const maxTE = d.total - d.origTrimStart - 0.05;
      const newTE = clamp(d.origTrimEnd - dx / pps, 0, maxTE);
      st.updateAudioClip(
        clip.id,
        { trimEnd: newTE },
        { coalesce: `clip-trim:${clip.id}`, label: 'Trim audio clip' },
      );
    }
  };

  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const style: CSSProperties = {
    left: clip.start * pps,
    width: widthPx,
    ['--clip-color' as string]: clip.color,
  };

  return (
    <div
      className={`tl-clip ${selected ? 'is-selected' : ''} ${clip.muted ? 'is-muted' : ''}`}
      style={style}
      onPointerDown={(e) => begin(e, 'move')}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      title={`${clip.name} · ${len.toFixed(2)}s`}
    >
      <div className="tl-clip__top">
        <span className="tl-clip__name">{clip.name}</span>
        <span className="tl-clip__dur">{len.toFixed(1)}s</span>
        <button
          type="button"
          className={`tiny-btn ${clip.muted ? 'is-on' : ''}`}
          title={clip.muted ? 'Unmute clip' : 'Mute clip'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            updateAudioClip(clip.id, { muted: !clip.muted });
          }}
        >
          <Icon name={clip.muted ? 'volumeMute' : 'volume'} size={12} />
        </button>
        <button
          type="button"
          className={`tiny-btn tiny-btn--solo ${clip.solo ? 'is-on' : ''}`}
          title={clip.solo ? 'Unsolo clip' : 'Solo clip'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            updateAudioClip(clip.id, { solo: !clip.solo });
          }}
        >
          S
        </button>
      </div>
      <div className="tl-clip__wave">
        <canvas ref={canvasRef} />
      </div>
      <div
        className="tl-clip__handle tl-clip__handle--l"
        title="Trim start"
        onPointerDown={(e) => begin(e, 'trimL')}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div
        className="tl-clip__handle tl-clip__handle--r"
        title="Trim end"
        onPointerDown={(e) => begin(e, 'trimR')}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Keyframe marker                                                     */
/* ------------------------------------------------------------------ */

interface KeyMarkerProps {
  trackId: string;
  trackKind: 'part' | 'face' | 'body' | 'ik' | 'camera';
  keyframe: { id: string; time: number; value: unknown };
  color: string;
  label?: string;
  pps: number;
  project: Project;
}

function KeyMarker({ trackId, trackKind, keyframe, color, label, pps, project }: KeyMarkerProps) {
  const selected = useStore((s) => s.selectedKeys.some((k) => k.trackId === trackId && k.keyId === keyframe.id));
  const selectKey = useStore((s) => s.selectKey);
  const dragging = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    anchorTime: number;
    anchors: { trackId: string; keyId: string; time: number }[];
  } | null>(null);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    selectKey(trackId, keyframe.id, additive);
    const st = useStore.getState();
    const selectedNow = st.selectedKeys.some((k) => k.trackId === trackId && k.keyId === keyframe.id);
    if (!selectedNow) return;
    const anchors: { trackId: string; keyId: string; time: number }[] = [];
    for (const ref of st.selectedKeys) {
      const tr = st.project.tracks.find((t) => t.id === ref.trackId);
      const k = tr?.keys.find((x) => x.id === ref.keyId);
      if (tr && k) anchors.push({ trackId: tr.id, keyId: k.id, time: k.time });
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, anchorTime: keyframe.time, anchors };
    dragging.current = false;
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - d.startX;
    if (!dragging.current) {
      if (Math.abs(dx) < 3) return;
      dragging.current = true;
      setIsDragging(true);
    }
    const st = useStore.getState();
    const fps = Math.max(1, st.project.settings.fps || 24);
    const duration = st.project.settings.duration;
    const rawAnchor = d.anchorTime + dx / pps;
    const snapped = snapTime(rawAnchor, project, project.beatSnap, pps);
    const delta = snapped - d.anchorTime;
    const coalesce = `keydrag:${trackId}:${keyframe.id}`;
    for (const a of d.anchors) {
      const nt = clamp(Math.round((a.time + delta) * fps) / fps, 0, duration);
      const rounded = Math.round(nt * 10000) / 10000;
      st.updateKeyframe(a.trackId, a.keyId, { time: rounded }, { coalesce });
    }
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    dragging.current = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const title = `${formatClock(keyframe.time)} · ${describeKeyValue(trackKind, keyframe.value)}`;
  if (label !== undefined) {
    return (
      <div
        className={`tl-key tl-key--discrete ${selected ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
        style={{ left: keyframe.time * pps, ['--key-color' as string]: color }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        title={title}
      >
        <span className="tl-key__diamond tl-key__diamond--sm" />
        <span className="tl-key__label">{label}</span>
      </div>
    );
  }
  return (
    <div
      className={`tl-key tl-key--diamond ${selected ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
      style={{ left: keyframe.time * pps - 10, ['--key-color' as string]: color }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      title={title}
    >
      <span className="tl-key__diamond" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

export function Timeline() {
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const loop = useStore((s) => s.loop);
  const timelineCollapsed = useStore((s) => s.timelineCollapsed);
  const selectedKeys = useStore((s) => s.selectedKeys);
  const selectedClipId = useStore((s) => s.selectedClipId);
  const selectedMarkerId = useStore((s) => s.selectedMarkerId);
  const selectedPartId = useStore((s) => s.selectedPartId);
  const clipboardKeys = useStore((s) => s.clipboardKeys);
  const mobileSheet = useStore((s) => s.mobileSheet);

  const setTimelineCollapsed = useStore((s) => s.setTimelineCollapsed);
  const setTime = useStore((s) => s.setTime);
  const togglePlay = useStore((s) => s.togglePlay);
  const stop = useStore((s) => s.stop);
  const toggleLoop = useStore((s) => s.toggleLoop);
  const toggleBeatSnap = useStore((s) => s.toggleBeatSnap);
  const updateSettings = useStore((s) => s.updateSettings);
  const addMarkerAtPlayhead = useStore((s) => s.addMarkerAtPlayhead);
  const updateMarker = useStore((s) => s.updateMarker);
  const removeMarker = useStore((s) => s.removeMarker);
  const selectMarker = useStore((s) => s.selectMarker);
  const copySelectedKeys = useStore((s) => s.copySelectedKeys);
  const pasteKeysAtPlayhead = useStore((s) => s.pasteKeysAtPlayhead);
  const deleteKeys = useStore((s) => s.deleteKeys);
  const setActiveCharacter = useStore((s) => s.setActiveCharacter);
  const selectPart = useStore((s) => s.selectPart);
  const selectClip = useStore((s) => s.selectClip);
  const switchBody = useStore((s) => s.switchBody);
  const addKeyForPart = useStore((s) => s.addKeyForPart);
  const setFaceKey = useStore((s) => s.setFaceKey);
  const setCamera = useStore((s) => s.setCamera);
  const setTab = useStore((s) => s.setTab);
  const setTimelineHeight = useStore((s) => s.setTimelineHeight);
  const showToast = useStore((s) => s.showToast);

  const [pps, setPps] = useState(104);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const markerPopRef = useRef<HTMLDivElement | null>(null);
  const scrubRef = useRef<{ pointerId: number; el: HTMLElement; target: 'time' | 'head' } | null>(null);
  const draggingHeadRef = useRef<{ pointerId: number; startY: number; startH: number } | null>(null);

  const duration = project.settings.duration;
  const fps = project.settings.fps;
  const contentW = Math.max(240, Math.round(duration * pps) + 48);
  const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
  const headW = isMobile ? 118 : HEAD_W;

  /* ---------------- rows ---------------- */
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const cam = project.tracks.find((t): t is CameraTrack => t.kind === 'camera');
    out.push({ key: 'camera', kind: 'camera', track: cam });
    for (const character of project.characters) {
      out.push({ key: `g:${character.id}`, kind: 'group', characterId: character.id });
      const bodyTrack = project.tracks.find((t): t is BodyTrack => t.kind === 'body' && t.characterId === character.id);
      if (character.bodies.length > 1 || bodyTrack) {
        out.push({ key: `body:${character.id}`, kind: 'body', characterId: character.id, track: bodyTrack });
      }
      for (const slot of FACE_SLOTS) {
        const tr = project.tracks.find(
          (t): t is FaceTrack => t.kind === 'face' && t.characterId === character.id && t.slot === slot,
        );
        const hasArt = character.bodies.some((b) => (b.face.variants[slot] ?? []).some((v) => v.imageId));
        if (tr || hasArt) out.push({ key: `face:${character.id}:${slot}`, kind: 'face', characterId: character.id, slot, track: tr });
      }
      const ikTracks = project.tracks.filter(
        (t): t is IKTrack => t.kind === 'ik' && t.characterId === character.id,
      );
      for (const t of ikTracks) {
        const chainName =
          character.bodies.flatMap((b) => b.ikChains).find((c) => c.id === t.chainId)?.name ?? 'IK chain';
        out.push({ key: `ik:${t.id}`, kind: 'ik', characterId: character.id, chainId: t.chainId, chainName, track: t });
      }
      const order = new Map<string, number>();
      for (const rig of character.bodies) {
        rig.parts.forEach((p, i) => {
          if (!order.has(p.id)) order.set(p.id, i);
        });
      }
      const partTracks = project.tracks
        .filter((t): t is PartTrack => t.kind === 'part' && t.characterId === character.id)
        .sort((a, b) => (order.get(a.partId) ?? 999) - (order.get(b.partId) ?? 999));
      for (const t of partTracks) {
        const info = partInfoFor(character, t.partId);
        out.push({
          key: `part:${t.id}`,
          kind: 'part',
          characterId: character.id,
          partId: t.partId,
          partName: info.name,
          role: info.role,
          track: t,
        });
      }
    }
    out.push({ key: 'audio-group', kind: 'audioGroup' });
    if (project.audioClips.length === 0) {
      out.push({ key: 'audio-empty', kind: 'audioEmpty' });
    } else {
      const laneCount = Math.max(...project.audioClips.map((c) => c.lane)) + 1;
      for (let lane = 0; lane < laneCount; lane++) {
        out.push({
          key: `lane:${lane}`,
          kind: 'audioLane',
          lane,
          clips: project.audioClips.filter((c) => c.lane === lane),
        });
      }
    }
    return out;
  }, [project]);

  const laneCount = useMemo(
    () => (project.audioClips.length ? Math.max(...project.audioClips.map((c) => c.lane)) + 1 : 1),
    [project.audioClips],
  );
  const selectedMarker = project.markers.find((m) => m.id === selectedMarkerId) ?? null;

  /* ---------------- ticks & beats ---------------- */
  const step = tickStep(pps);
  const ticks = useMemo(() => {
    const out: { t: number; major: boolean; label: string }[] = [];
    const minor = step / 5;
    if (minor <= 0) return out;
    const count = Math.floor(duration / minor + 1e-6);
    for (let i = 0; i <= count && i < 2400; i++) {
      const t = i * minor;
      const major = i % 5 === 0;
      out.push({ t, major, label: major ? formatTick(t, step) : '' });
    }
    return out;
  }, [step, duration]);

  const beats = useMemo(() => {
    const g = project.beatGrid;
    if (!g) return [] as { t: number; downbeat: boolean }[];
    const out: { t: number; downbeat: boolean }[] = [];
    const bpm = g.bpm || 120;
    const spb = 60 / bpm;
    for (let i = 0; i < g.beats.length; i++) {
      const t = g.beats[i];
      if (t < -0.001 || t > duration + 0.001) continue;
      const rel = g.offset > 0 || g.beats.length > 0 ? Math.round((t - g.offset) / spb) : i;
      out.push({ t, downbeat: ((rel % 4) + 4) % 4 === 0 });
    }
    return out;
  }, [project.beatGrid, duration]);

  /* ---------------- scrubbing / playback follow ---------------- */
  const scrubTo = useCallback(
    (clientX: number, el: HTMLElement) => {
      const st = useStore.getState();
      const rect = el.getBoundingClientRect();
      const raw = (clientX - rect.left) / pps;
      st.setTime(snapTime(raw, st.project, st.project.beatSnap, pps));
    },
    [pps],
  );

  const onScrubDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('.tl-key, .tl-clip, .tl-marker, .tl-head-btn, button, input, select')) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    scrubRef.current = { pointerId: e.pointerId, el: e.currentTarget, target: 'time' };
    scrubTo(e.clientX, e.currentTarget);
  };
  const onScrubMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = scrubRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    scrubTo(e.clientX, s.el);
  };
  const onScrubUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = scrubRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    scrubRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  // Keep the playhead in view while playing.
  useEffect(() => {
    if (!playing || timelineCollapsed) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const x = time * pps;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth - headW;
    if (x > viewRight - 36 || x < viewLeft) {
      scroller.scrollLeft = Math.max(0, x - 72);
    }
  }, [time, playing, pps, timelineCollapsed, headW]);

  /* ---------------- transport helpers ---------------- */
  const stepFrame = (dir: 1 | -1) => {
    const cur = useStore.getState().time;
    const next = clamp((Math.round(cur * fps) + dir) / fps, 0, duration);
    setTime(Math.round(next * 10000) / 10000);
  };
  const fitZoom = () => {
    const scroller = scrollRef.current;
    const w = (scroller?.clientWidth ?? window.innerWidth) - headW - 30;
    setPps(clamp(w / Math.max(0.5, duration), MIN_PPS, MAX_PPS));
  };

  const handleAddCameraKey = () => {
    const scene = evaluateScene(project, time);
    setCamera({ ...scene.camera }, { label: 'Add camera key' });
  };

  const handleBodyKey = (char: Character) => {
    if (project.activeCharacterId !== char.id) setActiveCharacter(char.id);
    switchBody(char.activeBodyId, true);
  };

  const handleFaceKey = (char: Character, slot: FaceSlot) => {
    if (project.activeCharacterId !== char.id) setActiveCharacter(char.id);
    const rig = char.bodies.find((b) => b.id === char.activeBodyId) ?? char.bodies[0];
    const variants = rig?.face.variants[slot] ?? [];
    const active = variants.find((v) => v.id === char.faceState[slot]);
    const variant = active?.imageId ? active.id : variants.find((v) => v.imageId)?.id ?? active?.id ?? '';
    if (!variant) {
      showToast('Add a face shape first in the Character settings.', 'info');
      return;
    }
    setFaceKey(slot, variant);
  };

  const selectedKeyCount = selectedKeys.length;

  /* ---------------- timeline height resize ---------------- */
  const onHeadDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    draggingHeadRef.current = { pointerId: e.pointerId, startY: e.clientY, startH: useStore.getState().timelineHeight };
  };
  const onHeadMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = draggingHeadRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const next = clamp(d.startH - (e.clientY - d.startY), 170, Math.max(260, window.innerHeight * 0.7));
    setTimelineHeight(next);
  };
  const onHeadUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingHeadRef.current?.pointerId !== e.pointerId) return;
    draggingHeadRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const gridStyle = {
    ['--head-w' as string]: `${headW}px`,
    ['--tl-w' as string]: `${contentW}px`,
    ['--row-h' as string]: `${ROW_H}px`,
    ['--group-h' as string]: `${GROUP_H}px`,
    ['--lane-h' as string]: `${LANE_H}px`,
    ['--ruler-h' as string]: `${RULER_H}px`,
  } as CSSProperties;

  if (timelineCollapsed) {
    return (
      <section className="timeline timeline--collapsed" aria-label="Timeline">
        <div className="tl-toolbar">
          <button type="button" className="icon-btn icon-btn--sm tl-collapse-btn" onClick={() => setTimelineCollapsed(false)} title="Show timeline">
            <Icon name="chevronUp" size={17} />
          </button>
          <button type="button" className="transport-play transport-play--sm" onClick={togglePlay} title="Play/Pause">
            <Icon name={playing ? 'pause' : 'play'} size={15} />
          </button>
          <span className="timecode">{formatClock(time)}</span>
          <span className="tl-collapsed-label">Timeline hidden</span>
          <span className="tl-spacer" />
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setTimelineCollapsed(false)}>
            <Icon name="chevronUp" size={14} /> Show timeline
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="timeline" aria-label="Timeline">
      {!isMobile && (
        <div
          className="tl-resize"
          title="Drag to resize timeline"
          onPointerDown={onHeadDown}
          onPointerMove={onHeadMove}
          onPointerUp={onHeadUp}
          onPointerCancel={onHeadUp}
        />
      )}

      {/* Toolbar */}
      <div className="tl-toolbar">
        <div className="tl-transport">
          <button type="button" className="icon-btn icon-btn--sm tl-collapse-btn" onClick={() => setTimelineCollapsed(true)} title="Collapse timeline">
            <Icon name="chevronDown" size={17} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setTime(0)} title="Go to start">
            <Icon name="skipStart" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm tl-stepbtn" onClick={() => stepFrame(-1)} title="Previous frame">
            <Icon name="stepBack" size={16} />
          </button>
          <button type="button" className="transport-play" onClick={togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
            <Icon name={playing ? 'pause' : 'play'} size={17} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm tl-stepbtn" onClick={() => stepFrame(1)} title="Next frame">
            <Icon name="stepForward" size={16} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setTime(duration)} title="Go to end">
            <Icon name="skipEnd" size={16} />
          </button>
          <button type="button" className={`icon-btn icon-btn--sm ${loop ? 'is-active' : ''}`} onClick={toggleLoop} title="Loop playback" aria-pressed={loop}>
            <Icon name="loop" size={16} />
          </button>
        </div>

        <div className="tl-time">
          <span className="timecode">{formatClock(time)}</span>
          <span className="timecode timecode--sub">/ {formatClock(duration)}</span>
        </div>

        <div className="tl-spacer" />

        {selectedKeyCount > 0 && (
          <div className="tl-keytools glass-soft">
            <span className="tl-keytools__count">{selectedKeyCount} key{selectedKeyCount > 1 ? 's' : ''}</span>
            <button type="button" className="icon-btn icon-btn--sm" onClick={copySelectedKeys} title="Copy keyframes (Ctrl/Cmd+C)">
              <Icon name="copy" size={15} />
            </button>
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => deleteKeys(selectedKeys)} title="Delete keyframes (Delete)">
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
        {clipboardKeys && clipboardKeys.length > 0 && (
          <button type="button" className="icon-btn icon-btn--sm tl-paste" onClick={pasteKeysAtPlayhead} title="Paste keyframes at playhead (Ctrl/Cmd+V)">
            <Icon name="paste" size={15} />
          </button>
        )}

        <div className="tl-settings">
          <label className="tl-field" title="Frames per second">
            <span>FPS</span>
            <input
              type="number"
              min={1}
              max={60}
              value={fps}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) updateSettings({ fps: clamp(Math.round(v), 1, 60) }, { coalesce: 'fps' });
              }}
            />
          </label>
          <label className="tl-field tl-field--dur" title="Animation length in seconds">
            <span>Length</span>
            <input
              type="number"
              min={0.5}
              max={600}
              step={0.5}
              value={Math.round(duration * 100) / 100}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) updateSettings({ duration: clamp(v, 0.5, 600) }, { coalesce: 'duration' });
              }}
            />
            <span className="tl-field__unit">s</span>
          </label>
        </div>

        <div className="tl-snap-group">
          <button
            type="button"
            className={`btn btn--chip ${project.beatSnap ? 'is-active' : ''}`}
            onClick={toggleBeatSnap}
            title="Snap keyframes, clips and playhead to beats and markers (magnetic)"
            aria-pressed={project.beatSnap}
          >
            <Icon name="magnet" size={14} />
            <span>Snap</span>
          </button>
          {project.beatGrid ? (
            <span className="tl-badge" title="Detected beat grid">
              <Icon name="waveform" size={13} /> {Math.round(project.beatGrid.bpm)} BPM
            </span>
          ) : (
            <span className="tl-badge tl-badge--muted">No beat grid</span>
          )}
          <button type="button" className="icon-btn icon-btn--sm" onClick={addMarkerAtPlayhead} title="Add marker at playhead">
            <Icon name="marker" size={15} />
            <span className="sr-only">Add marker</span>
            <span className="tl-add-marker-plus">+</span>
          </button>
        </div>

        <div className="tl-zoom">
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setPps((v) => clamp(v / 1.25, MIN_PPS, MAX_PPS))} title="Zoom out timeline">
            <Icon name="zoomOut" size={15} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" onClick={fitZoom} title="Fit timeline to length">
            <Icon name="fit" size={15} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => setPps((v) => clamp(v * 1.25, MIN_PPS, MAX_PPS))} title="Zoom in timeline">
            <Icon name="zoomIn" size={15} />
          </button>
        </div>
      </div>

      {selectedMarker && (
        <div className="marker-pop glass" ref={markerPopRef}>
          <span className="marker-pop__dot" style={{ background: selectedMarker.color }} />
          <input
            className="input input--sm"
            value={selectedMarker.label}
            onChange={(e) => updateMarker(selectedMarker.id, { label: e.target.value })}
            placeholder="Marker name"
            aria-label="Marker name"
          />
          <span className="marker-pop__time">{formatClock(selectedMarker.time)}</span>
          <button
            type="button"
            className="icon-btn icon-btn--sm icon-btn--danger"
            title="Delete marker"
            onClick={() => removeMarker(selectedMarker.id)}
          >
            <Icon name="trash" size={14} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" title="Close marker editor" onClick={() => selectMarker(null)}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      {/* Scrollable grid */}
      <div
        className={`tl-scroll ${isMobile && !mobileSheet ? 'is-mobile-compact' : ''}`}
        ref={scrollRef}
        onPointerDown={(e) => {
          // Tapping empty space around the grid closes the marker editor.
          if (e.target === e.currentTarget) selectMarker(null);
        }}
      >
        <div className="tl-grid" style={gridStyle}>
          {/* corner */}
          <div className="tl-corner">
            <Icon name="layers" size={13} />
            <span>Tracks</span>
            <span className="tl-corner__count">{rows.filter((r) => r.kind !== 'group' && r.kind !== 'audioGroup' && r.kind !== 'audioEmpty').length}</span>
          </div>

          {/* ruler */}
          <div
            className="tl-ruler"
            style={{ width: contentW }}
            onPointerDown={onScrubDown}
            onPointerMove={onScrubMove}
            onPointerUp={onScrubUp}
            onPointerCancel={onScrubUp}
          >
            {ticks.map((tk) => (
              <div key={tk.t} className={`tl-tick ${tk.major ? 'is-major' : ''}`} style={{ left: tk.t * pps }}>
                {tk.major && <span>{tk.label}</span>}
              </div>
            ))}
            {beats.map((b, i) => (
              <div
                key={i}
                className={`tl-beat ${b.downbeat ? 'is-downbeat' : ''}`}
                style={{ left: b.t * pps }}
                title={`Beat @ ${b.t.toFixed(2)}s`}
              />
            ))}
            {project.markers.map((m) => (
              <div
                key={m.id}
                className={`tl-marker ${selectedMarkerId === m.id ? 'is-selected' : ''}`}
                style={{ left: m.time * pps, ['--marker-color' as string]: m.color }}
                title={`${m.label} · ${formatClock(m.time)} — double-click to jump`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  selectMarker(m.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setTime(m.time);
                  selectMarker(m.id);
                }}
              >
                <span className="tl-marker__flag">{m.label}</span>
                <span className="tl-marker__pole" />
              </div>
            ))}
            <div className="tl-playhead-cap" style={{ left: time * pps - 6 }}>
              <span />
            </div>
          </div>

          {/* rows */}
          {rows.map((row) => {
            if (row.kind === 'group') {
              const ch = project.characters.find((c) => c.id === row.characterId);
              if (!ch) return null;
              const isActive = project.activeCharacterId === ch.id;
              return (
                <div className="tl-grouprow" key={row.key}>
                  <div
                    className={`tl-head tl-head--group ${isActive ? 'is-active' : ''}`}
                    onClick={() => setActiveCharacter(ch.id)}
                    title={`${ch.name} — click to make active`}
                  >
                    <span className="tl-chardot">{ch.name.slice(0, 1).toUpperCase()}</span>
                    <span className="tl-head__name">{ch.name}</span>
                    <span className="tl-head__tag">{ch.bodies.length} bod{ch.bodies.length === 1 ? 'y' : 'ies'}</span>
                  </div>
                  <div className="tl-row tl-row--group" style={{ width: contentW }} />
                </div>
              );
            }

            if (row.kind === 'audioGroup') {
              return (
                <div className="tl-grouprow tl-grouprow--audio" key={row.key}>
                  <div className="tl-head tl-head--group tl-head--audio">
                    <Icon name="headphones" size={13} />
                    <span className="tl-head__name">Audio</span>
                    <button
                      type="button"
                      className="tl-head-btn"
                      title="Open the Audio tab to import or record"
                      onClick={() => setTab('audio')}
                    >
                      <Icon name="plus" size={12} />
                      <span>Add</span>
                    </button>
                  </div>
                  <div className="tl-row tl-row--group" style={{ width: contentW }} />
                </div>
              );
            }

            if (row.kind === 'audioEmpty') {
              return (
                <div className="tl-audio-empty" key={row.key}>
                  <div className="tl-head tl-head--sub">
                    <span className="tl-head__muted">No audio</span>
                  </div>
                  <div className="tl-row tl-row--empty" style={{ width: contentW }}>
                    <button type="button" className="tl-inline-cta" onClick={() => setTab('audio')}>
                      <Icon name="mic" size={14} /> Import a song or record your voice in the Audio tab
                    </button>
                  </div>
                </div>
              );
            }

            if (row.kind === 'audioLane') {
              return (
                <div className="tl-audiorow" key={row.key}>
                  <div className="tl-head tl-head--lane">
                    <span className="tl-lane-badge">{row.lane + 1}</span>
                    <span className="tl-head__muted">Audio lane</span>
                  </div>
                  <div
                    className="tl-row tl-row--lane"
                    data-lane={row.lane}
                    style={{ width: contentW }}
                  >
                    {row.clips.map((clip) => (
                      <ClipBlock
                        key={clip.id}
                        clip={clip}
                        asset={project.audioAssets[clip.assetId]}
                        pps={pps}
                        duration={duration}
                        laneCount={laneCount}
                        fps={fps}
                        beatSnap={project.beatSnap}
                        project={project}
                        selected={selectedClipId === clip.id}
                      />
                    ))}
                  </div>
                </div>
              );
            }

            // Track rows (camera, body, face, ik, part)
            const ch = row.kind === 'camera' ? undefined : project.characters.find((c) => c.id === row.characterId);
            return (
              <div
                className={`tl-trackrow ${row.kind === 'camera' ? 'tl-trackrow--camera' : ''}`}
                key={row.key}
              >
                <TrackHeader
                  row={row}
                  character={ch}
                  selectedPartId={selectedPartId}
                  onSelectPart={(charId, partId) => {
                    setActiveCharacter(charId);
                    selectPart(partId);
                  }}
                  onSelectChar={(charId) => setActiveCharacter(charId)}
                  onAddCameraKey={handleAddCameraKey}
                  onAddBodyKey={handleBodyKey}
                  onAddFaceKey={handleFaceKey}
                  onAddPartKey={(charId, partId) => addKeyForPart(charId, partId)}
                />
                <div
                  className="tl-row"
                  style={{ width: contentW }}
                  onPointerDown={onScrubDown}
                  onPointerMove={onScrubMove}
                  onPointerUp={onScrubUp}
                  onPointerCancel={onScrubUp}
                >
                  {row.kind === 'camera'
                    ? row.track?.keys.map((k) => (
                        <KeyMarker
                          key={k.id}
                          trackId={row.track!.id}
                          trackKind="camera"
                          keyframe={k as Keyframe<unknown>}
                          color={KIND_COLORS.camera}
                          pps={pps}
                          project={project}
                        />
                      ))
                    : null}
                  {row.kind === 'body' && ch
                    ? row.track?.keys.map((k) => {
                        const body = ch.bodies.find((b) => b.id === k.value);
                        return (
                          <KeyMarker
                            key={k.id}
                            trackId={row.track!.id}
                            trackKind="body"
                            keyframe={k as Keyframe<unknown>}
                            color={KIND_COLORS.body}
                            label={body?.name ?? 'Body'}
                            pps={pps}
                            project={project}
                          />
                        );
                      })
                    : null}
                  {row.kind === 'face' && ch && row.track
                    ? row.track.keys.map((k) => (
                        <KeyMarker
                          key={k.id}
                          trackId={row.track!.id}
                          trackKind="face"
                          keyframe={k as Keyframe<unknown>}
                          color={KIND_COLORS.face}
                          label={faceVariantName(ch, row.slot, k.value)}
                          pps={pps}
                          project={project}
                        />
                      ))
                    : null}
                  {row.kind === 'ik'
                    ? row.track.keys.map((k) => (
                        <KeyMarker
                          key={k.id}
                          trackId={row.track.id}
                          trackKind="ik"
                          keyframe={k as Keyframe<unknown>}
                          color={KIND_COLORS.ik}
                          pps={pps}
                          project={project}
                        />
                      ))
                    : null}
                  {row.kind === 'part'
                    ? row.track.keys.map((k) => (
                        <KeyMarker
                          key={k.id}
                          trackId={row.track.id}
                          trackKind="part"
                          keyframe={k as Keyframe<unknown>}
                          color={PART_COLORS[row.role] ?? KIND_COLORS.part}
                          pps={pps}
                          project={project}
                        />
                      ))
                    : null}
                </div>
              </div>
            );
          })}

          {/* playhead line (sits under sticky heads and ruler) */}
          <div className="tl-playhead-line" style={{ left: `calc(var(--head-w) + ${time * pps}px)`, height: RULER_H + rows.reduce((acc, r) => acc + (r.kind === 'group' || r.kind === 'audioGroup' ? GROUP_H : r.kind === 'audioLane' ? LANE_H : ROW_H), 0) }} />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Track header cell                                                   */
/* ------------------------------------------------------------------ */

function TrackHeader({
  row,
  character,
  selectedPartId,
  onSelectPart,
  onSelectChar,
  onAddCameraKey,
  onAddBodyKey,
  onAddFaceKey,
  onAddPartKey,
}: {
  row: Extract<Row, { kind: 'camera' | 'body' | 'face' | 'ik' | 'part' }>;
  character?: Character;
  selectedPartId: string | null;
  onSelectPart: (charId: string, partId: string) => void;
  onSelectChar: (charId: string) => void;
  onAddCameraKey: () => void;
  onAddBodyKey: (char: Character) => void;
  onAddFaceKey: (char: Character, slot: FaceSlot) => void;
  onAddPartKey: (charId: string, partId: string) => void;
}) {
  let icon: IconName = 'keyframe';
  let label = '';
  let color = KIND_COLORS.part;
  let add: (() => void) | null = null;
  let onClick: (() => void) | undefined;
  let active = false;
  let sub = '';

  if (row.kind === 'camera') {
    icon = 'camera';
    label = 'Camera';
    color = KIND_COLORS.camera;
    add = onAddCameraKey;
  } else if (row.kind === 'body' && character) {
    icon = 'layers';
    label = 'Body swap';
    color = KIND_COLORS.body;
    add = () => onAddBodyKey(character);
    onClick = () => onSelectChar(character.id);
  } else if (row.kind === 'face' && character) {
    icon = 'sparkles';
    label = FACE_LABELS[row.slot];
    color = KIND_COLORS.face;
    add = () => onAddFaceKey(character, row.slot);
    onClick = () => onSelectChar(character.id);
  } else if (row.kind === 'ik' && character) {
    icon = 'bone';
    label = row.chainName;
    color = KIND_COLORS.ik;
    sub = 'IK';
  } else if (row.kind === 'part' && character) {
    icon = 'bone';
    label = row.partName;
    color = PART_COLORS[row.role] ?? KIND_COLORS.part;
    active = selectedPartId === row.partId && useStore.getState().project.activeCharacterId === character.id;
    add = () => onAddPartKey(character.id, row.partId);
    onClick = () => onSelectPart(character.id, row.partId);
    sub = PART_ROLE_LABELS[row.role] && row.role !== 'extra' ? PART_ROLE_LABELS[row.role] : '';
    if (row.partId.startsWith('extra') || row.role === 'extra') sub = 'Extra';
  }

  const keyCount = 'track' in row && row.track ? row.track.keys.length : 0;

  return (
    <div
      className={`tl-head tl-head--track ${active ? 'is-active' : ''} ${onClick ? 'is-clickable' : ''}`}
      onClick={onClick}
      style={{ ['--track-color' as string]: color }}
      title={onClick ? `${label} — click to select` : label}
    >
      <span className="tl-head__icon" style={{ color }}>
        <Icon name={icon} size={13} />
      </span>
      <span className="tl-head__name">{label}</span>
      {sub && <span className="tl-head__tag">{sub}</span>}
      <span className="tl-spacer" />
      {keyCount === 0 && row.kind !== 'camera' && <span className="tl-head__zero" title="No keyframes yet">0</span>}
      {add && (
        <button
          type="button"
          className="tl-head-btn tl-head-btn--add"
          title={row.kind === 'part' ? 'Key this part at the playhead' : 'Add a keyframe at the playhead'}
          onClick={(e) => {
            e.stopPropagation();
            add?.();
          }}
        >
          <Icon name="keyframeAdd" size={14} />
        </button>
      )}
    </div>
  );
}
