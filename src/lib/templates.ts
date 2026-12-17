/**
 * Project, character and rig factories: blank scaffolds for each body type and
 * cloning helpers used by the rig library and body manager.
 */
import type {
  AspectPreset,
  BodyType,
  Character,
  FaceSlot,
  FaceVariant,
  IKChain,
  ImageAsset,
  PartRest,
  PartRole,
  Project,
  Rig,
  RigPart,
  RigFace,
} from './types';
import { FACE_SLOTS, isLimbRole } from './types';
import { clamp, matApply, matCompose, matMul } from './math';
import { nowIso, uid } from './ids';

export const ASPECT_PRESETS: { key: AspectPreset; label: string; hint: string; width?: number; height?: number }[] = [
  { key: '16:9', label: '16:9', hint: 'YouTube · Landscape', width: 1280, height: 720 },
  { key: '9:16', label: '9:16', hint: 'Shorts · TikTok · Reels', width: 720, height: 1280 },
  { key: '1:1', label: '1:1', hint: 'Square post', width: 1080, height: 1080 },
  { key: '4:5', label: '4:5', hint: 'Portrait feed', width: 1080, height: 1350 },
  { key: 'custom', label: 'Custom', hint: 'Any size', width: 1280, height: 720 },
];

export function aspectDimensions(aspect: AspectPreset, customW = 1280, customH = 720): { width: number; height: number } {
  const found = ASPECT_PRESETS.find((p) => p.key === aspect);
  if (!found || aspect === 'custom' || !found.width || !found.height) {
    return { width: Math.max(64, Math.round(customW)), height: Math.max(64, Math.round(customH)) };
  }
  return { width: found.width, height: found.height };
}

export function aspectFromSize(width: number, height: number): AspectPreset {
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.02) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.02) return '9:16';
  if (Math.abs(ratio - 1) < 0.02) return '1:1';
  if (Math.abs(ratio - 4 / 5) < 0.02) return '4:5';
  return 'custom';
}

/* ------------------------------------------------------------------ */
/* Rig part helpers                                                    */
/* ------------------------------------------------------------------ */

interface PartInit {
  id?: string;
  name: string;
  role: PartRole;
  imageId?: string | null;
  parentId: string | null;
  pivot: [number, number];
  rest: Partial<PartRest> & { x: number; y: number };
  bone: [number, number];
  z: number;
  slot: [number, number];
  visible?: boolean;
  flipX?: boolean;
  extra?: boolean;
  rotationLimit?: RigPart['rotationLimit'];
}

function makePart(init: PartInit): RigPart {
  const rest: PartRest = {
    x: init.rest.x,
    y: init.rest.y,
    rotation: init.rest.rotation ?? 0,
    scaleX: init.rest.scaleX ?? 1,
    scaleY: init.rest.scaleY ?? 1,
    opacity: init.rest.opacity ?? 1,
  };
  return {
    id: init.id ?? uid('part'),
    name: init.name,
    role: init.role,
    imageId: init.imageId ?? null,
    parentId: init.parentId,
    pivot: { x: init.pivot[0], y: init.pivot[1] },
    rest,
    bone: { x: init.bone[0], y: init.bone[1] },
    z: init.z,
    visible: init.visible ?? true,
    tint: '',
    flipX: init.flipX ?? false,
    rotationLimit: init.rotationLimit ?? null,
    slotSize: { w: init.slot[0], h: init.slot[1] },
    extra: init.extra,
  };
}

/** Compute the rest-pose tip (wrist/ankle) of a two-bone chain in rig space, used as the default IK target. */
export function defaultIKTarget(upper: RigPart, lower: RigPart): { x: number; y: number } {
  const su = upper.flipX ? -1 : 1;
  const sl = lower.flipX ? -1 : 1;
  const upperLocal = matCompose(upper.rest.x, upper.rest.y, upper.rest.rotation, upper.rest.scaleX * su, upper.rest.scaleY);
  const lowerLocal = matCompose(lower.rest.x, lower.rest.y, lower.rest.rotation, lower.rest.scaleX * sl, lower.rest.scaleY);
  const lowerRig = matMul(upperLocal, lowerLocal);
  const tip = matApply(lowerRig, lower.bone.x, lower.bone.y);
  return { x: Math.round(tip.x * 10) / 10, y: Math.round(tip.y * 10) / 10 };
}

