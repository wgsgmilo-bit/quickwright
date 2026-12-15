/**
 * Project, character and rig factories: the three sample characters, blank scaffolds
 * for each body type, and cloning helpers used by the rig library and body manager.
 */
import type {
  AspectPreset,
  AudioAsset,
  AudioClip,
  BackgroundLayer,
  BeatGrid,
  BodyType,
  Character,
  FaceSlot,
  FaceVariant,
  IKChain,
  ImageAsset,
  Keyframe,
  Marker,
  PartPose,
  PartRest,
  PartRole,
  Project,
  ProjectSettings,
  Rig,
  RigPart,
  RigFace,
  TrackBase,
} from './types';
import { DEFAULT_PART_POSE, FACE_SLOTS, faceHostRole, hasArms } from './types';
import { clamp, DEG, matCompose, matApply, matMul, RAD } from './math';
import { nowIso, uid } from './ids';
import { PIP_IMAGES } from './starterArtPip';
import { NOA_IMAGES } from './starterArtNoa';
import { ORBY_IMAGES } from './starterArtOrby';
import { DEMO_BACKGROUND_IMAGES } from './starterBackgrounds';
import { computePeaksFromSamples, createDemoAudio } from './starterAudio';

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
/* Keyframe helpers                                                    */
/* ------------------------------------------------------------------ */

export function key<T>(time: number, value: T, easing: Keyframe<T>['easing'] = 'easeInOut', extra: Partial<Keyframe<T>> = {}): Keyframe<T> {
  return { id: uid('k'), time, value, easing, ...extra };
}

export function poseKey(time: number, rotation = 0, extra: Partial<PartPose> = {}, easing: Keyframe<PartPose>['easing'] = 'easeInOut'): Keyframe<PartPose> {
  return key(time, { ...DEFAULT_PART_POSE, rotation, ...extra }, easing);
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

function faceConfig(parentPartId: string, offsetX: number, offsetY: number, scale: number, variants: Record<FaceSlot, FaceVariant[]>): RigFace {
  return {
    parentPartId,
    offset: { x: offsetX, y: offsetY },
    scale,
    variants,
  };
}

function defaultFaceState(rig: Rig): Record<FaceSlot, string> {
  return {
    eyes: rig.face.variants.eyes[0]?.id ?? '',
    brows: rig.face.variants.brows[0]?.id ?? '',
    mouth: rig.face.variants.mouth[0]?.id ?? '',
  };
}

function addHumanoidLimbs(parts: RigPart[], chains: IKChain[], torsoId: string, bodyType: BodyType, visible: boolean, prefix: string, imageIds?: Record<string, string>) {
  const img = (k: string) => imageIds?.[k] ?? null;
  const rolesAllowed = bodyType !== 'noArms';
  const addArms = rolesAllowed;
  const idp = (suffix: string) => `${prefix}_${suffix}`;

  // Legs (back layer)
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? -1 : 1;
    const upper = makePart({
      id: idp(`upperLeg${side}`),
      name: `Upper Leg ${side}`,
      role: `upperLeg${side}`,
      imageId: img(`upperLeg${side}`),
      parentId: torsoId,
      pivot: [0.5, bodyType === 'objectShow' ? 0.15 : 0.14],
      rest: { x: s * (bodyType === 'objectShow' ? 40 : 36), y: bodyType === 'objectShow' ? 26 : 4, rotation: s * (bodyType === 'objectShow' ? 8 : 4) },
      bone: [0, bodyType === 'objectShow' ? 60 : 96],
      z: 8,
      slot: bodyType === 'objectShow' ? [50, 80] : [74, 130],
      visible,
    });
    const lower = makePart({
      id: idp(`lowerLeg${side}`),
      name: `Lower Leg ${side}`,
      role: `lowerLeg${side}`,
      imageId: img(`lowerLeg${side}`),
      parentId: upper.id,
      pivot: [0.5, bodyType === 'objectShow' ? 0.13 : 0.12],
      rest: { x: 0, y: bodyType === 'objectShow' ? 60 : 96, rotation: s * (bodyType === 'objectShow' ? 0 : 2) },
      bone: [0, bodyType === 'objectShow' ? 54 : 90],
      z: 9,
      slot: bodyType === 'objectShow' ? [46, 76] : [66, 122],
      visible,
    });
    const foot = makePart({
      id: idp(`foot${side}`),
      name: `Foot ${side}`,
      role: `foot${side}`,
      imageId: img(`foot${side}`),
      parentId: lower.id,
      pivot: [0.38, bodyType === 'objectShow' ? 0.4 : 0.44],
      rest: { x: 0, y: bodyType === 'objectShow' ? 56 : 98 },
      bone: [bodyType === 'objectShow' ? 36 : 46, 6],
      z: 10,
      slot: bodyType === 'objectShow' ? [78, 52] : [98, 62],
      visible,
      flipX: side === 'L',
    });
    parts.push(upper, lower, foot);
    chains.push(makeChain(`Leg ${side} IK`, upper, lower, side === 'L' ? 1 : -1));
  }

  if (addArms) {
    for (const side of ['L', 'R'] as const) {
      const s = side === 'L' ? -1 : 1;
      const front = side === 'R';
      const baseZ = bodyType === 'objectShow' ? (front ? 32 : 12) : front ? 32 : 12;
      const upper = makePart({
        id: idp(`upperArm${side}`),
        name: `Upper Arm ${side}`,
        role: `upperArm${side}`,
        imageId: img(`upperArm${side}`),
        parentId: torsoId,
        pivot: [0.5, bodyType === 'objectShow' ? 0.17 : 0.15],
        rest: {
          x: s * (bodyType === 'objectShow' ? 92 : 76),
          y: bodyType === 'objectShow' ? -38 : -110,
          rotation: s * (bodyType === 'objectShow' ? 42 : 18),
        },
        bone: [0, bodyType === 'objectShow' ? 58 : 88],
        z: baseZ,
        slot: bodyType === 'objectShow' ? [46, 78] : [64, 116],
        visible,
      });
      const lower = makePart({
        id: idp(`lowerArm${side}`),
        name: `Lower Arm ${side}`,
        role: `lowerArm${side}`,
        imageId: img(`lowerArm${side}`),
        parentId: upper.id,
        pivot: [0.5, bodyType === 'objectShow' ? 0.14 : 0.12],
        rest: { x: 0, y: bodyType === 'objectShow' ? 58 : 88, rotation: s * (bodyType === 'objectShow' ? 14 : 6) },
        bone: [0, bodyType === 'objectShow' ? 54 : 84],
        z: baseZ + 1,
        slot: bodyType === 'objectShow' ? [42, 74] : [58, 112],
        visible,
      });
      const hand = makePart({
        id: idp(`hand${side}`),
        name: `Hand ${side}`,
        role: `hand${side}`,
        imageId: img(`hand${side}`),
        parentId: lower.id,
        pivot: [0.5, bodyType === 'objectShow' ? 0.24 : 0.22],
        rest: { x: 0, y: bodyType === 'objectShow' ? 54 : 84 },
        bone: [0, bodyType === 'objectShow' ? 26 : 40],
        z: baseZ + 2,
        slot: bodyType === 'objectShow' ? [54, 54] : [64, 64],
        visible,
      });
      parts.push(upper, lower, hand);
      chains.push(makeChain(`Arm ${side} IK`, upper, lower, side === 'L' ? 1 : -1));
    }
  }
}

