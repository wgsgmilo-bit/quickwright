import '../lib/glCompat';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import { Application, Container, Graphics, ImageSource, Matrix, Sprite, Texture } from 'pixi.js';
import {
  evaluateScene,
  stageDeltaToParentDelta,
  type EvaluatedCharacter,
  type EvaluatedPart,
  type EvaluatedScene,
} from '../lib/evaluate';
import { getDecodedImage, loadImageAsset, subscribeImageCache } from '../lib/imageCache';
import { clamp, hexToNumber, matApply, matInvert } from '../lib/math';
import { useStore } from '../store';
import type { Mat2D, Project, Vec2 } from '../lib/types';

export interface StageViewHandle {
  fit: () => void;
  zoomBy: (factor: number) => void;
}

export interface StageViewProps {
  /** `art` renders pictures and backgrounds; `rig` renders only skeleton, joints and pivots. */
  mode: 'art' | 'rig';
  /** Rig tab uses the rest pose so rig edits are exact. */
  restMode?: boolean;
  /** Draw a skeleton overlay over the artwork (used in the Rig tab's art view). */
  showRigOverlay?: boolean;
  interactive?: boolean;
  handleRef?: Ref<StageViewHandle>;
  onViewChange?: (info: { zoomPercent: number }) => void;
  badge?: string;
}

interface PoolItem {
  container: Container;
  sprite: Sprite;
}

interface Graph {
  app: Application;
  root: Container;
  stageClip: Container;
  maskG: Graphics;
  backdrop: Graphics;
  placeholder: Graphics;
  itemsLayer: Container;
  overlay: Graphics;
  pool: Map<string, PoolItem>;
  textures: Map<string, Texture>;
  destroyed: boolean;
  maskKey: string;
  cleanupPointer?: () => void;
}

interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  cw: number;
  ch: number;
  baseFit: number;
  scale: number;
  ox: number;
  oy: number;
}

type DragKind = 'part' | 'pivot' | 'ik' | 'camera' | 'pan' | 'root' | 'face';

interface DragState {
  kind: DragKind;
  pointerId: number;
  pointerType: string;
  pending: boolean;
  moved: boolean;
  fromEmpty?: boolean;
  startClientX: number;
  startClientY: number;
  startStage: Vec2;
  // pan
  startPanX?: number;
  startPanY?: number;
  // root (whole character placement)
  originStart?: Vec2;
  // part
  characterId?: string;
  partId?: string;
  restStart?: Vec2;
  poseStart?: EvaluatedPart['pose'];
  evChar?: EvaluatedCharacter;
  evPart?: EvaluatedPart;
  editMode?: 'rest' | 'key';
  // ik
  chainId?: string;
  // camera
  startCam?: { x: number; y: number; zoom: number };
}

const COL = {
  lime: 0xc8ff4d,
  limeCss: '#c8ff4d',
  cyan: 0x57e6ff,
  pink: 0xff63c8,
  ink: 0x070a12,
  white: 0xffffff,
};

const ROLE_COLORS: Record<string, number> = {
  head: 0x7dd3fc,
  torso: 0xa78bfa,
  arm: 0x34d399,
  leg: 0xfbbf24,
  hand: 0xf472b6,
  foot: 0xfb923c,
  extra: 0x94a3b8,
  face: 0xff63c8,
};

const VIEW_PAD_DESKTOP = 26;
const VIEW_PAD_MOBILE = 14;

