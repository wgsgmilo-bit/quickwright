/**
 * Quickwright data model.
 *
 * Everything the user makes lives inside one `Project` object. A project is saved as a
 * single `.qwr` file (JSON) with images and audio embedded as data URLs, so a project
 * opens the same way on Windows, Linux and Android.
 */

export type BodyType = 'regular' | 'southPark' | 'objectShow';

export type PartRole =
  | 'torso'
  | 'head'
  | 'upperArmL'
  | 'lowerArmL'
  | 'handL'
  | 'upperArmR'
  | 'lowerArmR'
  | 'handR'
  | 'upperLegL'
  | 'lowerLegL'
  | 'footL'
  | 'upperLegR'
  | 'lowerLegR'
  | 'footR'
  | 'extra';

export type FaceSlot = 'eyes' | 'brows' | 'mouth';
export const FACE_SLOTS: FaceSlot[] = ['eyes', 'brows', 'mouth'];

export interface Vec2 {
  x: number;
  y: number;
}

/** A simple 2D affine matrix: x' = a*x + c*y + e, y' = b*x + d*y + f. */
export type Mat2D = [number, number, number, number, number, number];

export interface ImageAsset {
  id: string;
  name: string;
  mime: string;
  /** PNG, JPEG, WebP or SVG data URL. */
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  createdAt: string;
}

export interface PartRest {
  /** Pivot position relative to the parent pivot (rig-local pixels). */
  x: number;
  y: number;
  /** Rotation in degrees. */
  rotation: number;
  scaleX: number;
  scaleY: number;
  /** Base opacity 0..1, multiplied by the animated opacity. */
  opacity: number;
}

export interface RotationLimit {
  /** Degrees, relative to the part's rest rotation. */
  min: number;
  max: number;
}

export interface RigPart {
  id: string;
  name: string;
  role: PartRole;
  imageId: string | null;
  parentId: string | null;
  /** Normalised anchor inside the image (0..1). */
  pivot: Vec2;
  rest: PartRest;
  /** Bone / limb vector from the pivot in local image pixels. Used for IK and rig view. */
  bone: Vec2;
  /** Draw order inside the rig; higher draws in front. */
  z: number;
  visible: boolean;
  /** Empty string means no tint, otherwise #rrggbb. */
  tint: string;
  flipX: boolean;
  rotationLimit: RotationLimit | null;
  /** Placeholder size used before an image is assigned, and the box that artwork fits into. */
  slotSize: { w: number; h: number };
  /** Artwork size multiplier inside the slot (1 = fit to slot). */
  artScale?: number;
  /** Marks extra parts the user added. */
  extra?: boolean;
}

export interface FaceVariant {
  id: string;
  name: string;
  imageId: string | null;
}

export interface RigFace {
  /** Part the face is attached to (head on humanoids, body on object-show rigs). */
  parentPartId: string | null;
  /** Offset in the parent part's local pixel space, from its pivot. */
  offset: Vec2;
  scale: number;
  variants: Record<FaceSlot, FaceVariant[]>;
  /** Extra offset per face slot, so brows, eyes and mouth sit on separate rows. */
  slotOffsets?: Record<FaceSlot, Vec2>;
}

/** Default per-slot offsets below/above the face anchor (brows on top, mouth at the bottom). */
export const DEFAULT_FACE_SLOT_OFFSETS: Record<FaceSlot, Vec2> = {
  brows: { x: 0, y: -30 },
  eyes: { x: 0, y: 0 },
  mouth: { x: 0, y: 30 },
};

export function faceSlotOffset(face: Pick<RigFace, 'slotOffsets'>, slot: FaceSlot): Vec2 {
  const own = face.slotOffsets?.[slot];
  const fallback = DEFAULT_FACE_SLOT_OFFSETS[slot];
  return {
    x: Number.isFinite(own?.x) ? (own!.x as number) : fallback.x,
    y: Number.isFinite(own?.y) ? (own!.y as number) : fallback.y,
  };
}

export interface IKChain {
  id: string;
  name: string;
  upperPartId: string;
  lowerPartId: string;
  enabled: boolean;
  /** Target in rig-local coordinates. */
  target: Vec2;
  /** Elbow / knee direction: 1 or -1. */
  bend: 1 | -1;
}

/** A rig is one named body of a character. */
export interface Rig {
  id: string;
  name: string;
  parts: RigPart[];
  face: RigFace;
  ikChains: IKChain[];
}

export interface Character {
  id: string;
  name: string;
  bodyType: BodyType;
  /** Stage position of the rig root (0,0). */
  origin: Vec2;
  scale: number;
  bodies: Rig[];
  activeBodyId: string;
  /** Default face variants when no face keyframe is active. */
  faceState: Record<FaceSlot, string>;
}

export interface BackgroundLayer {
  id: string;
  name: string;
  imageId: string;
  visible: boolean;
  opacity: number;
  x: number;
  y: number;
  /** Extra scale multiplier on top of the fit-to-stage size. */
  scale: number;
  /** 0 = stays fixed while the camera moves, 1 = moves fully with the camera. */
  parallax: number;
  fit: 'cover' | 'contain' | 'stretch';
  locked?: boolean;
}

export type EasingType =
  | 'linear'
  | 'ease'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'bounce'
  | 'elastic'
  | 'back'
  | 'bezier'
  | 'step';

export type BezierTuple = [number, number, number, number];

export interface Keyframe<T> {
  id: string;
  time: number;
  value: T;
  easing: EasingType;
  bezier?: BezierTuple;
}

export interface PartPose {
  /** Translation offsets from the rest position, in parent pixels. */
  x: number;
  y: number;
  /** Rotation delta from the rest rotation, in degrees. */
  rotation: number;
  /** Scale multipliers applied on top of the rest scale. */
  scaleX: number;
  scaleY: number;
  /** Opacity multiplier applied on top of rest opacity. */
  opacity: number;
}

