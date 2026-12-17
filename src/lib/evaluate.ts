/**
 * Scene evaluation.
 *
 * `evaluateScene(project, time)` is a pure function. The PixiJS stage, the Canvas2D exporter,
 * the rig overlay and the property panels all read the same evaluated result, so what you see
 * on the stage is what gets exported.
 */
import {
  DEFAULT_CAMERA,
  DEFAULT_FACE_SLOT_OFFSETS,
  DEFAULT_PART_POSE,
  FACE_SLOTS,
  faceSlotOffset,
  type AnyTrack,
  type BodyTrack,
  type CameraPose,
  type CameraTrack,
  type Character,
  type FaceSlot,
  type FaceTrack,
  type IKChain,
  type IKTrack,
  type ImageAsset,
  type Mat2D,
  type PartPose,
  type PartTrack,
  type Project,
  type Rig,
  type RigPart,
  type Vec2,
} from './types';
import {
  DEG,
  IDENTITY,
  RAD,
  clamp,
  lerp,
  matApply,
  matCompose,
  matInvert,
  matMul,
  matRotate,
  matScale,
  matTranslate,
} from './math';
import { applyEasing } from './easing';
import { partArtSize } from './templates';

/* ------------------------------------------------------------------ */
/* Track sampling                                                      */
/* ------------------------------------------------------------------ */

function lerpAny(a: unknown, b: unknown, t: number): unknown {
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, t);
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ao = a as Record<string, unknown>;
    const bo = b as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(ao)) {
      const av = ao[k];
      const bv = bo[k];
      out[k] = typeof av === 'number' && typeof bv === 'number' ? lerp(av, bv, t) : av;
    }
    return out;
  }
  return a;
}

/** Sample a numeric keyframe track at time t. Returns null when the track has no keys. */
export function sampleTrack<T>(track: AnyTrack | undefined | null, t: number): T | null {
  if (!track || track.keys.length === 0) return null;
  const keys = track.keys;
  if (t <= keys[0].time) return structuredClone(keys[0].value) as T;
  const last = keys[keys.length - 1];
  if (t >= last.time) return structuredClone(last.value) as T;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = b.time - a.time;
      const u = span <= 1e-9 ? 1 : (t - a.time) / span;
      const e = applyEasing(u, a.easing, a.bezier);
      return structuredClone(lerpAny(a.value, b.value, e)) as T;
    }
  }
  return structuredClone(last.value) as T;
}

/** Sample a discrete (step) track: holds the last key at or before t. */
export function sampleDiscrete<T>(track: AnyTrack | undefined | null, t: number): { value: T; found: boolean } {
  if (!track || track.keys.length === 0) return { value: undefined as T, found: false };
  let found: T | undefined;
  let ok = false;
  for (const key of track.keys) {
    if (key.time <= t + 1e-6) {
      found = key.value as T;
      ok = true;
    } else {
      break;
    }
  }
  return { value: found as T, found: ok };
}

export function findPartTrack(project: Project, characterId: string, partId: string): PartTrack | undefined {
  return project.tracks.find(
    (t): t is PartTrack => t.kind === 'part' && t.characterId === characterId && t.partId === partId,
  );
}

export function findFaceTrack(project: Project, characterId: string, slot: FaceSlot): FaceTrack | undefined {
  return project.tracks.find(
    (t): t is FaceTrack => t.kind === 'face' && t.characterId === characterId && t.slot === slot,
  );
}

export function findBodyTrack(project: Project, characterId: string): BodyTrack | undefined {
  return project.tracks.find((t): t is BodyTrack => t.kind === 'body' && t.characterId === characterId);
}

export function findCameraTrack(project: Project): CameraTrack | undefined {
  return project.tracks.find((t): t is CameraTrack => t.kind === 'camera');
}

export function findIKTrack(project: Project, characterId: string, chainId: string): IKTrack | undefined {
  return project.tracks.find(
    (t): t is IKTrack => t.kind === 'ik' && t.characterId === characterId && t.chainId === chainId,
  );
}

/* ------------------------------------------------------------------ */
/* Evaluated scene shapes                                              */
/* ------------------------------------------------------------------ */