function pointInPoly(pt: Vec2, pts: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * vx + (p.y - a.y) * vy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

/** Draw bones, parent connectors and joints of one character. */
function drawSkeleton(
  g: Graphics,
  evCh: EvaluatedCharacter,
  viewScale: number,
  opts: { selectedPartId: string | null; active: boolean; alpha: number; overArt: boolean },
) {
  const px = 1 / viewScale;
  const alpha = opts.alpha;
  const vis = evCh.parts.filter((p) => p.visible);

  // Parent connectors first so bones sit on top.
  for (const p of vis) {
    if (!p.parentPivotStage) continue;
    g.moveTo(p.parentPivotStage.x, p.parentPivotStage.y)
      .lineTo(p.pivotStage.x, p.pivotStage.y)
      .stroke({ width: 1.2 * px, color: COL.cyan, alpha: 0.24 * alpha, cap: 'round' });
  }

  // Bones.
  for (const p of vis) {
    const sel = opts.active && p.partId === opts.selectedPartId;
    const main = sel ? COL.white : opts.active ? COL.lime : COL.cyan;
    const w = sel ? 3.2 : opts.active ? 2.6 : 1.9;
    g.moveTo(p.pivotStage.x, p.pivotStage.y)
      .lineTo(p.tipStage.x, p.tipStage.y)
      .stroke({
        width: (w + 2.6) * px,
        color: COL.ink,
        alpha: (opts.overArt ? 0.55 : 0.4) * alpha,
        cap: 'round',
      });
    g.moveTo(p.pivotStage.x, p.pivotStage.y)
      .lineTo(p.tipStage.x, p.tipStage.y)
      .stroke({
        width: w * px,
        color: main,
        alpha: (opts.active ? 0.96 : 0.7) * alpha,
        cap: 'round',
      });
  }

  // Joints.
  for (const p of vis) {
    const sel = opts.active && p.partId === opts.selectedPartId;
    const main = sel ? COL.lime : opts.active ? COL.lime : COL.cyan;
    const r = (sel ? 5.6 : opts.active ? 4.1 : 3.1) * px;
    if (sel) {
      g.circle(p.pivotStage.x, p.pivotStage.y, r + 5.4 * px).stroke({
        width: 1.4 * px,
        color: COL.lime,
        alpha: 0.38,
      });
    }
    g.circle(p.pivotStage.x, p.pivotStage.y, r)
      .fill({ color: sel ? COL.lime : 0x0a0f19, alpha: 0.96 })
      .stroke({
        width: (sel ? 1.8 : 1.6) * px,
        color: sel ? 0x0a0f19 : main,
        alpha: opts.active ? 1 : 0.75,
      });
    if (sel) {
      g.circle(p.pivotStage.x, p.pivotStage.y, 1.7 * px).fill({ color: COL.ink, alpha: 0.95 });
    }
  }
}

function drawIKHandle(g: Graphics, pt: Vec2, viewScale: number, selected: boolean, alpha = 1) {
  const px = 1 / viewScale;
  const r = (selected ? 10.5 : 8.2) * px;
  g.circle(pt.x, pt.y, r + 5.5 * px).fill({ color: COL.pink, alpha: (selected ? 0.16 : 0.07) * alpha });
  g.circle(pt.x, pt.y, r)
    .fill({ color: 0x140a1a, alpha: 0.92 })
    .stroke({ width: (selected ? 2.2 : 1.6) * px, color: COL.pink, alpha: (selected ? 1 : 0.82) * alpha });
  const t = 4.2 * px;
  g.moveTo(pt.x - t, pt.y)
    .lineTo(pt.x + t, pt.y)
    .moveTo(pt.x, pt.y - t)
    .lineTo(pt.x, pt.y + t)
    .stroke({ width: 1.8 * px, color: COL.pink, alpha: 0.95 * alpha, cap: 'round' });
  g.circle(pt.x, pt.y, 2.1 * px).fill({ color: COL.pink, alpha });
}

function drawFaceHandle(g: Graphics, pt: Vec2, viewScale: number) {
  const px = 1 / viewScale;
  const r = 9.5 * px;
  g.circle(pt.x, pt.y, r + 5.5 * px).fill({ color: COL.pink, alpha: 0.12 });
  g.circle(pt.x, pt.y, r).fill({ color: 0x140a1a, alpha: 0.9 }).stroke({ width: 2 * px, color: COL.pink, alpha: 1 });
  // Tiny face glyph so the handle is easy to recognise.
  g.circle(pt.x - 3 * px, pt.y - 2 * px, 1.3 * px).fill({ color: COL.pink, alpha: 1 });
  g.circle(pt.x + 3 * px, pt.y - 2 * px, 1.3 * px).fill({ color: COL.pink, alpha: 1 });
  g.moveTo(pt.x - 3.4 * px, pt.y + 1.6 * px)
    .quadraticCurveTo(pt.x, pt.y + 5 * px, pt.x + 3.4 * px, pt.y + 1.6 * px)
    .stroke({ width: 1.5 * px, color: COL.pink, alpha: 1, cap: 'round' });
}

function drawMoveHandle(g: Graphics, pt: Vec2, viewScale: number) {
  const px = 1 / viewScale;
  const r = 17 * px;
  const a = 5.5 * px;
  const b = 11 * px;
  g.circle(pt.x, pt.y, r + 6 * px).fill({ color: COL.lime, alpha: 0.12 });
  g.circle(pt.x, pt.y, r).fill({ color: 0x0a1016, alpha: 0.9 }).stroke({ width: 2.2 * px, color: COL.lime, alpha: 1 });
  g.moveTo(pt.x - b, pt.y).lineTo(pt.x + b, pt.y).moveTo(pt.x, pt.y - b).lineTo(pt.x, pt.y + b);
  g.moveTo(pt.x - b + a * 0.7, pt.y - a * 0.7).lineTo(pt.x - b, pt.y).lineTo(pt.x - b + a * 0.7, pt.y + a * 0.7);
  g.moveTo(pt.x + b - a * 0.7, pt.y - a * 0.7).lineTo(pt.x + b, pt.y).lineTo(pt.x + b - a * 0.7, pt.y + a * 0.7);
  g.moveTo(pt.x - a * 0.7, pt.y - b + a * 0.7).lineTo(pt.x, pt.y - b).lineTo(pt.x + a * 0.7, pt.y - b + a * 0.7);
  g.moveTo(pt.x - a * 0.7, pt.y + b - a * 0.7).lineTo(pt.x, pt.y + b).lineTo(pt.x + a * 0.7, pt.y + b - a * 0.7);
  g.stroke({ width: 1.9 * px, color: COL.lime, alpha: 1, cap: 'round', join: 'round' });
}

function drawSelectedPart(g: Graphics, p: EvaluatedPart, viewScale: number, bigPivot: boolean) {
  const px = 1 / viewScale;
  // Outline of the transformed image box.
  g.poly(p.bboxStage.map((c) => ({ x: c.x, y: c.y })))
    .fill({ color: COL.lime, alpha: 0.055 })
    .stroke({ width: 1.7 * px, color: COL.lime, alpha: 0.95, join: 'round' });
  for (const c of p.bboxStage) {
    g.rect(c.x - 2.7 * px, c.y - 2.7 * px, 5.4 * px, 5.4 * px)
      .fill({ color: 0x0a1016, alpha: 0.95 })
      .stroke({ width: 1.3 * px, color: COL.lime, alpha: 0.95 });
  }

  // Direction line from pivot toward the bone tip.
  const dx = p.tipStage.x - p.pivotStage.x;
  const dy = p.tipStage.y - p.pivotStage.y;
  const len = Math.hypot(dx, dy);
  if (len > 1e-3) {
    const reach = (bigPivot ? 36 : 28) * px;
    g.moveTo(p.pivotStage.x, p.pivotStage.y)
      .lineTo(p.pivotStage.x + (dx / len) * reach, p.pivotStage.y + (dy / len) * reach)
      .stroke({ width: 1.7 * px, color: COL.lime, alpha: 0.85, cap: 'round' });
  }

  // Pivot handle.
  const r = (bigPivot ? 8.4 : 5.0) * px;
  if (bigPivot) {
    g.circle(p.pivotStage.x, p.pivotStage.y, r + 5.6 * px).stroke({
      width: 1.3 * px,
      color: COL.cyan,
      alpha: 0.32,
    });
    const t1 = r + 9.5 * px;
    const t2 = r + 3.2 * px;
    g.moveTo(p.pivotStage.x - t1, p.pivotStage.y)
      .lineTo(p.pivotStage.x - t2, p.pivotStage.y)
      .moveTo(p.pivotStage.x + t2, p.pivotStage.y)
      .lineTo(p.pivotStage.x + t1, p.pivotStage.y)
      .moveTo(p.pivotStage.x, p.pivotStage.y - t1)
      .lineTo(p.pivotStage.x, p.pivotStage.y - t2)
      .moveTo(p.pivotStage.x, p.pivotStage.y + t2)
      .lineTo(p.pivotStage.x, p.pivotStage.y + t1)
      .stroke({ width: 1.6 * px, color: COL.cyan, alpha: 0.9, cap: 'round' });
  }
  g.circle(p.pivotStage.x, p.pivotStage.y, r)
    .fill({ color: 0x081019, alpha: 0.94 })
    .stroke({ width: (bigPivot ? 2 : 1.6) * px, color: COL.cyan, alpha: 1 });
  g.circle(p.pivotStage.x, p.pivotStage.y, 1.8 * px).fill({ color: COL.cyan, alpha: 1 });
}

function drawOverlay(
  g: Graphics,
  scene: EvaluatedScene,
  st: ReturnType<typeof useStore.getState>,
  latest: { scene: EvaluatedScene; scale: number },
  props: StageViewProps,
) {
  const px = 1 / latest.scale;
  const { project, selectedPartId, selectedChainId, stageTool, tab } = st;
  const rigOnly = props.mode === 'rig';
  const W = scene.width;
  const H = scene.height;
  const activeChar = project.characters.find((c) => c.id === project.activeCharacterId) ?? project.characters[0];
  const activeRig = activeChar ? activeChar.bodies.find((b) => b.id === activeChar.activeBodyId) ?? activeChar.bodies[0] : undefined;
  const evActive = activeChar ? scene.characters.find((c) => c.id === activeChar.id) : undefined;

  // Thin frame around the artboard in art mode.
  if (!rigOnly) {
    g.rect(0, 0, W, H).stroke({ width: 1 * px, color: 0xffffff, alpha: 0.1 });
  }

  // Move rig tool handle: sits at the active character's origin.
  if (evActive && (tab === 'animate' || tab === 'rig') && stageTool === 'move') {
    drawMoveHandle(g, matApply(evActive.rootMatrix, 0, 0), latest.scale);
  }

  // Face anchor handle in the Rig tab (drag it to move brows, eyes and mouth together).
  if (tab === 'rig' && activeChar && activeRig && evActive && evActive.rigId === activeRig.id && activeRig.face.parentPartId) {
    const hostPart = evActive.parts.find((x) => x.partId === activeRig.face.parentPartId);
    if (hostPart && hostPart.visible) {
      const anchor = matApply(hostPart.containerStage, activeRig.face.offset.x, activeRig.face.offset.y);
      drawFaceHandle(g, anchor, latest.scale);
    }
  }

  if (rigOnly) {
    // All characters' skeletons; the active character is highlighted.
    for (const ch of scene.characters) {
      const isActive = ch.id === activeChar?.id;
      drawSkeleton(g, ch, latest.scale, {
        selectedPartId,
        active: isActive,
        alpha: isActive ? 1 : 0.52,
        overArt: false,
      });
    }
    // Selected part box + draggable pivot.
    if (evActive && activeChar && activeRig && evActive.rigId === activeRig.id && selectedPartId) {
      const p = evActive.parts.find((x) => x.partId === selectedPartId);
      if (p && p.visible) drawSelectedPart(g, p, latest.scale, true);
    }
    // IK targets.
    for (const ch of scene.characters) {
      const isActive = ch.id === activeChar?.id;
      const chRig = project.characters.find((c) => c.id === ch.id)?.bodies.find((b) => b.id === ch.rigId);
      if (!chRig || (!isActive && ch.rigId !== project.characters.find((c) => c.id === ch.id)?.activeBodyId)) continue;
      for (const c of ch.chains) {
        const chain = chRig.ikChains.find((x) => x.id === c.chainId);
        const selected = isActive && chain?.id === selectedChainId;
        if (!chain || (!chain.enabled && !selected)) continue;
        drawIKHandle(g, c.targetStage, latest.scale, selected, isActive ? 1 : 0.45);
      }
    }
    return;
  }

  // ---- Art mode ----
  const activeRigMatches = Boolean(
    evActive && activeChar && activeRig && evActive.rigId === activeRig.id,
  );

  if (props.showRigOverlay) {
    if (evActive && activeChar && activeRig && evActive.rigId === activeRig.id) {
      drawSkeleton(g, evActive, latest.scale, {
        selectedPartId,
        active: true,
        alpha: 0.95,
        overArt: true,
      });
    }
  }

  if (activeRigMatches && selectedPartId && evActive) {
    const p = evActive.parts.find((x) => x.partId === selectedPartId);
    if (p && p.visible) {
      drawSelectedPart(g, p, latest.scale, tab === 'rig');
    }
  }

  // IK handles in Animate (art) and in the Rig tab's art view.
  if (activeRigMatches && evActive && activeRig && (tab === 'animate' || tab === 'rig')) {
    for (const c of evActive.chains) {
      const chain = activeRig.ikChains.find((x) => x.id === c.chainId);
      const selected = c.chainId === selectedChainId;
      if (!chain || (!chain.enabled && !selected)) continue;
      drawIKHandle(g, c.targetStage, latest.scale, selected, 1);
    }
  }

  // Camera tool guide (rule of thirds).
  if (tab === 'animate' && stageTool === 'camera') {
    g.rect(0, 0, W, H).stroke({ width: 1.4 * px, color: COL.cyan, alpha: 0.45 });
    const thirds: [Vec2, Vec2][] = [
      [{ x: W / 3, y: 0 }, { x: W / 3, y: H }],
      [{ x: (W * 2) / 3, y: 0 }, { x: (W * 2) / 3, y: H }],
      [{ x: 0, y: H / 3 }, { x: W, y: H / 3 }],
      [{ x: 0, y: (H * 2) / 3 }, { x: W, y: (H * 2) / 3 }],
    ];
    for (const [a, b] of thirds) {
      g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 1 * px, color: COL.cyan, alpha: 0.2 });
    }
  }

}