export interface CameraPose {
  x: number;
  y: number;
  zoom: number;
}

export interface TrackBase {
  id: string;
  keys: Keyframe<unknown>[];
}

export interface PartTrack extends TrackBase {
  kind: 'part';
  characterId: string;
  partId: string;
  keys: Keyframe<PartPose>[];
}

export interface FaceTrack extends TrackBase {
  kind: 'face';
  characterId: string;
  slot: FaceSlot;
  keys: Keyframe<string>[];
}

export interface BodyTrack extends TrackBase {
  kind: 'body';
  characterId: string;
  keys: Keyframe<string>[];
}

export interface IKTrack extends TrackBase {
  kind: 'ik';
  characterId: string;
  chainId: string;
  keys: Keyframe<Vec2>[];
}

export interface CameraTrack extends TrackBase {
  kind: 'camera';
  keys: Keyframe<CameraPose>[];
}

export type AnyTrack = PartTrack | FaceTrack | BodyTrack | IKTrack | CameraTrack;

export interface AudioAsset {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
  duration: number;
  sampleRate: number;
  channels: number;
  /** Normalised 0..1 waveform peaks (mono) for timeline drawing. */
  peaks: number[];
  bytes: number;
}

export interface AudioClip {
  id: string;
  assetId: string;
  name: string;
  /** Timeline start in seconds. */
  start: number;
  /** Source trim from the start of the asset, in seconds. */
  trimStart: number;
  /** Source trim from the end of the asset, in seconds. */
  trimEnd: number;
  /** Lane index. Clips on the same lane must not overlap. */
  lane: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  muted: boolean;
  solo: boolean;
  color: string;
}

export interface BeatGrid {
  bpm: number;
  /** Offset of the first detected beat from timeline zero, in seconds. */
  offset: number;
  beats: number[];
  sourceClipId?: string;
}

export interface Marker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export type AspectPreset = '16:9' | '9:16' | '1:1' | '4:5' | 'custom';

export interface ProjectSettings {
  width: number;
  height: number;
  aspect: AspectPreset;
  fps: number;
  /** Timeline length in seconds. */
  duration: number;
  backgroundColor: string;
}

export interface Project {
  format: 'quickwright-project';
  version: 1;
  app: string;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  images: Record<string, ImageAsset>;
  characters: Character[];
  activeCharacterId: string;
  tracks: AnyTrack[];
  audioAssets: Record<string, AudioAsset>;
  audioClips: AudioClip[];
  beatGrid: BeatGrid | null;
  beatSnap: boolean;
  backgrounds: BackgroundLayer[];
  markers: Marker[];
}

export interface RigLibraryEntry {
  id: string;
  name: string;
  bodyType: BodyType;
  rig: Rig;
  images: Record<string, ImageAsset>;
  updatedAt: string;
}

export const DEFAULT_PART_POSE: PartPose = {
  x: 0,
  y: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
};

export const DEFAULT_CAMERA: CameraPose = { x: 0, y: 0, zoom: 1 };

export const PART_ROLE_LABELS: Record<PartRole, string> = {
  torso: 'Torso',
  head: 'Head',
  upperArmL: 'Upper Arm L',
  lowerArmL: 'Lower Arm L',
  handL: 'Hand L',
  upperArmR: 'Upper Arm R',
  lowerArmR: 'Lower Arm R',
  handR: 'Hand R',
  upperLegL: 'Upper Leg L',
  lowerLegL: 'Lower Leg L',
  footL: 'Foot L',
  upperLegR: 'Upper Leg R',
  lowerLegR: 'Lower Leg R',
  footR: 'Foot R',
  extra: 'Extra',
};

export const BODY_TYPE_INFO: Record<BodyType, { name: string; tagline: string; description: string }> = {
  regular: {
    name: 'Regular',
    tagline: 'Full body rig',
    description: 'Head, face, torso, two arms, two legs, and any extra parts you add.',
  },
  southPark: {
    name: 'South Park',
    tagline: 'Cutout style',
    description: 'Big head, short flat body, simple arms and legs. A paper cut-out style rig.',
  },
  objectShow: {
    name: 'Object Show',
    tagline: 'Face inside the body',
    description: 'No head. The face sits inside the body shape. Limbs are optional and toggleable per part.',
  },
};

/** Body types whose rigs include arm parts. */
export function hasArms(bodyType: BodyType): boolean {
  return bodyType === 'regular' || bodyType === 'southPark';
}

const LIMB_ROLES: PartRole[] = [
  'upperArmL',
  'lowerArmL',
  'handL',
  'upperArmR',
  'lowerArmR',
  'handR',
  'upperLegL',
  'lowerLegL',
  'footL',
  'upperLegR',
  'lowerLegR',
  'footR',
];

/** True for arm and leg parts: the parts you can draw by hand. */
export function isLimbRole(role: PartRole): boolean {
  return LIMB_ROLES.includes(role);
}

/** The part that hosts the face for a given body type. */
export function faceHostRole(bodyType: BodyType): PartRole {
  return bodyType === 'objectShow' ? 'torso' : 'head';
}

export function isArmRole(role: PartRole): boolean {
  return (
    role === 'upperArmL' || role === 'lowerArmL' || role === 'handL' ||
    role === 'upperArmR' || role === 'lowerArmR' || role === 'handR'
  );
}

export function isLegRole(role: PartRole): boolean {
  return (
    role === 'upperLegL' || role === 'lowerLegL' || role === 'footL' ||
    role === 'upperLegR' || role === 'lowerLegR' || role === 'footR'
  );
}