function makeChain(name: string, upper: RigPart, lower: RigPart, bend: 1 | -1, enabled = false): IKChain {
  return {
    id: uid('ik'),
    name,
    upperPartId: upper.id,
    lowerPartId: lower.id,
    enabled,
    target: defaultIKTarget(upper, lower),
    bend,
  };
}

function emptyVariants(prefix: string, imageIds?: Partial<Record<FaceSlot, { id: string; name: string; imageId: string }[]>>): Record<FaceSlot, FaceVariant[]> {
  const out = {} as Record<FaceSlot, FaceVariant[]>;
  for (const slot of FACE_SLOTS) {
    const list = imageIds?.[slot];
    out[slot] = list
      ? list.map((v, i) => ({ id: `${prefix}_${slot}_v_${i}`, name: v.name, imageId: v.imageId }))
      : [{ id: uid('fv'), name: 'Default', imageId: null }];
  }
  return out;
}

function faceConfig(
  parentPartId: string,
  offsetX: number,
  offsetY: number,
  scale: number,
  spread: number,
  variants: Record<FaceSlot, FaceVariant[]>,
): RigFace {
  return {
    parentPartId,
    offset: { x: offsetX, y: offsetY },
    scale,
    variants,
    slotOffsets: {
      brows: { x: 0, y: -spread },
      eyes: { x: 0, y: 0 },
      mouth: { x: 0, y: spread },
    },
  };
}

function defaultFaceState(rig: Rig): Record<FaceSlot, string> {
  return {
    eyes: rig.face.variants.eyes[0]?.id ?? '',
    brows: rig.face.variants.brows[0]?.id ?? '',
    mouth: rig.face.variants.mouth[0]?.id ?? '',
  };
}

interface LimbLayout {
  legs: {
    upperX: number; upperY: number; upperRot: number; upperPivotY: number; upperBoneY: number; upperSlot: [number, number];
    lowerPivotY: number; lowerRestY: number; lowerRot: number; lowerBoneY: number; lowerSlot: [number, number];
    footPivot: [number, number]; footRestY: number; footBone: [number, number]; footSlot: [number, number];
  };
  arms: {
    upperX: number; upperY: number; upperRot: number; upperPivotY: number; upperBoneY: number; upperSlot: [number, number];
    lowerPivotY: number; lowerRestY: number; lowerRot: number; lowerBoneY: number; lowerSlot: [number, number];
    handPivotY: number; handRestY: number; handBoneY: number; handSlot: [number, number];
  };
}

/** Proportions for each body type. South Park is a big-head paper cut-out style rig. */
const LIMB_LAYOUT: Record<BodyType, LimbLayout> = {
  regular: {
    legs: {
      upperX: 36, upperY: 4, upperRot: 4, upperPivotY: 0.14, upperBoneY: 96, upperSlot: [74, 130],
      lowerPivotY: 0.12, lowerRestY: 96, lowerRot: 2, lowerBoneY: 90, lowerSlot: [66, 122],
      footPivot: [0.38, 0.44], footRestY: 98, footBone: [46, 6], footSlot: [98, 62],
    },
    arms: {
      upperX: 76, upperY: -110, upperRot: 18, upperPivotY: 0.15, upperBoneY: 88, upperSlot: [64, 116],
      lowerPivotY: 0.12, lowerRestY: 88, lowerRot: 6, lowerBoneY: 84, lowerSlot: [58, 112],
      handPivotY: 0.22, handRestY: 84, handBoneY: 40, handSlot: [64, 64],
    },
  },
  southPark: {
    legs: {
      upperX: 34, upperY: 8, upperRot: 5, upperPivotY: 0.14, upperBoneY: 58, upperSlot: [70, 80],
      lowerPivotY: 0.12, lowerRestY: 58, lowerRot: 2, lowerBoneY: 56, lowerSlot: [64, 74],
      footPivot: [0.4, 0.42], footRestY: 54, footBone: [42, 4], footSlot: [92, 50],
    },
    arms: {
      upperX: 64, upperY: -92, upperRot: 26, upperPivotY: 0.15, upperBoneY: 62, upperSlot: [54, 78],
      lowerPivotY: 0.14, lowerRestY: 62, lowerRot: 6, lowerBoneY: 56, lowerSlot: [48, 70],
      handPivotY: 0.24, handRestY: 56, handBoneY: 24, handSlot: [52, 52],
    },
  },
  objectShow: {
    legs: {
      upperX: 40, upperY: 26, upperRot: 8, upperPivotY: 0.15, upperBoneY: 60, upperSlot: [50, 80],
      lowerPivotY: 0.13, lowerRestY: 60, lowerRot: 0, lowerBoneY: 54, lowerSlot: [46, 76],
      footPivot: [0.38, 0.4], footRestY: 56, footBone: [36, 6], footSlot: [78, 52],
    },
    arms: {
      upperX: 92, upperY: -38, upperRot: 42, upperPivotY: 0.17, upperBoneY: 58, upperSlot: [46, 78],
      lowerPivotY: 0.14, lowerRestY: 58, lowerRot: 14, lowerBoneY: 54, lowerSlot: [42, 74],
      handPivotY: 0.24, handRestY: 54, handBoneY: 26, handSlot: [54, 54],
    },
  },
};