/* ------------------------------------------------------------------ */
/* Sample characters                                                   */
/* ------------------------------------------------------------------ */

function pipRig(): Rig {
  const torsoId = 'pip_part_torso';
  const torso = makePart({
    id: torsoId,
    name: 'Torso',
    role: 'torso',
    imageId: 'pip_torso',
    parentId: null,
    pivot: [0.5, 0.86],
    rest: { x: 0, y: 0 },
    bone: [0, -110],
    z: 20,
    slot: [180, 205],
  });
  const parts: RigPart[] = [torso];
  const chains: IKChain[] = [];
  parts.push(
    makePart({
      id: 'pip_part_scarf',
      name: 'Scarf Tail',
      role: 'extra',
      imageId: 'pip_scarf',
      parentId: torsoId,
      pivot: [0.86, 0.36],
      rest: { x: -42, y: -128, rotation: 6 },
      bone: [-90, 16],
      z: 5,
      slot: [165, 96],
      extra: true,
    }),
  );
  addHumanoidLimbs(parts, chains, torsoId, 'regular', true, 'pip_part_arm', {
    upperArmL: 'pip_upper_arm',
    lowerArmL: 'pip_lower_arm',
    handL: 'pip_hand',
    upperArmR: 'pip_upper_arm',
    lowerArmR: 'pip_lower_arm',
    handR: 'pip_hand',
    upperLegL: 'pip_upper_leg',
    lowerLegL: 'pip_lower_leg',
    footL: 'pip_foot',
    upperLegR: 'pip_upper_leg',
    lowerLegR: 'pip_lower_leg',
    footR: 'pip_foot',
  });
  // Rename the generated limb parts to the stable `pip_part_*` ids so sample tracks can reference them.
  const idMap: Record<string, string> = {
    'pip_part_arm_upperArmL': 'pip_part_upperArmL',
    'pip_part_arm_lowerArmL': 'pip_part_lowerArmL',
    'pip_part_arm_handL': 'pip_part_handL',
    'pip_part_arm_upperArmR': 'pip_part_upperArmR',
    'pip_part_arm_lowerArmR': 'pip_part_lowerArmR',
    'pip_part_arm_handR': 'pip_part_handR',
    'pip_part_arm_upperLegL': 'pip_part_upperLegL',
    'pip_part_arm_lowerLegL': 'pip_part_lowerLegL',
    'pip_part_arm_footL': 'pip_part_footL',
    'pip_part_arm_upperLegR': 'pip_part_upperLegR',
    'pip_part_arm_lowerLegR': 'pip_part_lowerLegR',
    'pip_part_arm_footR': 'pip_part_footR',
  };
  remapPartIds(parts, chains, idMap);

  parts.push(
    makePart({
      id: 'pip_part_head',
      name: 'Head',
      role: 'head',
      imageId: 'pip_head',
      parentId: torsoId,
      pivot: [0.5, 0.86],
      rest: { x: 0, y: -128 },
      bone: [0, -120],
      z: 40,
      slot: [210, 205],
    }),
  );

  // Limb placement fine-tuned for Pip's proportions.
  for (const p of parts) {
    if (p.id === 'pip_part_upperArmL' || p.id === 'pip_part_upperArmR') {
      p.rest.x = p.id.endsWith('L') ? -74 : 74;
      p.rest.y = -114;
      p.rest.rotation = p.id.endsWith('L') ? 20 : -20;
      p.bone = { x: 0, y: 82 };
      p.slotSize = { w: 64, h: 116 };
    }
    if (p.id === 'pip_part_upperArmL') p.z = 12;
    if (p.id === 'pip_part_upperArmR') p.z = 32;
    if (p.id === 'pip_part_lowerArmL' || p.id === 'pip_part_lowerArmR') {
      p.rest.y = 82;
      p.rest.rotation = p.id.endsWith('L') ? 8 : -8;
      p.bone = { x: 0, y: 82 };
      p.slotSize = { w: 58, h: 112 };
      p.z = p.id.endsWith('L') ? 13 : 33;
    }
    if (p.id === 'pip_part_handL' || p.id === 'pip_part_handR') {
      p.rest.y = 80;
      p.bone = { x: 0, y: 40 };
      p.slotSize = { w: 66, h: 68 };
      p.z = p.id.endsWith('L') ? 14 : 34;
    }
    if (p.id.startsWith('pip_part_upperLeg')) {
      p.rest.x = p.id.endsWith('L') ? -36 : 36;
      p.rest.y = 4;
      p.rest.rotation = p.id.endsWith('L') ? 4 : -4;
      p.bone = { x: 0, y: 96 };
      p.slotSize = { w: 74, h: 130 };
    }
    if (p.id === 'pip_part_lowerLegL' || p.id === 'pip_part_lowerLegR') {
      p.rest.y = 96;
      p.rest.rotation = p.id.endsWith('L') ? -2 : 2;
      p.bone = { x: 0, y: 90 };
      p.slotSize = { w: 66, h: 122 };
    }
    if (p.id === 'pip_part_footL' || p.id === 'pip_part_footR') {
      p.rest.y = 98;
      p.bone = { x: 46, y: 6 };
      p.slotSize = { w: 98, h: 62 };
    }
  }
  // Recompute IK defaults after moving the parts.
  for (const chain of chains) {
    const u = parts.find((p) => p.id === chain.upperPartId);
    const l = parts.find((p) => p.id === chain.lowerPartId);
    if (u && l) chain.target = defaultIKTarget(u, l);
  }

  const variants: Record<FaceSlot, FaceVariant[]> = {
    eyes: [
      { id: 'pip_eyes_open_v', name: 'Open', imageId: 'pip_eyes_open' },
      { id: 'pip_eyes_closed_v', name: 'Closed', imageId: 'pip_eyes_closed' },
      { id: 'pip_eyes_wide_v', name: 'Wide', imageId: 'pip_eyes_wide' },
      { id: 'pip_eyes_happy_v', name: 'Happy', imageId: 'pip_eyes_happy' },
    ],
    brows: [
      { id: 'pip_brows_neutral_v', name: 'Neutral', imageId: 'pip_brows_neutral' },
      { id: 'pip_brows_raised_v', name: 'Raised', imageId: 'pip_brows_raised' },
      { id: 'pip_brows_serious_v', name: 'Serious', imageId: 'pip_brows_serious' },
    ],
    mouth: [
      { id: 'pip_mouth_smile_v', name: 'Smile', imageId: 'pip_mouth_smile' },
      { id: 'pip_mouth_open_v', name: 'Open', imageId: 'pip_mouth_open' },
      { id: 'pip_mouth_oh_v', name: 'Oh', imageId: 'pip_mouth_oh' },
      { id: 'pip_mouth_neutral_v', name: 'Neutral', imageId: 'pip_mouth_neutral' },
    ],
  };
  return { id: 'pip_rig_default', name: 'Default', parts, face: faceConfig('pip_part_head', 0, -52, 1, variants), ikChains: chains };
}