export interface EvaluatedBackground {
  layerId: string;
  name: string;
  imageId: string;
  matrix: Mat2D;
  width: number;
  height: number;
  opacity: number;
}

export interface EvaluatedPart {
  partId: string;
  rigId: string;
  characterId: string;
  name: string;
  role: RigPart['role'];
  parentId: string | null;
  visible: boolean;
  imageId: string | null;
  width: number;
  height: number;
  opacity: number;
  tint: string;
  flipX: boolean;
  z: number;
  /** Container-local pixels -> stage. */
  containerStage: Mat2D;
  /** Image pixels -> stage. */
  imageMatrix: Mat2D;
  pivotStage: Vec2;
  tipStage: Vec2;
  parentPivotStage: Vec2 | null;
  bboxStage: [Vec2, Vec2, Vec2, Vec2];
  pose: PartPose;
  rest: RigPart['rest'];
  bone: Vec2;
  pivot: Vec2;
  extra?: boolean;
}

export interface EvaluatedFace {
  slot: FaceSlot;
  variantId: string;
  variantName: string;
  imageId: string;
  parentPartId: string;
  matrix: Mat2D;
  width: number;
  height: number;
  opacity: number;
  /** Draw order bucket, between the parent part's z and z+1. */
  z: number;
}

export interface EvaluatedChain {
  chainId: string;
  name: string;
  upperPartId: string;
  lowerPartId: string;
  enabled: boolean;
  targetRig: Vec2;
  targetStage: Vec2;
  bend: 1 | -1;
}

export interface EvaluatedCharacter {
  id: string;
  name: string;
  bodyType: Character['bodyType'];
  rigId: string;
  rigName: string;
  origin: Vec2;
  scale: number;
  rootMatrix: Mat2D;
  /** Sorted by z ascending. Includes hidden parts (check `visible`). */
  parts: EvaluatedPart[];
  faces: EvaluatedFace[];
  chains: EvaluatedChain[];
  faceState: Record<FaceSlot, string>;
}

export interface EvaluatedScene {
  time: number;
  width: number;
  height: number;
  backgroundColor: string;
  camera: CameraPose;
  cameraMatrix: Mat2D;
  backgrounds: EvaluatedBackground[];
  /** Sorted back-to-front by origin.y. */
  characters: EvaluatedCharacter[];
}

/* ------------------------------------------------------------------ */
/* IK                                                                  */
/* ------------------------------------------------------------------ */

export interface IKSolution {
  upperDelta: number;
  lowerDelta: number;
}

/**
 * Solve a simple two-bone IK chain.
 *
 * The upper part rotates around its pivot. The lower part's pivot sits at
 * (lower.rest.x, lower.rest.y) inside the upper part's container, and the lower part's
 * bone vector (`lower.bone`) is the second link. Both solutions are returned as rotation
 * deltas (degrees) from each part's rest rotation.
 */