function addHumanoidLimbs(parts: RigPart[], chains: IKChain[], torsoId: string, bodyType: BodyType, visible: boolean, prefix: string, imageIds?: Record<string, string>) {
  const img = (k: string) => imageIds?.[k] ?? null;
  const idp = (suffix: string) => `${prefix}_${suffix}`;
  const L = LIMB_LAYOUT[bodyType] ?? LIMB_LAYOUT.regular;

  // Legs (back layer)
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? -1 : 1;
    const upper = makePart({
      id: idp(`upperLeg${side}`),
      name: `Upper Leg ${side}`,
      role: `upperLeg${side}`,
      imageId: img(`upperLeg${side}`),
      parentId: torsoId,
      pivot: [0.5, L.legs.upperPivotY],
      rest: { x: s * L.legs.upperX, y: L.legs.upperY, rotation: s * L.legs.upperRot },
      bone: [0, L.legs.upperBoneY],
      z: 8,
      slot: L.legs.upperSlot,
      visible,
    });
    const lower = makePart({
      id: idp(`lowerLeg${side}`),
      name: `Lower Leg ${side}`,
      role: `lowerLeg${side}`,
      imageId: img(`lowerLeg${side}`),
      parentId: upper.id,
      pivot: [0.5, L.legs.lowerPivotY],
      rest: { x: 0, y: L.legs.lowerRestY, rotation: s * L.legs.lowerRot },
      bone: [0, L.legs.lowerBoneY],
      z: 9,
      slot: L.legs.lowerSlot,
      visible,
    });
    const foot = makePart({
      id: idp(`foot${side}`),
      name: `Foot ${side}`,
      role: `foot${side}`,
      imageId: img(`foot${side}`),
      parentId: lower.id,
      pivot: L.legs.footPivot,
      rest: { x: 0, y: L.legs.footRestY },
      bone: L.legs.footBone,
      z: 10,
      slot: L.legs.footSlot,
      visible,
      flipX: side === 'L',
    });
    parts.push(upper, lower, foot);
    chains.push(makeChain(`Leg ${side} IK`, upper, lower, side === 'L' ? 1 : -1));
  }

  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? -1 : 1;
    const front = side === 'R';
    const baseZ = front ? 32 : 12;
    const upper = makePart({
      id: idp(`upperArm${side}`),
      name: `Upper Arm ${side}`,
      role: `upperArm${side}`,
      imageId: img(`upperArm${side}`),
      parentId: torsoId,
      pivot: [0.5, L.arms.upperPivotY],
      rest: {
        x: s * L.arms.upperX,
        y: L.arms.upperY,
        rotation: s * L.arms.upperRot,
      },
      bone: [0, L.arms.upperBoneY],
      z: baseZ,
      slot: L.arms.upperSlot,
      visible,
    });
    const lower = makePart({
      id: idp(`lowerArm${side}`),
      name: `Lower Arm ${side}`,
      role: `lowerArm${side}`,
      imageId: img(`lowerArm${side}`),
      parentId: upper.id,
      pivot: [0.5, L.arms.lowerPivotY],
      rest: { x: 0, y: L.arms.lowerRestY, rotation: s * L.arms.lowerRot },
      bone: [0, L.arms.lowerBoneY],
      z: baseZ + 1,
      slot: L.arms.lowerSlot,
      visible,
    });
    const hand = makePart({
      id: idp(`hand${side}`),
      name: `Hand ${side}`,
      role: `hand${side}`,
      imageId: img(`hand${side}`),
      parentId: lower.id,
      pivot: [0.5, L.arms.handPivotY],
      rest: { x: 0, y: L.arms.handRestY },
      bone: [0, L.arms.handBoneY],
      z: baseZ + 2,
      slot: L.arms.handSlot,
      visible,
    });
    parts.push(upper, lower, hand);
    chains.push(makeChain(`Arm ${side} IK`, upper, lower, side === 'L' ? 1 : -1));
  }
}