function remapPartIds(parts: RigPart[], chains: IKChain[], map: Record<string, string>) {
  const set = new Set(Object.keys(map));
  for (const p of parts) {
    if (p.parentId && set.has(p.parentId)) p.parentId = map[p.parentId];
    if (set.has(p.id)) p.id = map[p.id];
  }
  for (const c of chains) {
    if (set.has(c.upperPartId)) c.upperPartId = map[c.upperPartId];
    if (set.has(c.lowerPartId)) c.lowerPartId = map[c.lowerPartId];
  }
}

export function makePipCharacter(): Character {
  const rig = pipRig();
  return {
    id: 'char_pip',
    name: 'Pip',
    bodyType: 'regular',
    origin: { x: 344, y: 444 },
    scale: 0.72,
    bodies: [rig],
    activeBodyId: rig.id,
    faceState: { eyes: 'pip_eyes_open_v', brows: 'pip_brows_neutral_v', mouth: 'pip_mouth_smile_v' },
  };
}

function noaRig(): Rig {
  const torsoId = 'noa_part_torso';
  const torso = makePart({
    id: torsoId,
    name: 'Poncho',
    role: 'torso',
    imageId: 'noa_torso',
    parentId: null,
    pivot: [0.5, 0.8],
    rest: { x: 0, y: 0 },
    bone: [0, -100],
    z: 20,
    slot: [170, 156],
  });
  const parts: RigPart[] = [
    torso,
    makePart({
      id: 'noa_part_scarf',
      name: 'Scarf Tail',
      role: 'extra',
      imageId: 'noa_scarf',
      parentId: torsoId,
      pivot: [0.86, 0.36],
      rest: { x: -32, y: -118, rotation: 8 },
      bone: [-90, 16],
      z: 5,
      slot: [165, 96],
      extra: true,
    }),
  ];
  const chains: IKChain[] = [];
  addHumanoidLimbs(parts, chains, torsoId, 'noArms', true, 'noa_part_limb', {
    upperLegL: 'noa_upper_leg',
    lowerLegL: 'noa_lower_leg',
    footL: 'noa_foot',
    upperLegR: 'noa_upper_leg',
    lowerLegR: 'noa_lower_leg',
    footR: 'noa_foot',
  });
  remapPartIds(parts, chains, {
    'noa_part_limb_upperLegL': 'noa_part_upperLegL',
    'noa_part_limb_lowerLegL': 'noa_part_lowerLegL',
    'noa_part_limb_footL': 'noa_part_footL',
    'noa_part_limb_upperLegR': 'noa_part_upperLegR',
    'noa_part_limb_lowerLegR': 'noa_part_lowerLegR',
    'noa_part_limb_footR': 'noa_part_footR',
  });
  for (const p of parts) {
    if (p.id === 'noa_part_upperLegL' || p.id === 'noa_part_upperLegR') {
      p.rest.x = p.id.endsWith('L') ? -34 : 34;
      p.rest.y = 18;
      p.rest.rotation = p.id.endsWith('L') ? 8 : -8;
      p.bone = { x: 0, y: 82 };
      p.slotSize = { w: 64, h: 116 };
    }
    if (p.id === 'noa_part_lowerLegL' || p.id === 'noa_part_lowerLegR') {
      p.rest.y = 82;
      p.rest.rotation = p.id.endsWith('L') ? 14 : -14;
      p.bone = { x: 0, y: 74 };
      p.slotSize = { w: 58, h: 104 };
    }
    if (p.id === 'noa_part_footL' || p.id === 'noa_part_footR') {
      p.rest.y = 78;
      p.bone = { x: 44, y: 6 };
      p.slotSize = { w: 96, h: 62 };
    }
  }
  for (const chain of chains) {
    const u = parts.find((p) => p.id === chain.upperPartId);
    const l = parts.find((p) => p.id === chain.lowerPartId);
    if (u && l) chain.target = defaultIKTarget(u, l);
  }
  parts.push(
    makePart({
      id: 'noa_part_head',
      name: 'Head',
      role: 'head',
      imageId: 'noa_head',
      parentId: torsoId,
      pivot: [0.5, 0.86],
      rest: { x: 0, y: -112 },
      bone: [0, -110],
      z: 40,
      slot: [200, 195],
    }),
  );
  const variants: Record<FaceSlot, FaceVariant[]> = {
    eyes: [
      { id: 'noa_eyes_open_v', name: 'Open', imageId: 'noa_eyes_open' },
      { id: 'noa_eyes_closed_v', name: 'Closed', imageId: 'noa_eyes_closed' },
      { id: 'noa_eyes_wide_v', name: 'Wide', imageId: 'noa_eyes_wide' },
      { id: 'noa_eyes_happy_v', name: 'Happy', imageId: 'noa_eyes_happy' },
    ],
    brows: [
      { id: 'noa_brows_neutral_v', name: 'Neutral', imageId: 'noa_brows_neutral' },
      { id: 'noa_brows_raised_v', name: 'Raised', imageId: 'noa_brows_raised' },
      { id: 'noa_brows_serious_v', name: 'Serious', imageId: 'noa_brows_serious' },
    ],
    mouth: [
      { id: 'noa_mouth_smile_v', name: 'Smile', imageId: 'noa_mouth_smile' },
      { id: 'noa_mouth_open_v', name: 'Open', imageId: 'noa_mouth_open' },
      { id: 'noa_mouth_oh_v', name: 'Oh', imageId: 'noa_mouth_oh' },
      { id: 'noa_mouth_neutral_v', name: 'Neutral', imageId: 'noa_mouth_neutral' },
    ],
  };
  return { id: 'noa_rig_default', name: 'Default', parts, face: faceConfig('noa_part_head', 0, -43, 1, variants), ikChains: chains };
}