/**
 * Interactive PixiJS stage. One component renders either the artwork (with optional rig overlay)
 * or a pure rig-only skeleton. It handles direct manipulation, selection, pinch zoom, wheel zoom
 * and panning, and shares its view transform between both split-screen views through props.
 */
export function StageView(props: StageViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const viewRef = useRef<ViewState>({
    zoom: 1,
    panX: 0,
    panY: 0,
    cw: 800,
    ch: 500,
    baseFit: 1,
    scale: 1,
    ox: 0,
    oy: 0,
  });
  const propsRef = useRef(props);
  propsRef.current = props;
  const latestRef = useRef<{ scene: EvaluatedScene; scale: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const tab = useStore((s) => s.tab);
  const stageTool = useStore((s) => s.stageTool);
  const selectedPartId = useStore((s) => s.selectedPartId);
  const selectedChainId = useStore((s) => s.selectedChainId);

  const notifyView = useCallback(() => {
    propsRef.current.onViewChange?.({ zoomPercent: Math.round(viewRef.current.zoom * 100) });
  }, []);

  /* ------------------------------------------------------------------ */
  /* Sync: project state + view transform -> Pixi scene                  */
  /* ------------------------------------------------------------------ */

  const sync = useCallback(() => {
    const graph = graphRef.current;
    if (!graph || graph.destroyed) return;
    const st = useStore.getState();
    const p = propsRef.current;
    const rest = Boolean(p.restMode);
    const scene = evaluateScene(st.project, rest ? 0 : st.time, { rest });
    const W = Math.max(1, scene.width);
    const H = Math.max(1, scene.height);
    const v = viewRef.current;
    const cw = Math.max(2, v.cw);
    const ch = Math.max(2, v.ch);
    const pad = cw < 520 ? VIEW_PAD_MOBILE : VIEW_PAD_DESKTOP;
    const baseFit = Math.max(0.01, Math.min((cw - pad * 2) / W, (ch - pad * 2) / H));
    const scale = Math.max(0.01, baseFit * v.zoom);
    const ox = (cw - W * scale) / 2 + v.panX;
    const oy = (ch - H * scale) / 2 + v.panY;
    v.baseFit = baseFit;
    v.scale = scale;
    v.ox = ox;
    v.oy = oy;

    graph.root.position.set(ox, oy);
    graph.root.scale.set(scale);

    const rigOnly = p.mode === 'rig';
    const inv = 1 / scale;

    // Artboard mask.
    const maskKey = `${W}x${H}`;
    if (graph.maskKey !== maskKey) {
      graph.maskG.clear().rect(0, 0, W, H).fill({ color: 0xffffff });
      graph.maskKey = maskKey;
    }

    // Backdrop (artboard fill or rig grid).
    graph.backdrop.clear();
    if (rigOnly) {
      graph.backdrop.rect(0, 0, W, H).fill({ color: 0x080b13 });
      const step = 80;
      for (let x = step; x < W; x += step) {
        const major = Math.round(x / step) % 4 === 0;
        graph.backdrop
          .moveTo(x, 0)
          .lineTo(x, H)
          .stroke({ width: 1 * inv, color: COL.cyan, alpha: major ? 0.085 : 0.04 });
      }
      for (let y = step; y < H; y += step) {
        const major = Math.round(y / step) % 4 === 0;
        graph.backdrop
          .moveTo(0, y)
          .lineTo(W, y)
          .stroke({ width: 1 * inv, color: COL.cyan, alpha: major ? 0.085 : 0.04 });
      }
      graph.backdrop
        .moveTo(W / 2, 0)
        .lineTo(W / 2, H)
        .moveTo(0, H / 2)
        .lineTo(W, H / 2)
        .stroke({ width: 1.2 * inv, color: COL.cyan, alpha: 0.14 });
    } else {
      graph.backdrop.rect(0, 0, W, H).fill({ color: hexToNumber(scene.backgroundColor, 0x10131a) });
    }

    const textureCache = graph.textures;
    const getTex = (imageId: string): Texture | null => {
      const asset = st.project.images[imageId];
      if (!asset) return null;
      const key = `${imageId}:${asset.dataUrl.length}`;
      const cached = textureCache.get(key);
      if (cached) return cached;
      const img = getDecodedImage(imageId);
      if (!img) {
        loadImageAsset(asset).catch(() => undefined);
        return null;
      }
      const tex = new Texture({ source: new ImageSource({ resource: img }) });
      textureCache.set(key, tex);
      return tex;
    };

    const pool = graph.pool;
    const used = new Set<string>();
    const ordered: Container[] = [];
    const getItem = (key: string): PoolItem => {
      let item = pool.get(key);
      if (!item) {
        const container = new Container();
        const sprite = new Sprite(Texture.EMPTY);
        container.addChild(sprite);
        item = { container, sprite };
        pool.set(key, item);
      }
      used.add(key);
      return item;
    };
    const setMat = (c: Container, m: Mat2D) => {
      c.setFromMatrix(new Matrix(m[0], m[1], m[2], m[3], m[4], m[5]));
    };

    graph.placeholder.clear();

    if (!rigOnly) {
      // Background layers.
      for (const bg of scene.backgrounds) {
        const tex = getTex(bg.imageId);
        if (!tex) continue;
        const item = getItem(`bg:${bg.layerId}`);
        item.sprite.anchor.set(0, 0);
        item.sprite.texture = tex;
        item.sprite.width = bg.width;
        item.sprite.height = bg.height;
        item.sprite.tint = 0xffffff;
        item.container.alpha = clamp(bg.opacity, 0, 1);
        setMat(item.container, bg.matrix);
        item.container.visible = true;
        ordered.push(item.container);
      }

      // Placeholders for parts that have no image yet (or whose image is still decoding).
      for (const c of scene.characters) {
        for (const part of c.parts) {
          if (!part.visible) continue;
          if (part.imageId && st.project.images[part.imageId] && getDecodedImage(part.imageId)) continue;
          const color = ROLE_COLORS[part.role] ?? 0x94a3b8;
          graph.placeholder
            .poly(part.bboxStage.map((q) => ({ x: q.x, y: q.y })))
            .fill({ color, alpha: 0.14 })
            .stroke({ width: 1.5 * inv, color, alpha: 0.7, join: 'round' });
          const ctr = part.bboxStage.reduce((acc, q) => ({ x: acc.x + q.x / 4, y: acc.y + q.y / 4 }), { x: 0, y: 0 });
          const rr = 11 * inv;
          graph.placeholder
            .moveTo(ctr.x - rr, ctr.y)
            .lineTo(ctr.x + rr, ctr.y)
            .moveTo(ctr.x, ctr.y - rr)
            .lineTo(ctr.x, ctr.y + rr)
            .stroke({ width: 1.4 * inv, color, alpha: 0.55, cap: 'round' });
          graph.placeholder.circle(ctr.x, ctr.y, rr).stroke({ width: 1.4 * inv, color, alpha: 0.55 });
        }
      }

      // Characters: parts and faces sorted together per character by z.
      for (const c of scene.characters) {
        const zItems: { z: number; container: Container }[] = [];
        for (const part of c.parts) {
          if (!part.visible || !part.imageId) continue;
          const tex = getTex(part.imageId);
          if (!tex) continue;
          const item = getItem(`part:${c.id}:${part.partId}`);
          item.sprite.anchor.set(part.pivot.x, part.pivot.y);
          item.sprite.texture = tex;
          item.sprite.width = part.width;
          item.sprite.height = part.height;
          item.sprite.tint = hexToNumber(part.tint || '#ffffff', 0xffffff);
          item.container.alpha = clamp(part.opacity, 0, 1);
          setMat(item.container, part.containerStage);
          item.container.visible = true;
          zItems.push({ z: part.z, container: item.container });
        }
        for (const face of c.faces) {
          const tex = getTex(face.imageId);
          if (!tex) continue;
          const item = getItem(`face:${c.id}:${face.slot}`);
          // face.matrix maps the face picture's top-left corner (same as the exporter).
          item.sprite.anchor.set(0, 0);
          item.sprite.texture = tex;
          item.sprite.width = face.width;
          item.sprite.height = face.height;
          item.sprite.tint = 0xffffff;
          item.container.alpha = clamp(face.opacity, 0, 1);
          setMat(item.container, face.matrix);
          item.container.visible = true;
          zItems.push({ z: face.z, container: item.container });
        }
        zItems.sort((a, b) => a.z - b.z);
        for (const it of zItems) ordered.push(it.container);
      }
    }

    for (const [key, item] of pool) {
      if (!used.has(key)) item.container.visible = false;
    }
    graph.itemsLayer.removeChildren();
    for (const c of ordered) graph.itemsLayer.addChild(c);

    // Overlay.
    graph.overlay.clear();
    latestRef.current = { scene, scale };
    drawOverlay(graph.overlay, scene, st, latestRef.current, p);

    graph.app.render();
  }, []);

  const zoomAtLocal = useCallback(
    (lx: number, ly: number, newZoom: number) => {
      const v = viewRef.current;
      if (v.scale <= 0) return;
      const z = clamp(newZoom, 0.3, 6);
      if (Math.abs(z - v.zoom) < 1e-4) return;
      const { width: W, height: H } = useStore.getState().project.settings;
      const stageX = (lx - v.ox) / v.scale;
      const stageY = (ly - v.oy) / v.scale;
      const newScale = v.baseFit * z;
      const centeredX = (v.cw - W * newScale) / 2;
      const centeredY = (v.ch - H * newScale) / 2;
      v.panX = lx - stageX * newScale - centeredX;
      v.panY = ly - stageY * newScale - centeredY;
      v.zoom = z;
      sync();
      notifyView();
    },
    [sync, notifyView],
  );

  const fitView = useCallback(() => {
    const v = viewRef.current;
    v.zoom = 1;
    v.panX = 0;
    v.panY = 0;
    sync();
    notifyView();
  }, [sync, notifyView]);

  const zoomBy = useCallback(
    (factor: number) => {
      const v = viewRef.current;
      zoomAtLocal(v.cw / 2, v.ch / 2, v.zoom * factor);
    },
    [zoomAtLocal],
  );

  useImperativeHandle(props.handleRef, () => ({ fit: fitView, zoomBy }), [fitView, zoomBy]);

  /* ------------------------------------------------------------------ */
  /* Hit testing (stage coordinates)                                     */
  /* ------------------------------------------------------------------ */

  const pick = useCallback((stagePt: Vec2): { type: 'ik' | 'pivot' | 'part' | 'face'; chainId?: string; partId?: string; characterId?: string } | null => {
    const latest = latestRef.current;
    const p = propsRef.current;
    if (!latest || !p.interactive) return null;
    const st = useStore.getState();
    const { project, tab: currentTab } = st;
    if (currentTab !== 'animate' && currentTab !== 'rig') return null;
    const scale = latest.scale;
    const scene = latest.scene;
    const activeChar = project.characters.find((c) => c.id === project.activeCharacterId) ?? project.characters[0];
    const evActive = activeChar ? scene.characters.find((c) => c.id === activeChar.id) : undefined;
    const activeRig = activeChar ? activeChar.bodies.find((b) => b.id === activeChar.activeBodyId) ?? activeChar.bodies[0] : undefined;

    // 1. IK targets on the active character's current body.
    if (evActive && activeRig && evActive.rigId === activeRig.id) {
      for (let i = activeRig.ikChains.length - 1; i >= 0; i--) {
        const chain = activeRig.ikChains[i];
        if (!chain.enabled && chain.id !== st.selectedChainId) continue;
        const evChain = evActive.chains.find((c) => c.chainId === chain.id);
        if (!evChain) continue;
        if (Math.hypot(stagePt.x - evChain.targetStage.x, stagePt.y - evChain.targetStage.y) <= 17 / scale) {
          return { type: 'ik', chainId: chain.id };
        }
      }
    }

    // 2. Pivot handle of the selected part (Rig tab only).
    if (currentTab === 'rig' && evActive && activeRig && evActive.rigId === activeRig.id && st.selectedPartId) {
      const evPart = evActive.parts.find((x) => x.partId === st.selectedPartId);
      if (evPart && evPart.visible) {
        if (Math.hypot(stagePt.x - evPart.pivotStage.x, stagePt.y - evPart.pivotStage.y) <= 19 / scale) {
          return { type: 'pivot', partId: evPart.partId, characterId: evActive.id };
        }
      }
    }

    // 2b. Face anchor handle (Rig tab only).
    if (currentTab === 'rig' && evActive && activeRig && evActive.rigId === activeRig.id && activeRig.face.parentPartId) {
      const hostPart = evActive.parts.find((x) => x.partId === activeRig.face.parentPartId);
      if (hostPart && hostPart.visible) {
        const anchor = matApply(hostPart.containerStage, activeRig.face.offset.x, activeRig.face.offset.y);
        if (Math.hypot(stagePt.x - anchor.x, stagePt.y - anchor.y) <= 20 / scale) {
          return { type: 'face', characterId: evActive.id };
        }
      }
    }

    // 3. Parts, front-most first, so clicking another character selects it.
    for (let ci = scene.characters.length - 1; ci >= 0; ci--) {
      const evCh = scene.characters[ci];
      const ch = project.characters.find((c) => c.id === evCh.id);
      if (!ch) continue;
      const chRig = ch.bodies.find((b) => b.id === ch.activeBodyId) ?? ch.bodies[0];
      // Only parts of the character's current body are editable (body-swap keys pick the display).
      if (!chRig || evCh.rigId !== chRig.id) continue;
      for (let pi = evCh.parts.length - 1; pi >= 0; pi--) {
        const evPart = evCh.parts[pi];
        if (!evPart.visible) continue;
        const inBox = pointInPoly(stagePt, evPart.bboxStage);
        const onBone = p.mode === 'rig' && distToSegment(stagePt, evPart.pivotStage, evPart.tipStage) <= 14 / scale;
        if (inBox || onBone) {
          return { type: 'part', partId: evPart.partId, characterId: evCh.id };
        }
      }
    }
    return null;
  }, []);

  /* ------------------------------------------------------------------ */
  /* Init Pixi, resize observer, pointer gestures                        */
  /* ------------------------------------------------------------------ */

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let app: Application | null = null;

    const init = async () => {
      try {
        const cw = Math.max(2, host.clientWidth);
        const ch = Math.max(2, host.clientHeight);
        app = new Application();
        await app.init({
          preference: 'webgl',
          antialias: true,
          autoDensity: true,
          resolution: Math.min(2, window.devicePixelRatio || 1),
          width: cw,
          height: ch,
          backgroundAlpha: 0,
          autoStart: false,
          powerPreference: 'high-performance',
        });
        if (cancelled) {
          app.destroy(true);
          return;
        }
        const canvas = app.canvas;
        canvas.style.touchAction = 'none';
        canvas.style.display = 'block';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        host.appendChild(canvas);

        const root = new Container();
        app.stage.addChild(root);
        const stageClip = new Container();
        root.addChild(stageClip);
        const maskG = new Graphics();
        stageClip.addChild(maskG);
        stageClip.mask = maskG;
        const backdrop = new Graphics();
        stageClip.addChild(backdrop);
        const placeholder = new Graphics();
        stageClip.addChild(placeholder);
        const itemsLayer = new Container();
        stageClip.addChild(itemsLayer);
        const overlay = new Graphics();
        stageClip.addChild(overlay);

        graphRef.current = {
          app,
          root,
          stageClip,
          maskG,
          backdrop,
          placeholder,
          itemsLayer,
          overlay,
          pool: new Map(),
          textures: new Map(),
          destroyed: false,
          maskKey: '',
        };

        const v = viewRef.current;
        v.cw = cw;
        v.ch = ch;
        viewRef.current = v;

        /* ---------------- pointer gesture state ---------------- */
        const touches = new Map<number, { x: number; y: number }>();
        let pinch: {
          startDist: number;
          startZoom: number;
          startStage: Vec2;
        } | null = null;

        const localOf = (clientX: number, clientY: number) => {
          const rect = canvas.getBoundingClientRect();
          const vv = viewRef.current;
          return {
            x: (clientX - rect.left) * (vv.cw / Math.max(1, rect.width)),
            y: (clientY - rect.top) * (vv.ch / Math.max(1, rect.height)),
          };
        };
        const stageOf = (clientX: number, clientY: number): Vec2 => {
          const l = localOf(clientX, clientY);
          const vv = viewRef.current;
          return { x: (l.x - vv.ox) / vv.scale, y: (l.y - vv.oy) / vv.scale };
        };

        const applyPinch = () => {
          if (!pinch || touches.size < 2) return;
          const arr = [...touches.values()].slice(0, 2);
          const a = localOf(arr[0].x, arr[0].y);
          const b = localOf(arr[1].x, arr[1].y);
          const dist = Math.max(4, Math.hypot(a.x - b.x, a.y - b.y));
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const vv = viewRef.current;
          const newZoom = clamp(pinch.startZoom * (dist / pinch.startDist), 0.3, 6);
          const { width: W, height: H } = useStore.getState().project.settings;
          const newScale = vv.baseFit * newZoom;
          const centeredX = (vv.cw - W * newScale) / 2;
          const centeredY = (vv.ch - H * newScale) / 2;
          vv.panX = mid.x - pinch.startStage.x * newScale - centeredX;
          vv.panY = mid.y - pinch.startStage.y * newScale - centeredY;
          vv.zoom = newZoom;
          sync();
          notifyView();
        };

        const onPointerDown = (e: PointerEvent) => {
          if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
          e.preventDefault();
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          const isTouch = e.pointerType === 'touch';
          if (isTouch) {
            touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (touches.size === 2) {
              // Second finger lands: switch from dragging to pinch-zoom.
              dragRef.current = null;
              const arr = [...touches.values()];
              const a = localOf(arr[0].x, arr[0].y);
              const b = localOf(arr[1].x, arr[1].y);
              pinch = {
                startDist: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y)),
                startZoom: viewRef.current.zoom,
                startStage: stageOf((arr[0].x + arr[1].x) / 2, (arr[0].y + arr[1].y) / 2),
              };
              return;
            }
            if (touches.size > 2) return;
          }
          if (pinch) return;

          const st = useStore.getState();
          const vv = viewRef.current;
          const stage = stageOf(e.clientX, e.clientY);
          const startPan = (fromEmpty: boolean, pending: boolean): DragState => ({
            kind: 'pan',
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            pending,
            moved: !pending,
            fromEmpty,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startStage: stage,
            startPanX: vv.panX,
            startPanY: vv.panY,
          });

          // Middle mouse button pans regardless of what is under the cursor.
          if (e.button === 1) {
            dragRef.current = startPan(false, false);
            canvas.style.cursor = 'grabbing';
            return;
          }

          const p = propsRef.current;
          const latest = latestRef.current;

          // Move rig tool: drag anywhere on the stage to move the whole character.
          if ((st.tab === 'animate' || st.tab === 'rig') && st.stageTool === 'move') {
            const activeChar = st.project.characters.find((c) => c.id === st.project.activeCharacterId) ?? st.project.characters[0];
            if (activeChar) {
              dragRef.current = {
                kind: 'root',
                pointerId: e.pointerId,
                pointerType: e.pointerType,
                pending: true,
                moved: false,
                startClientX: e.clientX,
                startClientY: e.clientY,
                startStage: stage,
                characterId: activeChar.id,
                originStart: { ...activeChar.origin },
              };
              return;
            }
          }

          const hit = pick(stage);
          if (hit && latest) {
            if (hit.type === 'ik' && hit.chainId) {
              st.selectChain(hit.chainId);
              const now = useStore.getState();
              const activeChar = now.project.characters.find((c) => c.id === now.project.activeCharacterId);
              const evChar = latest.scene.characters.find((c) => c.id === activeChar?.id);
              if (evChar) {
                dragRef.current = {
                  kind: 'ik',
                  pointerId: e.pointerId,
                  pointerType: e.pointerType,
                  pending: false,
                  moved: true,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startStage: stage,
                  characterId: activeChar?.id,
                  chainId: hit.chainId,
                  evChar,
                  editMode: now.tab === 'rig' ? 'rest' : 'key',
                };
              }
              return;
            }

            if (hit.type === 'pivot' && hit.partId) {
              const charId = hit.characterId ?? st.project.activeCharacterId;
              st.selectPart(hit.partId);
              const evChar = latest.scene.characters.find((c) => c.id === charId);
              const evPart = evChar?.parts.find((x) => x.partId === hit.partId);
              if (evChar && evPart) {
                dragRef.current = {
                  kind: 'pivot',
                  pointerId: e.pointerId,
                  pointerType: e.pointerType,
                  pending: true,
                  moved: false,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startStage: stage,
                  characterId: charId,
                  partId: hit.partId,
                  evChar,
                  evPart,
                };
              }
              return;
            }

            if (hit.type === 'face') {
              const charId = hit.characterId ?? st.project.activeCharacterId;
              st.selectPart(null);
              const evChar = latest.scene.characters.find((c) => c.id === charId);
              const now = useStore.getState();
              const ch = now.project.characters.find((c) => c.id === charId);
              const rig = ch?.bodies.find((b) => b.id === ch.activeBodyId) ?? ch?.bodies[0];
              const evHost = evChar?.parts.find((x) => x.partId === rig?.face.parentPartId);
              if (evChar && evHost) {
                dragRef.current = {
                  kind: 'face',
                  pointerId: e.pointerId,
                  pointerType: e.pointerType,
                  pending: true,
                  moved: false,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startStage: stage,
                  characterId: charId,
                  evChar,
                  evPart: evHost,
                };
              }
              return;
            }

            if (hit.type === 'part' && hit.partId && hit.characterId) {
              const charId = hit.characterId;
              const partId = hit.partId;
              if (st.project.activeCharacterId !== charId) st.setActiveCharacter(charId);
              useStore.getState().selectPart(partId);
              const now = useStore.getState();
              const evChar = latest.scene.characters.find((c) => c.id === charId);
              const evPart = evChar?.parts.find((x) => x.partId === partId);
              const ch = now.project.characters.find((c) => c.id === charId);
              const rig = ch?.bodies.find((b) => b.id === ch.activeBodyId) ?? ch?.bodies[0];
              const part = rig?.parts.find((x) => x.id === partId);
              if (evChar && evPart && part) {
                dragRef.current = {
                  kind: 'part',
                  pointerId: e.pointerId,
                  pointerType: e.pointerType,
                  pending: true,
                  moved: false,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startStage: stage,
                  characterId: charId,
                  partId,
                  restStart: { x: part.rest.x, y: part.rest.y },
                  poseStart: { ...evPart.pose },
                  evChar,
                  evPart,
                  editMode: now.tab === 'rig' ? 'rest' : 'key',
                };
              }
              return;
            }
          }

          // Empty stage: camera tool (Animate, art view) or pan.
          if (p.mode === 'art' && p.interactive && st.tab === 'animate' && st.stageTool === 'camera' && latest) {
            dragRef.current = {
              kind: 'camera',
              pointerId: e.pointerId,
              pointerType: e.pointerType,
              pending: true,
              moved: false,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startStage: stage,
              startCam: { ...latest.scene.camera },
            };
            return;
          }
          dragRef.current = startPan(true, true);
        };

        const onPointerMove = (e: PointerEvent) => {
          if (e.pointerType === 'touch') {
            const t = touches.get(e.pointerId);
            if (t) {
              t.x = e.clientX;
              t.y = e.clientY;
            }
          }
          if (pinch && touches.size >= 2) {
            e.preventDefault();
            applyPinch();
            return;
          }
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) {
            // Hover cursor (mouse only).
            if (e.pointerType === 'mouse') {
              const p = propsRef.current;
              const st = useStore.getState();
              const stage = stageOf(e.clientX, e.clientY);
              if (p.mode === 'art' && st.tab === 'animate' && st.stageTool === 'camera') {
                canvas.style.cursor = 'grab';
              } else if (p.interactive && (st.tab === 'animate' || st.tab === 'rig') && st.stageTool === 'move') {
                canvas.style.cursor = 'grab';
              } else {
                const hit = pick(stage);
                canvas.style.cursor = hit ? 'pointer' : p.interactive && (st.tab === 'animate' || st.tab === 'rig') ? 'grab' : 'default';
              }
            }
            return;
          }
          e.preventDefault();
          const threshold = drag.pointerType === 'touch' ? 7 : 2;
          if (drag.pending) {
            if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < threshold) return;
            drag.pending = false;
            drag.moved = true;
          }

          if (drag.kind === 'pan') {
            const vv = viewRef.current;
            vv.panX = (drag.startPanX ?? 0) + (e.clientX - drag.startClientX);
            vv.panY = (drag.startPanY ?? 0) + (e.clientY - drag.startClientY);
            sync();
            return;
          }

          const stage = stageOf(e.clientX, e.clientY);
          const dx = stage.x - drag.startStage.x;
          const dy = stage.y - drag.startStage.y;
          const st = useStore.getState();

          if (drag.kind === 'part' && drag.evChar && drag.evPart && drag.partId) {
            const delta = stageDeltaToParentDelta(drag.evChar, drag.evPart, dx, dy);
            if (drag.editMode === 'rest' && drag.restStart) {
              st.updatePart(
                drag.partId,
                { rest: { ...drag.evPart.rest, x: drag.restStart.x + delta.x, y: drag.restStart.y + delta.y } },
                { label: 'Move part', coalesce: `drag-rest:${drag.partId}` },
              );
            } else if (drag.poseStart && drag.characterId) {
              st.upsertPartKey(
                drag.characterId,
                drag.partId,
                { ...drag.poseStart, x: drag.poseStart.x + delta.x, y: drag.poseStart.y + delta.y },
                { label: 'Move part', coalesce: `drag-key:${drag.characterId}:${drag.partId}` },
              );
            }
          } else if (drag.kind === 'pivot' && drag.evPart && drag.partId) {
            // Keep the artwork fixed in the rest pose while the pivot follows the pointer.
            const inv = matInvert(drag.evPart.imageMatrix);
            const ip = matApply(inv, stage.x, stage.y);
            const nx = clamp(ip.x / Math.max(1, drag.evPart.width), 0.02, 0.98);
            const ny = clamp(ip.y / Math.max(1, drag.evPart.height), 0.02, 0.98);
            st.movePivot(drag.partId, { x: nx, y: ny });
          } else if (drag.kind === 'ik' && drag.chainId && drag.evChar) {
            const rigPt = matApply(matInvert(drag.evChar.rootMatrix), stage.x, stage.y);
            st.setIKTarget(
              drag.chainId,
              { x: rigPt.x, y: rigPt.y },
              drag.editMode === 'rest' ? 'rest' : 'key',
              `drag-ik:${drag.chainId}`,
            );
          } else if (drag.kind === 'camera' && drag.startCam) {
            const z = Math.max(0.05, drag.startCam.zoom);
            st.setCamera(
              { x: drag.startCam.x - dx / z, y: drag.startCam.y - dy / z, zoom: drag.startCam.zoom },
              { label: 'Keyframe camera', coalesce: 'drag-camera' },
            );
          } else if (drag.kind === 'root' && drag.characterId && drag.originStart) {
            const zoom = Math.max(0.05, latestRef.current?.scene.camera.zoom ?? 1);
            st.updateCharacter(
              drag.characterId,
              { origin: { x: drag.originStart.x + dx / zoom, y: drag.originStart.y + dy / zoom } },
              { coalesce: `drag-root:${drag.characterId}` },
            );
          } else if (drag.kind === 'face' && drag.evPart) {
            const local = matApply(matInvert(drag.evPart.containerStage), stage.x, stage.y);
            st.updateRigFace({
              offset: { x: Math.round(local.x * 10) / 10, y: Math.round(local.y * 10) / 10 },
            });
          }
        };

        const endPointer = (e: PointerEvent) => {
          if (e.pointerType === 'touch') touches.delete(e.pointerId);
          try {
            canvas.releasePointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
          if (pinch) {
            if (touches.size < 2) {
              pinch = null;
              dragRef.current = null;
            }
            return;
          }
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          dragRef.current = null;
          if (e.type === 'pointerup' && !drag.moved) {
            // A simple click/tap on empty stage clears the selection.
            if (drag.kind === 'pan' && drag.fromEmpty) {
              useStore.getState().selectPart(null);
            }
          }
          if (e.pointerType === 'mouse') canvas.style.cursor = 'default';
        };

        const onWheel = (e: WheelEvent) => {
          e.preventDefault();
          const l = localOf(e.clientX, e.clientY);
          const unit = e.deltaMode === 1 ? 32 : 1;
          const dy = clamp(e.deltaY * unit, -360, 360);
          zoomAtLocal(l.x, l.y, viewRef.current.zoom * Math.exp(-dy * 0.0016));
        };

        const onDblClick = (e: MouseEvent) => {
          const stage = stageOf(e.clientX, e.clientY);
          if (!pick(stage)) fitView();
        };

        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', endPointer);
        canvas.addEventListener('pointercancel', endPointer);
        canvas.addEventListener('pointerleave', () => {
          if (!dragRef.current) canvas.style.cursor = 'default';
        });
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('dblclick', onDblClick);

        ro = new ResizeObserver(() => {
          const nw = Math.max(2, host.clientWidth);
          const nh = Math.max(2, host.clientHeight);
          const vv = viewRef.current;
          if (Math.abs(nw - vv.cw) < 1 && Math.abs(nh - vv.ch) < 1) return;
          vv.cw = nw;
          vv.ch = nh;
          app?.renderer.resize(nw, nh);
          sync();
        });
        ro.observe(host);

        graphRef.current.cleanupPointer = () => {
          canvas.removeEventListener('pointerdown', onPointerDown);
          canvas.removeEventListener('pointermove', onPointerMove);
          canvas.removeEventListener('pointerup', endPointer);
          canvas.removeEventListener('pointercancel', endPointer);
          canvas.removeEventListener('wheel', onWheel);
          canvas.removeEventListener('dblclick', onDblClick);
        };

        setReady(true);
        sync();
        notifyView();
      } catch (err) {
        console.error('Stage WebGL init failed', err);
        if (!cancelled) setError('WebGL could not start on this device. Export and editing still work with the stage unavailable.');
      }
    };
    void init();

    return () => {
      cancelled = true;
      ro?.disconnect();
      const graph = graphRef.current;
      graphRef.current = null;
      if (graph) {
        graph.destroyed = true;
        graph.cleanupPointer?.();
        for (const tex of graph.textures.values()) {
          try {
            tex.destroy(true);
          } catch {
            /* ignore */
          }
        }
        graph.pool.clear();
        if (graph.app) {
          try {
            graph.app.destroy(true, { children: true });
          } catch {
            /* ignore */
          }
        }
      }
    };
    // The Pixi app is created once per mount; all data flows through refs and sync().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Subscribe to decoded-image arrivals so late-loading textures appear immediately. */
  useEffect(() => {
    if (!ready) return;
    return subscribeImageCache(() => sync());
  }, [ready, sync]);

  /* Reset zoom/pan when the project or tab changes. */
  const viewKeyRef = useRef('');
  useEffect(() => {
    if (!ready) return;
    const key = `${project.id}|${tab}`;
    if (viewKeyRef.current && viewKeyRef.current !== key) {
      const v = viewRef.current;
      v.zoom = 1;
      v.panX = 0;
      v.panY = 0;
    }
    viewKeyRef.current = key;
    sync();
    notifyView();
  }, [ready, project.id, tab, sync, notifyView]);

  /* Re-render whenever anything visible changes. */
  useEffect(() => {
    if (!ready) return;
    sync();
  }, [
    ready,
    sync,
    project,
    time,
    tab,
    stageTool,
    selectedPartId,
    selectedChainId,
    props.mode,
    props.restMode,
    props.showRigOverlay,
  ]);

  return (
    <div className={`stage-view stage-view--${props.mode}`} ref={hostRef}>
      {props.badge ? <span className="stage-view__badge">{props.badge}</span> : null}
      {error ? (
        <div className="stage-view__error">
          <strong>Stage unavailable</strong>
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