/* ------------------------------------------------------------------ */
/* Blank scaffolds                                                     */
/* ------------------------------------------------------------------ */

export function createScaffoldRig(bodyType: BodyType, name = 'Default'): Rig {
  const safeType: BodyType = bodyType === 'southPark' || bodyType === 'objectShow' ? bodyType : 'regular';
  const prefix = uid('rig');
  const torsoId = `${prefix}_torso`;
  const isObject = safeType === 'objectShow';
  const isCutout = safeType === 'southPark';
  const torso = makePart({
    id: torsoId,
    name: isObject ? 'Body' : 'Torso',
    role: 'torso',
    imageId: null,
    parentId: null,
    pivot: [0.5, isObject ? 0.8 : isCutout ? 0.74 : 0.76],
    rest: { x: 0, y: 0 },
    bone: [0, isCutout ? -70 : -90],
    z: 20,
    slot: isObject ? [220, 200] : isCutout ? [150, 160] : [180, 205],
  });
  const parts: RigPart[] = [torso];
  const chains: IKChain[] = [];
  const showLimbs = safeType !== 'objectShow';
  addHumanoidLimbs(parts, chains, torsoId, safeType, showLimbs, `${prefix}_limb`);

  let faceParentId = torsoId;
  let faceOffset = { x: 0, y: -20 };
  let faceScale = isObject ? 0.72 : 1;
  let faceSpread = isObject ? 24 : isCutout ? 34 : 30;
  if (safeType !== 'objectShow') {
    const headId = `${prefix}_head`;
    parts.push(
      makePart({
        id: headId,
        name: 'Head',
        role: 'head',
        imageId: null,
        parentId: torsoId,
        pivot: [0.5, isCutout ? 0.88 : 0.86],
        rest: { x: 0, y: isCutout ? -150 : -128 },
        bone: [0, isCutout ? -110 : -100],
        z: 40,
        slot: isCutout ? [240, 220] : [200, 195],
      }),
    );
    faceParentId = headId;
    faceOffset = { x: 0, y: isCutout ? -56 : -44 };
    faceScale = 1;
  }
  return {
    id: prefix,
    name,
    parts,
    face: faceConfig(faceParentId, faceOffset.x, faceOffset.y, faceScale, faceSpread, emptyVariants(prefix)),
    ikChains: chains,
  };
}

export function scaffoldScaleFor(width: number, height: number): number {
  return Math.round(clamp(Math.min(width, height) / 760, 0.62, 1) * 100) / 100;
}

export function createBlankCharacter(project: Project, name: string, bodyType: BodyType): Character {
  const rig = createScaffoldRig(bodyType, 'Default');
  const { width, height } = project.settings;
  const scale = scaffoldScaleFor(width, height);
  return {
    id: uid('char'),
    name: name.trim() || 'New Character',
    bodyType,
    origin: { x: width * 0.5, y: height * (bodyType === 'objectShow' ? 0.62 : 0.56) },
    scale,
    bodies: [rig],
    activeBodyId: rig.id,
    faceState: defaultFaceState(rig),
  };
}

export function createBlankProject(name: string, bodyType: BodyType, aspect: AspectPreset, customW = 1280, customH = 720): Project {
  const now = nowIso();
  const dims = aspectDimensions(aspect, customW, customH);
  const project: Project = {
    format: 'quickwright-project',
    version: 1,
    app: 'Quickwright 1.2.0',
    id: uid('proj'),
    name: name.trim() || 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    settings: { width: dims.width, height: dims.height, aspect, fps: 30, duration: 8, backgroundColor: '#0f1322' },
    images: {},
    characters: [],
    activeCharacterId: '',
    tracks: [],
    audioAssets: {},
    audioClips: [],
    beatGrid: null,
    beatSnap: false,
    backgrounds: [],
    markers: [],
  };
  const ch = createBlankCharacter(project, 'Character 1', bodyType);
  project.characters = [ch];
  project.activeCharacterId = ch.id;
  return project;
}