export function makeNoaCharacter(): Character {
  const rig = noaRig();
  return {
    id: 'char_noa',
    name: 'Noa',
    bodyType: 'noArms',
    origin: { x: 648, y: 420 },
    scale: 0.72,
    bodies: [rig],
    activeBodyId: rig.id,
    faceState: { eyes: 'noa_eyes_open_v', brows: 'noa_brows_neutral_v', mouth: 'noa_mouth_smile_v' },
  };
}

function orbyVariants(): Record<FaceSlot, FaceVariant[]> {
  return {
    eyes: [
      { id: 'orby_eyes_open_v', name: 'Open', imageId: 'orby_eyes_open' },
      { id: 'orby_eyes_closed_v', name: 'Closed', imageId: 'orby_eyes_closed' },
      { id: 'orby_eyes_wide_v', name: 'Wide', imageId: 'orby_eyes_wide' },
      { id: 'orby_eyes_happy_v', name: 'Happy', imageId: 'orby_eyes_happy' },
    ],
    brows: [
      { id: 'orby_brows_neutral_v', name: 'Neutral', imageId: 'orby_brows_neutral' },
      { id: 'orby_brows_raised_v', name: 'Raised', imageId: 'orby_brows_raised' },
      { id: 'orby_brows_serious_v', name: 'Serious', imageId: 'orby_brows_serious' },
    ],
    mouth: [
      { id: 'orby_mouth_smile_v', name: 'Smile', imageId: 'orby_mouth_smile' },
      { id: 'orby_mouth_open_v', name: 'Open', imageId: 'orby_mouth_open' },
      { id: 'orby_mouth_oh_v', name: 'Oh', imageId: 'orby_mouth_oh' },
      { id: 'orby_mouth_neutral_v', name: 'Neutral', imageId: 'orby_mouth_neutral' },
    ],
  };
}

