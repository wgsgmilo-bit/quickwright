import type { Mat2D, Vec2 } from './types';

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export const IDENTITY: Mat2D = [1, 0, 0, 1, 0, 0];

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function round(v: number, digits = 2): number {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

/** Compose two affine matrices: (m1 * m2) applies m2 first, then m1. */
export function matMul(m1: Mat2D, m2: Mat2D): Mat2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function matChain(...mats: Mat2D[]): Mat2D {
  return mats.reduce((acc, m) => matMul(acc, m), IDENTITY);
}

export function matTranslate(x: number, y: number): Mat2D {
  return [1, 0, 0, 1, x, y];
}

export function matScale(sx: number, sy: number): Mat2D {
  return [sx, 0, 0, sy, 0, 0];
}

/** Rotation around the origin. Angle in degrees. */
export function matRotate(deg: number): Mat2D {
  const r = deg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
}

/** Local transform: translate * rotate * scale. */
export function matCompose(x: number, y: number, rotationDeg: number, sx: number, sy: number): Mat2D {
  const r = rotationDeg * DEG;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [c * sx, s * sx, -s * sy, c * sy, x, y];
}

export function matApply(m: Mat2D, x: number, y: number): Vec2 {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function matInvert(m: Mat2D): Mat2D {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return IDENTITY;
  const inv = 1 / det;
  return [d * inv, -b * inv, -c * inv, a * inv, (c * f - d * e) * inv, (b * e - a * f) * inv];
}

export function matVectorAngle(m: Mat2D): number {
  return Math.atan2(m[1], m[0]);
}

/** Shortest signed angular delta from angle a to b, in radians. */
export function angleDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function hexToNumber(hex: string, fallback = 0xffffff): number {
  if (!hex) return fallback;
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return parseInt(clean.split('').map((c) => c + c).join(''), 16);
  }
  const n = parseInt(clean.slice(0, 6), 16);
  return Number.isFinite(n) ? n : fallback;
}

export function hexToRgba(hex: string, alpha = 1): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Fit a source rectangle into a destination while preserving aspect ratio. */
export function fitRect(sw: number, sh: number, dw: number, dh: number, padding = 0): { scale: number; x: number; y: number } {
  const scale = Math.min((dw - padding * 2) / sw, (dh - padding * 2) / sh);
  return { scale, x: (dw - sw * scale) / 2, y: (dh - sh * scale) / 2 };
}