/** Display size of a part's artwork: fitted inside the part's slot box, times its art scale. */
export function partArtSize(
  part: Pick<RigPart, 'slotSize' | 'artScale'>,
  image?: { width: number; height: number } | null,
): { w: number; h: number } {
  const slotW = Math.max(1, part.slotSize.w);
  const slotH = Math.max(1, part.slotSize.h);
  if (!image || image.width <= 0 || image.height <= 0) return { w: slotW, h: slotH };
  const artScale = part.artScale && part.artScale > 0 ? part.artScale : 1;
  const fit = Math.min(slotW / image.width, slotH / image.height) * artScale;
  return { w: image.width * fit, h: image.height * fit };
}

/**
 * Convert a rig to another body type while keeping artwork, extra parts and compatible tracks.
 * Parts keep their old ids when the new body type has the same role, so keyframes stay attached.
 */
export function convertRigBodyType(oldRig: Rig, bodyType: BodyType): Rig {
  const scaffold = createScaffoldRig(bodyType, oldRig.name);
  const oldByRole = new Map<PartRole, RigPart>();
  for (const p of oldRig.parts) {
    if (p.role !== 'extra') oldByRole.set(p.role, p);
  }
  const oldRoleById = new Map(oldRig.parts.map((p) => [p.id, p.role]));
  const idMap = new Map<string, string>();
  for (const np of scaffold.parts) {
    const op = oldByRole.get(np.role);
    idMap.set(np.id, op ? op.id : np.id);
  }
  const newPartByRole = new Map<PartRole, RigPart>();
  for (const np of scaffold.parts) newPartByRole.set(np.role, np);
  const torsoId = newPartByRole.get('torso') ? idMap.get(newPartByRole.get('torso')!.id) ?? null : null;
  // Map an old parent id to the new parent id with the same role (or the torso when the role is gone).
  const mapParent = (oldParentId: string | null): string | null => {
    if (!oldParentId) return null;
    const role = oldRoleById.get(oldParentId);
    if (!role) return torsoId;
    const np = newPartByRole.get(role);
    if (!np) return torsoId;
    return idMap.get(np.id) ?? np.id;
  };

  // Existing parts keep their artwork, geometry, pivots, names and draw order.
  const parts: RigPart[] = scaffold.parts.map((np) => {
    const op = oldByRole.get(np.role);
    if (!op) {
      return {
        ...np,
        ...(np.parentId ? { parentId: idMap.get(np.parentId) ?? mapParent(np.parentId) } : { parentId: null }),
      };
    }
    return {
      ...structuredClone(op),
      id: op.id,
      parentId: mapParent(op.parentId),
      // Object Show starts with hidden limbs; every other body type shows the scaffold's parts.
      visible: isLimbRole(np.role) ? np.visible : op.visible,
    };
  });

  // Keep custom extra parts (hats, props, ...) attached to the part they were on, or the torso.
  for (const op of oldRig.parts) {
    if (op.role !== 'extra') continue;
    parts.push({ ...structuredClone(op), parentId: mapParent(op.parentId) ?? torsoId, extra: true });
  }

  const chains: IKChain[] = scaffold.ikChains.map((chain) => {
    const upperPartId = idMap.get(chain.upperPartId) ?? chain.upperPartId;
    const lowerPartId = idMap.get(chain.lowerPartId) ?? chain.lowerPartId;
    const prev = oldRig.ikChains.find((c) => c.upperPartId === upperPartId && c.lowerPartId === lowerPartId);
    return {
      ...chain,
      id: prev?.id ?? chain.id,
      upperPartId,
      lowerPartId,
      enabled: prev?.enabled ?? chain.enabled,
      target: prev ? { ...prev.target } : chain.target,
      bend: prev?.bend ?? chain.bend,
    };
  });

  const faceParentId = scaffold.face.parentPartId ? idMap.get(scaffold.face.parentPartId) ?? null : null;
  const oldFaceHostRole = oldRig.face.parentPartId ? oldRoleById.get(oldRig.face.parentPartId) : undefined;
  const newFaceHostRole = faceParentId ? parts.find((p) => p.id === faceParentId)?.role : undefined;
  const sameHost = Boolean(oldFaceHostRole && oldFaceHostRole === newFaceHostRole);
  return {
    id: oldRig.id,
    name: oldRig.name,
    parts,
    face: {
      ...scaffold.face,
      parentPartId: faceParentId,
      offset: sameHost ? { ...oldRig.face.offset } : scaffold.face.offset,
      scale: sameHost ? oldRig.face.scale : scaffold.face.scale,
      slotOffsets: oldRig.face.slotOffsets
        ? structuredClone(oldRig.face.slotOffsets)
        : scaffold.face.slotOffsets,
      variants: structuredClone(oldRig.face.variants),
    },
    ikChains: chains,
  };
}