function orbyBodyRig(id: string, name: string, prefix: string, imageId: string, slotH: number, pivotY: number): Rig {
  const bodyId = `${prefix}_part_body`;
  const body = makePart({
    id: bodyId,
    name: 'Body',
    role: 'torso',
    imageId,
    parentId: null,
    pivot: [0.5, pivotY],
    rest: { x: 0, y: 0 },
    bone: [0, -90],
    z: 20,
    slot: [230, slotH],
  });
  const parts: RigPart[] = [body];
  const chains: IKChain[] = [];
  addHumanoidLimbs(parts, chains, bodyId, 'objectShow', true, `${prefix}_part_limb`, {
    upperArmL: 'orby_upper_arm',
    lowerArmL: 'orby_lower_arm',
    handL: 'orby_hand',
    upperArmR: 'orby_upper_arm',
    lowerArmR: 'orby_lower_arm',
    handR: 'orby_hand',
    upperLegL: 'orby_upper_leg',
    lowerLegL: 'orby_lower_leg',
    footL: 'orby_foot',
    upperLegR: 'orby_upper_leg',
    lowerLegR: 'orby_lower_leg',
    footR: 'orby_foot',
  });
  const map: Record<string, string> = {};
  for (const side of ['L', 'R']) {
    for (const k of ['upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot']) {
      map[`${prefix}_part_limb_${k}${side}`] = `${prefix}_part_${k}${side}`;
    }
  }
  remapPartIds(parts, chains, map);
  for (const p of parts) {
    if (p.role === 'upperArmL' || p.role === 'upperArmR') {
      p.rest = { x: p.role.endsWith('L') ? -92 : 92, y: -38, rotation: p.role.endsWith('L') ? 42 : -42, scaleX: 1, scaleY: 1, opacity: 1 };
      p.z = p.role.endsWith('L') ? 12 : 32;
    }
    if (p.role === 'lowerArmL' || p.role === 'lowerArmR') {
      p.rest = { x: 0, y: 58, rotation: p.role.endsWith('L') ? 16 : -16, scaleX: 1, scaleY: 1, opacity: 1 };
      p.z = p.role.endsWith('L') ? 13 : 33;
    }
    if (p.role === 'handL' || p.role === 'handR') {
      p.rest = { x: 0, y: 54, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 };
      p.z = p.role.endsWith('L') ? 14 : 34;
    }
    if (p.role === 'upperLegL' || p.role === 'upperLegR') {
      p.rest = { x: p.role.endsWith('L') ? -40 : 40, y: 26, rotation: p.role.endsWith('L') ? 8 : -8, scaleX: 1, scaleY: 1, opacity: 1 };
    }
    if (p.role === 'lowerLegL' || p.role === 'lowerLegR') {
      p.rest = { x: 0, y: 60, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 };
    }
    if (p.role === 'footL' || p.role === 'footR') {
      p.rest = { x: 0, y: 56, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 };
    }
  }
  for (const chain of chains) {
    const u = parts.find((p) => p.id === chain.upperPartId);
    const l = parts.find((p) => p.id === chain.lowerPartId);
    if (u && l) chain.target = defaultIKTarget(u, l);
  }
  return {
    id,
    name,
    parts,
    face: faceConfig(bodyId, 0, -18, 0.64, orbyVariants()),
    ikChains: chains,
  };
}