export function solveTwoBoneIK(
  upper: RigPart,
  lower: RigPart,
  upperPose: PartPose,
  lowerPose: PartPose,
  parentRigMatrix: Mat2D,
  targetRig: Vec2,
  bend: 1 | -1,
): IKSolution | null {
  const flipU = upper.flipX ? -1 : 1;
  const flipL = lower.flipX ? -1 : 1;

  const sxu = upper.rest.scaleX * upperPose.scaleX * flipU;
  const syu = upper.rest.scaleY * upperPose.scaleY;
  // First link: offset from the upper pivot to the lower pivot, in the parent's axes.
  const v1x = lower.rest.x * sxu;
  const v1y = lower.rest.y * syu;
  const L1 = Math.hypot(v1x, v1y);

  const sxl = lower.rest.scaleX * lowerPose.scaleX * flipL;
  const syl = lower.rest.scaleY * lowerPose.scaleY;
  // Second link: the lower part's bone in the upper part's local space (before its delta rotation).
  const v2x = lower.bone.x * sxl;
  const v2y = lower.bone.y * syl;
  const L2 = Math.hypot(v2x, v2y);

  if (L1 < 1e-4 || L2 < 1e-4) return null;

  const alpha = Math.atan2(v1y, v1x);
  const beta = Math.atan2(v2y, v2x);

  const upperJoint = { x: upper.rest.x + upperPose.x, y: upper.rest.y + upperPose.y };
  const invParent = matInvert(parentRigMatrix);
  const targetParent = matApply(invParent, targetRig.x, targetRig.y);
  const wx = targetParent.x - upperJoint.x;
  const wy = targetParent.y - upperJoint.y;
  const rawDist = Math.hypot(wx, wy);
  const dir = rawDist < 1e-6 ? { x: 1, y: 0 } : { x: wx / rawDist, y: wy / rawDist };
  const d = clamp(rawDist, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
  const cx = dir.x * d;
  const cy = dir.y * d;

  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const A = Math.acos(cosA);
  const thetaW = Math.atan2(cy, cx);
  const theta1 = thetaW + bend * A;
  const ex = L1 * Math.cos(theta1);
  const ey = L1 * Math.sin(theta1);
  const theta2 = Math.atan2(cy - ey, cx - ex);

  const ru0 = upper.rest.rotation * DEG;
  const rl0 = lower.rest.rotation * DEG;

  let phi1 = theta1 - ru0 - alpha;
  let phi2 = theta2 - ru0 - rl0 - beta - phi1;

  let upperDelta = phi1 * RAD;
  let lowerDelta = phi2 * RAD;

  if (upper.rotationLimit) {
    upperDelta = clamp(upperDelta, upper.rotationLimit.min, upper.rotationLimit.max);
  }
  if (lower.rotationLimit) {
    lowerDelta = clamp(lowerDelta, lower.rotationLimit.min, lower.rotationLimit.max);
  }
  return { upperDelta, lowerDelta };
}

/* ------------------------------------------------------------------ */
/* Scene evaluation                                                    */
/* ------------------------------------------------------------------ */

function cameraTransform(cam: CameraPose, width: number, height: number): Mat2D {
  const zoom = clamp(cam.zoom || 1, 0.05, 20);
  return matMul(
    matTranslate(width / 2, height / 2),
    matMul(matScale(zoom, zoom), matTranslate(-width / 2 - cam.x, -height / 2 - cam.y)),
  );
}

function parallaxTransform(cam: CameraPose, parallax: number, width: number, height: number): Mat2D {
  const zoom = clamp(cam.zoom || 1, 0.05, 20);
  const p = clamp(parallax, 0, 2);
  const zp = 1 + (zoom - 1) * p;
  return matMul(
    matTranslate(width / 2, height / 2),
    matMul(matScale(zp, zp), matTranslate(-width / 2 - cam.x * p, -height / 2 - cam.y * p)),
  );
}

function partPose(project: Project, characterId: string, part: RigPart, t: number): PartPose {
  const base = sampleTrack<PartPose>(findPartTrack(project, characterId, part.id), t) ?? { ...DEFAULT_PART_POSE };
  // Keep defaults for any missing fields (older or hand-edited projects).
  const pose: PartPose = {
    x: Number.isFinite(base.x) ? base.x : 0,
    y: Number.isFinite(base.y) ? base.y : 0,
    rotation: Number.isFinite(base.rotation) ? base.rotation : 0,
    scaleX: Number.isFinite(base.scaleX) ? base.scaleX : 1,
    scaleY: Number.isFinite(base.scaleY) ? base.scaleY : 1,
    opacity: Number.isFinite(base.opacity) ? base.opacity : 1,
  };
  if (part.rotationLimit) {
    pose.rotation = clamp(pose.rotation, part.rotationLimit.min, part.rotationLimit.max);
  }
  return pose;
}

interface RigEvalContext {
  project: Project;
  character: Character;
  rig: Rig;
  t: number;
  rest: boolean;
  rootMatrix: Mat2D;
  poses: Map<string, PartPose>;
  ikOverrides: Map<string, number>;
  partsById: Map<string, RigPart>;
  chainByUpper: Map<string, IKChain>;
  parentRig: Map<string, Mat2D>;
  resolving: Set<string>;
}

function resolveIKForChain(ctx: RigEvalContext, chain: IKChain): void {
  if (!chain.enabled) return;
  const upper = ctx.partsById.get(chain.upperPartId);
  const lower = ctx.partsById.get(chain.lowerPartId);
  if (!upper || !lower) return;
  const upperPose = ctx.poses.get(upper.id);
  const lowerPose = ctx.poses.get(lower.id);
  if (!upperPose || !lowerPose) return;

  // Parent matrix of the upper part.
  let parentMat = IDENTITY;
  if (upper.parentId) {
    const parent = ctx.partsById.get(upper.parentId);
    if (parent) {
      parentMat = resolveRigMatrix(ctx, parent.id) ?? IDENTITY;
    }
  }
  const targetRig = !ctx.rest && ctx.project.tracks.length
    ? sampleTrack<Vec2>(findIKTrack(ctx.project, ctx.character.id, chain.id), ctx.t) ?? chain.target
    : chain.target;
  const sol = solveTwoBoneIK(upper, lower, upperPose, lowerPose, parentMat, targetRig, chain.bend);
  if (sol) {
    ctx.ikOverrides.set(upper.id, sol.upperDelta);
    ctx.ikOverrides.set(lower.id, sol.lowerDelta);
  }
}

/** Compute the container-local -> rig-space matrix for a part (parents resolved first). */
function resolveRigMatrix(ctx: RigEvalContext, partId: string): Mat2D | null {
  const cached = ctx.parentRig.get(partId);
  if (cached) return cached;
  if (ctx.resolving.has(partId)) return null; // cycle guard
  const part = ctx.partsById.get(partId);
  if (!part) return null;
  ctx.resolving.add(partId);

  // If this part is the upper of an enabled IK chain, solve it before building its matrix.
  const chain = ctx.chainByUpper.get(partId);
  if (chain && !ctx.ikOverrides.has(partId)) {
    resolveIKForChain(ctx, chain);
  }

  let parentMat = IDENTITY;
  if (part.parentId) {
    const parentMatResolved = resolveRigMatrix(ctx, part.parentId);
    if (parentMatResolved) parentMat = parentMatResolved;
  }
  const pose = ctx.poses.get(part.id) ?? { ...DEFAULT_PART_POSE };
  const rotDelta = ctx.ikOverrides.get(part.id) ?? pose.rotation;
  const sx = part.rest.scaleX * pose.scaleX * (part.flipX ? -1 : 1);
  const sy = part.rest.scaleY * pose.scaleY;
  const local = matCompose(part.rest.x + pose.x, part.rest.y + pose.y, part.rest.rotation + rotDelta, sx, sy);
  const rigMat = matMul(parentMat, local);
  ctx.parentRig.set(part.id, rigMat);
  ctx.resolving.delete(partId);
  return rigMat;
}

function resolveFaceState(ctx: RigEvalContext): Record<FaceSlot, string> {
  const state = {} as Record<FaceSlot, string>;
  for (const slot of FACE_SLOTS) {
    const variants = ctx.rig.face.variants[slot] ?? [];
    const fallback = ctx.character.faceState?.[slot];
    const track = ctx.rest ? undefined : findFaceTrack(ctx.project, ctx.character.id, slot);
    const sampled = sampleDiscrete<string>(track, ctx.t);
    let chosen = sampled.found ? sampled.value : fallback;
    if (!chosen || !variants.some((v) => v.id === chosen)) {
      chosen = variants[0]?.id ?? '';
    }
    state[slot] = chosen ?? '';
  }
  return state;
}

function evaluateCharacter(
  project: Project,
  character: Character,
  index: number,
  cameraMat: Mat2D,
  t: number,
  width: number,
  height: number,
  rest: boolean,
): EvaluatedCharacter {
  const bodyKey = rest ? { value: undefined as string | undefined, found: false } : sampleDiscrete<string>(findBodyTrack(project, character.id), t);
  const activeRig =
    (!rest && bodyKey.found && character.bodies.find((b) => b.id === bodyKey.value)) ||
    character.bodies.find((b) => b.id === character.activeBodyId) ||
    character.bodies[0];

  const rootMatrix = matMul(cameraMat, matCompose(character.origin.x, character.origin.y, 0, character.scale, character.scale));

  if (!activeRig) {
    return {
      id: character.id,
      name: character.name,
      bodyType: character.bodyType,
      rigId: '',
      rigName: '',
      origin: { ...character.origin },
      scale: character.scale,
      rootMatrix,
      parts: [],
      faces: [],
      chains: [],
      faceState: { eyes: '', brows: '', mouth: '' },
    };
  }

  const ctx: RigEvalContext = {
    project,
    character,
    rig: activeRig,
    t,
    rest,
    rootMatrix,
    poses: new Map(),
    ikOverrides: new Map(),
    partsById: new Map(activeRig.parts.map((p) => [p.id, p])),
    chainByUpper: new Map(),
    parentRig: new Map(),
    resolving: new Set(),
  };
  for (const chain of activeRig.ikChains) {
    // Only the first enabled chain per upper part drives the solve.
    if (chain.enabled && !ctx.chainByUpper.has(chain.upperPartId)) {
      ctx.chainByUpper.set(chain.upperPartId, chain);
    }
  }
  for (const part of activeRig.parts) {
    let pose: PartPose;
    if (rest) {
      pose = { ...DEFAULT_PART_POSE };
      if (part.rotationLimit) pose.rotation = clamp(pose.rotation, part.rotationLimit.min, part.rotationLimit.max);
    } else {
      pose = partPose(project, character.id, part, t);
    }
    ctx.poses.set(part.id, pose);
  }

  // Resolve every part (also runs IK chains through their upper parts).
  for (const chain of activeRig.ikChains) {
    if (chain.enabled) resolveIKForChain(ctx, chain);
  }
  for (const part of activeRig.parts) {
    resolveRigMatrix(ctx, part.id);
  }

  const faceState = resolveFaceState(ctx);

  // Build evaluated parts.
  const parts: EvaluatedPart[] = activeRig.parts.map((part) => {
    const rigMat = ctx.parentRig.get(part.id) ?? IDENTITY;
    const containerStage = matMul(rootMatrix, rigMat);
    const image = part.imageId ? project.images[part.imageId] : undefined;
    // Fit artwork inside the part slot so a large import never blows up the rig.
    const { w, h } = partArtSize(part, image);
    const pivot = part.pivot ?? { x: 0.5, y: 0.5 };
    const imageMatrix = matMul(containerStage, matTranslate(-pivot.x * w, -pivot.y * h));
    const pivotStage = matApply(containerStage, 0, 0);
    const tipStage = matApply(containerStage, part.bone.x, part.bone.y);
    let parentPivotStage: Vec2 | null = null;
    if (part.parentId) {
      const pm = ctx.parentRig.get(part.parentId);
      if (pm) parentPivotStage = matApply(matMul(rootMatrix, pm), 0, 0);
    }
    const bboxStage: [Vec2, Vec2, Vec2, Vec2] = [
      matApply(containerStage, -pivot.x * w, -pivot.y * h),
      matApply(containerStage, (1 - pivot.x) * w, -pivot.y * h),
      matApply(containerStage, (1 - pivot.x) * w, (1 - pivot.y) * h),
      matApply(containerStage, -pivot.x * w, (1 - pivot.y) * h),
    ];
    const pose = ctx.poses.get(part.id) ?? { ...DEFAULT_PART_POSE };
    const opacity = clamp(part.rest.opacity * pose.opacity, 0, 1);
    return {
      partId: part.id,
      rigId: activeRig.id,
      characterId: character.id,
      name: part.name,
      role: part.role,
      parentId: part.parentId,
      visible: part.visible,
      imageId: image ? part.imageId : null,
      width: w,
      height: h,
      opacity,
      tint: part.tint,
      flipX: part.flipX,
      z: part.z,
      containerStage,
      imageMatrix,
      pivotStage,
      tipStage,
      parentPivotStage,
      bboxStage,
      pose,
      rest: part.rest,
      bone: part.bone,
      pivot,
      extra: part.extra,
    };
  });
  parts.sort((a, b) => a.z - b.z);

  // Faces attach to the face host (head or body). They inherit the host transform.
  const faces: EvaluatedFace[] = [];
  const host = activeRig.parts.find((p) => p.id === activeRig.face.parentPartId);
  if (host && host.visible) {
    const hostRig = ctx.parentRig.get(host.id) ?? IDENTITY;
    const hostStage = matMul(rootMatrix, hostRig);
    const hostEval = parts.find((p) => p.partId === host.id);
    const faceScale = activeRig.face.scale || 1;
    const slotOrder: Record<FaceSlot, number> = { brows: 0.1, eyes: 0.25, mouth: 0.45 };
    // Each face slot has its own max size, so brows, eyes and mouth keep natural proportions.
    const slotFit: Record<FaceSlot, { w: number; h: number }> = {
      brows: { w: 0.55, h: 0.2 },
      eyes: { w: 0.6, h: 0.34 },
      mouth: { w: 0.42, h: 0.26 },
    };
    for (const slot of FACE_SLOTS) {
      const variants = activeRig.face.variants[slot] ?? [];
      const variantId = faceState[slot];
      const variant = variants.find((v) => v.id === variantId) ?? variants[0];
      if (!variant || !variant.imageId) continue;
      const image = project.images[variant.imageId];
      if (!image) continue;
      // Shrink oversized face pictures to fit the host part; normal sizes stay as they are.
      const fitCfg = slotFit[slot] ?? { w: 0.6, h: 0.3 };
      const faceFit = Math.min(1, (host.slotSize.w * fitCfg.w) / image.width, (host.slotSize.h * fitCfg.h) / image.height);
      const scale = faceScale * faceFit;
      const slotOff = activeRig.face.slotOffsets ? faceSlotOffset(activeRig.face, slot) : DEFAULT_FACE_SLOT_OFFSETS[slot];
      const local = matMul(
        matTranslate(activeRig.face.offset.x + slotOff.x, activeRig.face.offset.y + slotOff.y),
        matScale(scale, scale),
      );
      const faceW = image.width * faceFit;
      const faceH = image.height * faceFit;
      const topLeft = matMul(local, matTranslate(-faceW / 2, -faceH / 2));
      const matrix = matMul(hostStage, topLeft);
      faces.push({
        slot,
        variantId: variant.id,
        variantName: variant.name,
        imageId: variant.imageId,
        parentPartId: host.id,
        matrix,
        width: faceW,
        height: faceH,
        opacity: hostEval ? hostEval.opacity : 1,
        z: host.z + slotOrder[slot],
      });
    }
  }
  faces.sort((a, b) => a.z - b.z);

  const chains: EvaluatedChain[] = activeRig.ikChains.map((chain) => {
    const targetRig = (rest ? chain.target : sampleTrack<Vec2>(findIKTrack(project, character.id, chain.id), t) ?? chain.target);
    const rootNoCam = matCompose(character.origin.x, character.origin.y, 0, character.scale, character.scale);
    const targetStage = matApply(matMul(cameraMat, rootNoCam), targetRig.x, targetRig.y);
    return {
      chainId: chain.id,
      name: chain.name,
      upperPartId: chain.upperPartId,
      lowerPartId: chain.lowerPartId,
      enabled: chain.enabled,
      targetRig: { ...targetRig },
      targetStage,
      bend: chain.bend,
    };
  });

  // Keep unused params referenced for clarity; origin is already in rootMatrix.
  void index;
  void width;
  void height;

  return {
    id: character.id,
    name: character.name,
    bodyType: character.bodyType,
    rigId: activeRig.id,
    rigName: activeRig.name,
    origin: { ...character.origin },
    scale: character.scale,
    rootMatrix,
    parts,
    faces,
    chains,
    faceState,
  };
}

function evaluateBackgrounds(project: Project, camera: CameraPose, width: number, height: number): EvaluatedBackground[] {
  const out: EvaluatedBackground[] = [];
  for (const layer of project.backgrounds) {
    if (!layer.visible) continue;
    const image: ImageAsset | undefined = project.images[layer.imageId];
    if (!image || image.width <= 0 || image.height <= 0) continue;
    const camMat = parallaxTransform(camera, layer.parallax, width, height);
    let scaleMat: Mat2D;
    if (layer.fit === 'stretch') {
      scaleMat = matScale((width / image.width) * layer.scale, (height / image.height) * layer.scale);
    } else {
      const k =
        layer.fit === 'contain'
          ? Math.min(width / image.width, height / image.height)
          : Math.max(width / image.width, height / image.height);
      scaleMat = matScale(k * layer.scale, k * layer.scale);
    }
    // Layer.x/y are offsets in stage pixels before camera. They shift the cover-fitted image.
    const matrix = matMul(
      camMat,
      matMul(
        matTranslate(layer.x, layer.y),
        matMul(matTranslate(width / 2, height / 2), matMul(scaleMat, matTranslate(-image.width / 2, -image.height / 2))),
      ),
    );
    out.push({
      layerId: layer.id,
      name: layer.name,
      imageId: layer.imageId,
      matrix,
      width: image.width,
      height: image.height,
      opacity: clamp(layer.opacity, 0, 1),
    });
  }
  return out;
}

export interface EvaluateOptions {
  /** When true, show the rest pose of each character's active body: no tracks, no camera. Used by the Rig tab. */
  rest?: boolean;
}

/** Evaluate the full scene for a time (seconds). */
export function evaluateScene(project: Project, time: number, options: EvaluateOptions = {}): EvaluatedScene {
  const rest = Boolean(options.rest);
  const t = rest ? 0 : clamp(time, 0, Math.max(0, project.settings.duration));
  const { width, height } = project.settings;
  const camera = rest ? { ...DEFAULT_CAMERA } : sampleTrack<CameraPose>(findCameraTrack(project), t) ?? { ...DEFAULT_CAMERA };
  const cam: CameraPose = {
    x: camera.x ?? 0,
    y: camera.y ?? 0,
    zoom: clamp(camera.zoom ?? 1, 0.05, 20),
  };
  const cameraMatrix = cameraTransform(cam, width, height);
  const backgrounds = evaluateBackgrounds(project, cam, width, height);

  const sortedChars = [...project.characters].sort((a, b) => a.origin.y - b.origin.y);
  const characters = sortedChars.map((char, i) =>
    evaluateCharacter(project, char, i, cameraMatrix, t, width, height, rest),
  );

  return {
    time: t,
    width,
    height,
    backgroundColor: project.settings.backgroundColor || '#10131a',
    camera: cam,
    cameraMatrix,
    backgrounds,
    characters,
  };
}

/** Get the active rig for a character at a given time (accounts for body swap keys). */
export function getActiveRig(project: Project, character: Character, time: number): Rig | undefined {
  const bodyKey = sampleDiscrete<string>(findBodyTrack(project, character.id), time);
  return (
    (bodyKey.found && character.bodies.find((b) => b.id === bodyKey.value)) ||
    character.bodies.find((b) => b.id === character.activeBodyId) ||
    character.bodies[0]
  );
}

/** The face anchor position on stage, for overlays and debugging. */
export function getFaceAnchorStage(project: Project, character: Character, time: number): Vec2 | null {
  const scene = evaluateScene(project, time);
  const ev = scene.characters.find((c) => c.id === character.id);
  if (!ev) return null;
  const rig = getActiveRig(project, character, time);
  if (!rig) return null;
  const host = ev.parts.find((p) => p.partId === rig.face.parentPartId);
  if (!host) return null;
  return matApply(host.containerStage, rig.face.offset.x, rig.face.offset.y);
}

/** Convert a stage-space delta to a part's parent-space delta (ignoring translation). */
export function stageDeltaToParentDelta(ev: EvaluatedCharacter, part: EvaluatedPart, dx: number, dy: number): Vec2 {
  // containerStage = root * parentRig * local. Remove local rotation/scale to get parent axes in stage space.
  const rotDeltaDeg = part.pose.rotation; // IK-free approximation; accurate for rig-tab edits.
  void rotDeltaDeg;
  // Build parent matrix without relying on private evaluation state: use containerStage then
  // undo local linear transform.
  const sx = part.rest.scaleX * part.pose.scaleX * (part.flipX ? -1 : 1);
  const sy = part.rest.scaleY * part.pose.scaleY;
  const localRot = part.rest.rotation + part.pose.rotation;
  const local = matCompose(0, 0, localRot, sx, sy);
  const parentInStage = matMul(part.containerStage, matInvert(local));
  const inv = matInvert(parentInStage);
  const a = matApply(inv, dx, dy);
  const o = matApply(inv, 0, 0);
  return { x: a.x - o.x, y: a.y - o.y };
}

export { cameraTransform, parallaxTransform };