/* ------------------------------------------------------------------ */
/* Cloning / rig library helpers                                       */
/* ------------------------------------------------------------------ */

export function cloneRigWithNewIds(rig: Rig, name?: string): Rig {
  const newRigId = uid('rig');
  const cloned: Rig = structuredClone(rig);
  cloned.id = newRigId;
  if (name) cloned.name = name;
  const partMap = new Map<string, string>();
  for (const p of cloned.parts) partMap.set(p.id, uid('part'));
  for (const p of cloned.parts) {
    const old = p.id;
    p.id = partMap.get(old)!;
    if (p.parentId) p.parentId = partMap.get(p.parentId) ?? null;
  }
  for (const chain of cloned.ikChains) {
    chain.id = uid('ik');
    chain.upperPartId = partMap.get(chain.upperPartId) ?? chain.upperPartId;
    chain.lowerPartId = partMap.get(chain.lowerPartId) ?? chain.lowerPartId;
  }
  if (cloned.face.parentPartId) {
    cloned.face.parentPartId = partMap.get(cloned.face.parentPartId) ?? cloned.face.parentPartId;
  }
  for (const slot of FACE_SLOTS) {
    cloned.face.variants[slot] = (cloned.face.variants[slot] ?? []).map((v) => ({ ...v, id: uid('fv') }));
  }
  return cloned;
}

/** Default faceState for a rig, used after cloning. */
export function faceStateForRig(rig: Rig): Record<FaceSlot, string> {
  return defaultFaceState(rig);
}

/** Merge a bundled rig and its images into a project. Re-uses identical image ids. */
export function mergeRigIntoProject(
  project: Project,
  rig: Rig,
  images: Record<string, ImageAsset>,
  characterId: string,
): Rig {
  const cloned = cloneRigWithNewIds(rig);
  // Keep image references valid: add any missing image assets, remapping ids if a conflicting id has different data.
  const idMap = new Map<string, string>();
  for (const [oldId, asset] of Object.entries(images)) {
    const existing = project.images[oldId];
    if (!existing) {
      project.images[oldId] = asset;
      idMap.set(oldId, oldId);
    } else if (existing.dataUrl === asset.dataUrl) {
      idMap.set(oldId, oldId);
    } else {
      const fresh = uid('img');
      project.images[fresh] = { ...asset, id: fresh };
      idMap.set(oldId, fresh);
    }
  }
  for (const p of cloned.parts) {
    if (p.imageId) p.imageId = idMap.get(p.imageId) ?? p.imageId;
  }
  for (const slot of FACE_SLOTS) {
    for (const v of cloned.face.variants[slot]) {
      if (v.imageId) v.imageId = idMap.get(v.imageId) ?? v.imageId;
    }
  }
  return cloned;
}

/** Images referenced by a rig (parts + face variants), bundled for the rig library. */
export function collectRigImages(project: Project, rig: Rig): Record<string, ImageAsset> {
  const out: Record<string, ImageAsset> = {};
  const add = (id: string | null | undefined) => {
    if (id && project.images[id]) out[id] = structuredClone(project.images[id]);
  };
  for (const p of rig.parts) add(p.imageId);
  for (const slot of FACE_SLOTS) {
    for (const v of rig.face.variants[slot] ?? []) add(v.imageId);
  }
  return out;
}

/** Remove tracks for a character when that character is deleted. */
export function pruneCharacterTracks(project: Project, characterId: string): Project['tracks'] {
  return project.tracks.filter((t) => !('characterId' in t) || t.characterId !== characterId);
}

/** Remove tracks targeting parts that no longer exist in a rig (e.g. after body deletion). */
export function pruneRigTracks(project: Project, characterId: string, rig: Rig): Project['tracks'] {
  const partIds = new Set(rig.parts.map((p) => p.id));
  const chainIds = new Set(rig.ikChains.map((c) => c.id));
  return project.tracks.filter((t) => {
    if (t.kind === 'part' && t.characterId === characterId) return partIds.has(t.partId);
    if (t.kind === 'ik' && t.characterId === characterId) return chainIds.has(t.chainId);
    return true;
  });
}