export function makeOrbyCharacter(): Character {
  const closed = orbyBodyRig('orby_rig_closed', 'Closed', 'orby_closed', 'orby_body_closed', 195, 0.8);
  const open = orbyBodyRig('orby_rig_open', 'Open', 'orby_open', 'orby_body_open', 236, 195 / 236);
  return {
    id: 'char_orby',
    name: 'Orby',
    bodyType: 'objectShow',
    origin: { x: 934, y: 456 },
    scale: 0.86,
    bodies: [closed, open],
    activeBodyId: closed.id,
    faceState: { eyes: 'orby_eyes_open_v', brows: 'orby_brows_neutral_v', mouth: 'orby_mouth_smile_v' },
  };
}

/* ------------------------------------------------------------------ */
/* Sample timeline                                                     */
/* ------------------------------------------------------------------ */

function buildStarterTracks(): Project['tracks'] {
  const tracks: Project['tracks'] = [];

  // Pip waves with the right arm (viewer's right) between 0.5s and 4.2s.
  tracks.push({
    id: 'track_pip_upperArmR',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_upperArmR',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(0.5, -128, { y: 2 }, 'easeInOut'),
      poseKey(3.4, -128, { y: 2, x: 6 }, 'easeInOut'),
      poseKey(4.2, 0, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_lowerArmR',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_lowerArmR',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(0.55, -34, {}, 'easeInOut'),
      poseKey(1.1, 16, {}, 'easeInOut'),
      poseKey(1.65, -34, {}, 'easeInOut'),
      poseKey(2.2, 16, {}, 'easeInOut'),
      poseKey(2.75, -34, {}, 'easeInOut'),
      poseKey(3.3, 10, {}, 'easeInOut'),
      poseKey(3.8, 0, {}, 'easeInOut'),
      poseKey(4.2, 0, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_handR',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_handR',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(0.7, -16, {}, 'easeInOut'),
      poseKey(1.25, 16, {}, 'easeInOut'),
      poseKey(1.8, -16, {}, 'easeInOut'),
      poseKey(2.35, 16, {}, 'easeInOut'),
      poseKey(2.9, -16, {}, 'easeInOut'),
      poseKey(3.45, 8, {}, 'easeInOut'),
      poseKey(3.95, 0, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_head',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_head',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(1.0, 4.5, {}, 'easeInOut'),
      poseKey(2.0, -4.5, {}, 'easeInOut'),
      poseKey(3.0, 4.5, {}, 'easeInOut'),
      poseKey(4.2, 0, {}, 'easeInOut'),
      poseKey(5.25, 5, {}, 'easeInOut'),
      poseKey(6.0, 0, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_torso',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_torso',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(1.0, 0, { y: -5 }, 'easeInOut'),
      poseKey(2.0, 0, { y: 0 }, 'easeInOut'),
      poseKey(3.0, 0, { y: -5 }, 'easeInOut'),
      poseKey(4.0, 0, { y: 0 }, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_scarf',
    kind: 'part',
    characterId: 'char_pip',
    partId: 'pip_part_scarf',
    keys: [
      poseKey(0, -4, {}, 'easeInOut'),
      poseKey(0.8, 8, {}, 'easeInOut'),
      poseKey(1.6, -4, {}, 'easeInOut'),
      poseKey(2.4, 8, {}, 'easeInOut'),
      poseKey(3.2, -4, {}, 'easeInOut'),
      poseKey(4.0, 8, {}, 'easeInOut'),
      poseKey(4.8, -4, {}, 'easeInOut'),
      poseKey(5.6, 6, {}, 'easeInOut'),
      poseKey(6.0, -4, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_pip_face_mouth',
    kind: 'face',
    characterId: 'char_pip',
    slot: 'mouth',
    keys: [
      key(0, 'pip_mouth_smile_v', 'step'),
      key(0.55, 'pip_mouth_open_v', 'step'),
      key(1.45, 'pip_mouth_smile_v', 'step'),
      key(3.7, 'pip_mouth_smile_v', 'step'),
      key(5.2, 'pip_mouth_open_v', 'step'),
      key(5.9, 'pip_mouth_smile_v', 'step'),
    ],
  });
  tracks.push({
    id: 'track_pip_face_eyes',
    kind: 'face',
    characterId: 'char_pip',
    slot: 'eyes',
    keys: [
      key(0, 'pip_eyes_open_v', 'step'),
      key(2.6, 'pip_eyes_closed_v', 'step'),
      key(2.82, 'pip_eyes_open_v', 'step'),
      key(5.35, 'pip_eyes_closed_v', 'step'),
      key(5.58, 'pip_eyes_open_v', 'step'),
    ],
  });

  // Noa floats, sways and changes expression.
  const floatKeys: Keyframe<PartPose>[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i * 0.5;
    floatKeys.push(poseKey(t, 0, { y: i % 2 === 0 ? 0 : -16, x: i % 4 === 0 ? 0 : i % 4 === 1 ? 5 : i % 4 === 2 ? 0 : -5 }, 'easeInOut'));
  }
  tracks.push({ id: 'track_noa_torso', kind: 'part', characterId: 'char_noa', partId: 'noa_part_torso', keys: floatKeys });
  tracks.push({
    id: 'track_noa_head',
    kind: 'part',
    characterId: 'char_noa',
    partId: 'noa_part_head',
    keys: [
      poseKey(0, 0, {}, 'easeInOut'),
      poseKey(1.5, -4, {}, 'easeInOut'),
      poseKey(3.0, 4, {}, 'easeInOut'),
      poseKey(4.5, -4, {}, 'easeInOut'),
      poseKey(6.0, 0, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_noa_scarf',
    kind: 'part',
    characterId: 'char_noa',
    partId: 'noa_part_scarf',
    keys: [
      poseKey(0, -6, {}, 'easeInOut'),
      poseKey(0.5, 8, {}, 'easeInOut'),
      poseKey(1.0, -6, {}, 'easeInOut'),
      poseKey(1.5, 8, {}, 'easeInOut'),
      poseKey(2.0, -6, {}, 'easeInOut'),
      poseKey(2.5, 8, {}, 'easeInOut'),
      poseKey(3.0, -6, {}, 'easeInOut'),
      poseKey(3.5, 8, {}, 'easeInOut'),
      poseKey(4.0, -6, {}, 'easeInOut'),
      poseKey(4.5, 8, {}, 'easeInOut'),
      poseKey(5.0, -6, {}, 'easeInOut'),
      poseKey(5.5, 8, {}, 'easeInOut'),
      poseKey(6.0, -6, {}, 'easeInOut'),
    ],
  });
  tracks.push({
    id: 'track_noa_eyes',
    kind: 'face',
    characterId: 'char_noa',
    slot: 'eyes',
    keys: [
      key(0, 'noa_eyes_open_v', 'step'),
      key(2.15, 'noa_eyes_closed_v', 'step'),
      key(2.4, 'noa_eyes_open_v', 'step'),
      key(4.5, 'noa_eyes_happy_v', 'step'),
      key(5.1, 'noa_eyes_open_v', 'step'),
    ],
  });
  tracks.push({
    id: 'track_noa_brows',
    kind: 'face',
    characterId: 'char_noa',
    slot: 'brows',
    keys: [
      key(0, 'noa_brows_neutral_v', 'step'),
      key(1.5, 'noa_brows_raised_v', 'step'),
      key(3.2, 'noa_brows_neutral_v', 'step'),
      key(4.5, 'noa_brows_raised_v', 'step'),
      key(5.4, 'noa_brows_neutral_v', 'step'),
    ],
  });
  tracks.push({
    id: 'track_noa_mouth',
    kind: 'face',
    characterId: 'char_noa',
    slot: 'mouth',
    keys: [
      key(0, 'noa_mouth_smile_v', 'step'),
      key(1.5, 'noa_mouth_open_v', 'step'),
      key(2.6, 'noa_mouth_smile_v', 'step'),
      key(3.9, 'noa_mouth_oh_v', 'step'),
      key(4.5, 'noa_mouth_open_v', 'step'),
      key(5.25, 'noa_mouth_smile_v', 'step'),
    ],
  });

  // Orby swaps between Closed and Open bodies and changes face shapes.
  tracks.push({
    id: 'track_orby_body',
    kind: 'body',
    characterId: 'char_orby',
    keys: [
      key(0, 'orby_rig_closed', 'step'),
      key(2.0, 'orby_rig_open', 'step'),
      key(4.6, 'orby_rig_closed', 'step'),
    ],
  });
  tracks.push({
    id: 'track_orby_eyes',
    kind: 'face',
    characterId: 'char_orby',
    slot: 'eyes',
    keys: [
      key(0, 'orby_eyes_open_v', 'step'),
      key(0.9, 'orby_eyes_closed_v', 'step'),
      key(1.1, 'orby_eyes_open_v', 'step'),
      key(2.0, 'orby_eyes_wide_v', 'step'),
      key(2.45, 'orby_eyes_happy_v', 'step'),
      key(3.2, 'orby_eyes_closed_v', 'step'),
      key(3.45, 'orby_eyes_open_v', 'step'),
      key(4.9, 'orby_eyes_closed_v', 'step'),
      key(5.2, 'orby_eyes_open_v', 'step'),
    ],
  });
  tracks.push({
    id: 'track_orby_brows',
    kind: 'face',
    characterId: 'char_orby',
    slot: 'brows',
    keys: [
      key(0, 'orby_brows_neutral_v', 'step'),
      key(2.0, 'orby_brows_raised_v', 'step'),
      key(3.7, 'orby_brows_neutral_v', 'step'),
      key(4.5, 'orby_brows_raised_v', 'step'),
      key(5.1, 'orby_brows_serious_v', 'step'),
      key(5.5, 'orby_brows_neutral_v', 'step'),
    ],
  });
  tracks.push({
    id: 'track_orby_mouth',
    kind: 'face',
    characterId: 'char_orby',
    slot: 'mouth',
    keys: [
      key(0, 'orby_mouth_smile_v', 'step'),
      key(2.0, 'orby_mouth_open_v', 'step'),
      key(3.1, 'orby_mouth_smile_v', 'step'),
      key(4.5, 'orby_mouth_oh_v', 'step'),
      key(5.15, 'orby_mouth_smile_v', 'step'),
    ],
  });

  // Gentle camera move.
  tracks.push({
    id: 'track_camera',
    kind: 'camera',
    keys: [
      key(0, { x: 0, y: 0, zoom: 1 }, 'easeInOut'),
      key(1.5, { x: 0, y: 5, zoom: 1.022 }, 'easeInOut'),
      key(3.2, { x: -12, y: 0, zoom: 1.034 }, 'easeInOut'),
      key(4.8, { x: 8, y: 2, zoom: 1.018 }, 'easeInOut'),
      key(6.0, { x: 0, y: 0, zoom: 1 }, 'easeInOut'),
    ],
  });

  return tracks;
}

export function buildStarterProject(): Project {
  const now = nowIso();
  const pip = makePipCharacter();
  const noa = makeNoaCharacter();
  const orby = makeOrbyCharacter();
  const audio = createDemoAudio();
  const images: Record<string, ImageAsset> = {
    ...PIP_IMAGES,
    ...NOA_IMAGES,
    ...ORBY_IMAGES,
    ...DEMO_BACKGROUND_IMAGES,
  };
  const backgrounds: BackgroundLayer[] = [
    { id: 'layer_sky', name: 'Aurora Night Sky', imageId: 'bg_sky', visible: true, opacity: 1, x: 0, y: 0, scale: 1, parallax: 0.12, fit: 'cover' },
    { id: 'layer_hills', name: 'Neon Hills & Grid', imageId: 'bg_hills', visible: true, opacity: 1, x: 0, y: 0, scale: 1, parallax: 0.48, fit: 'cover' },
    { id: 'layer_sparkles', name: 'Floating Sparkles', imageId: 'bg_sparkles', visible: true, opacity: 0.9, x: 0, y: 0, scale: 1.02, parallax: 1.15, fit: 'cover' },
  ];
  const markers: Marker[] = [
    { id: 'marker_wave', time: 0.5, label: 'Wave', color: '#c8ff4d' },
    { id: 'marker_open', time: 2.0, label: 'Open!', color: '#ff6bcb' },
    { id: 'marker_close', time: 4.6, label: 'Close', color: '#57e6ff' },
  ];
  return {
    format: 'quickwright-project',
    version: 1,
    app: 'Quickwright 1.0.0',
    id: uid('proj'),
    name: 'Welcome to Quickwright',
    createdAt: now,
    updatedAt: now,
    settings: { width: 1280, height: 720, aspect: '16:9', fps: 30, duration: 6, backgroundColor: '#10142b' },
    images,
    characters: [pip, noa, orby],
    activeCharacterId: pip.id,
    tracks: buildStarterTracks(),
    audioAssets: { [audio.asset.id]: audio.asset },
    audioClips: [audio.clip],
    beatGrid: audio.beatGrid,
    beatSnap: false,
    backgrounds,
    markers,
    tutorialDone: false,
  };
}

/* ------------------------------------------------------------------ */
/* Blank scaffolds                                                     */
/* ------------------------------------------------------------------ */

export function createScaffoldRig(bodyType: BodyType, name = 'Default'): Rig {
  const prefix = uid('rig');
  const torsoId = `${prefix}_torso`;
  const torsoName = bodyType === 'objectShow' ? 'Body' : 'Torso';
  const torso = makePart({
    id: torsoId,
    name: torsoName,
    role: 'torso',
    imageId: null,
    parentId: null,
    pivot: [0.5, bodyType === 'objectShow' ? 0.8 : 0.76],
    rest: { x: 0, y: 0 },
    bone: [0, -90],
    z: 20,
    slot: bodyType === 'objectShow' ? [220, 200] : [180, 205],
  });
  const parts: RigPart[] = [torso];
  const chains: IKChain[] = [];
  const showLimbs = bodyType !== 'objectShow';
  addHumanoidLimbs(parts, chains, torsoId, bodyType, showLimbs, `${prefix}_limb`);

  let faceParentId = torsoId;
  let faceOffset = { x: 0, y: -20 };
  let faceScale = bodyType === 'objectShow' ? 0.72 : 1;
  if (bodyType !== 'objectShow') {
    const headId = `${prefix}_head`;
    parts.push(
      makePart({
        id: headId,
        name: 'Head',
        role: 'head',
        imageId: null,
        parentId: torsoId,
        pivot: [0.5, 0.86],
        rest: { x: 0, y: -128 },
        bone: [0, -100],
        z: 40,
        slot: [200, 195],
      }),
    );
    faceParentId = headId;
    faceOffset = { x: 0, y: -44 };
    faceScale = 1;
  }
  return {
    id: prefix,
    name,
    parts,
    face: faceConfig(faceParentId, faceOffset.x, faceOffset.y, faceScale, emptyVariants(prefix)),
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
    app: 'Quickwright 1.0.0',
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
    tutorialDone: true,
  };
  const ch = createBlankCharacter(project, 'Character 1', bodyType);
  project.characters = [ch];
  project.activeCharacterId = ch.id;
  return project;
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

export { computePeaksFromSamples };
export type { AudioAsset, AudioClip, BeatGrid, TrackBase };
