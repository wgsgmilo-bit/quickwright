import type { BezierTuple, EasingType } from './types';
import { clamp } from './math';

/**
 * Easing functions used by keyframes. All functions map t in [0,1] to a progress value.
 * `bounce`, `elastic` and `back` can overshoot 1 or dip below 0 on purpose.
 */

function cubicBezierEase(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton-Raphson first, then bisection if the slope is flat.
    let t = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-5) return sampleY(t);
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 20; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-5) break;
      if (err > 0) hi = t;
      else lo = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

const easeInQuad = (t: number) => t * t;
const easeOutQuad = (t: number) => 1 - (1 - t) * (1 - t);
const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function bounceOut(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
}

function elasticOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
}

function backOut(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

const bezierFns = {
  ease: cubicBezierEase(0.25, 0.1, 0.25, 1),
  easeIn: cubicBezierEase(0.42, 0, 1, 1),
  easeOut: cubicBezierEase(0, 0, 0.58, 1),
  easeInOut: cubicBezierEase(0.42, 0, 0.58, 1),
};

export function applyEasing(t: number, easing: EasingType, bezier?: BezierTuple): number {
  const u = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return u;
    case 'step':
      return 0;
    case 'ease':
      return bezierFns.ease(u);
    case 'easeIn':
      return bezierFns.easeIn(u);
    case 'easeOut':
      return bezierFns.easeOut(u);
    case 'easeInOut':
      return bezierFns.easeInOut(u);
    case 'bounce':
      return bounceOut(u);
    case 'elastic':
      return elasticOut(u);
    case 'back':
      return backOut(u);
    case 'bezier': {
      const b = bezier ?? [0.34, 1.56, 0.64, 1];
      return cubicBezierEase(b[0], b[1], b[2], b[3])(u);
    }
    default:
      return u;
  }
}

export const EASING_LABELS: Record<EasingType, string> = {
  linear: 'Linear',
  ease: 'Ease',
  easeIn: 'Ease In',
  easeOut: 'Ease Out',
  easeInOut: 'Ease In Out',
  bounce: 'Bounce',
  elastic: 'Elastic',
  back: 'Back',
  bezier: 'Custom Bezier',
  step: 'Step (Hold)',
};

export const EASING_ORDER: EasingType[] = [
  'linear',
  'ease',
  'easeIn',
  'easeOut',
  'easeInOut',
  'bounce',
  'elastic',
  'back',
  'bezier',
  'step',
];

/** Sample a cubic-bezier easing curve into SVG path data for curve previews. */
export function easingCurvePath(easing: EasingType, bezier: BezierTuple | undefined, width: number, height: number): string {
  let maxY = 1;
  let minY = 0;
  const samples: number[] = [];
  for (let i = 0; i <= 40; i++) {
    const y = applyEasing(i / 40, easing, bezier);
    samples.push(y);
    if (y > maxY) maxY = y;
    if (y < minY) minY = y;
  }
  const lo = Math.min(0, minY);
  const hi = Math.max(1, maxY);
  const pad = 6;
  const px = (i: number) => pad + (i / 40) * (width - pad * 2);
  const py = (y: number) => height - pad - ((y - lo) / (hi - lo)) * (height - pad * 2);
  return samples.map((y, i) => `${i === 0 ? 'M' : 'L'} ${px(i).toFixed(2)} ${py(y).toFixed(2)}`).join(' ');
}

export { easeInQuad, easeOutQuad, easeInOutQuad };
export const EASING_QUAD = { in: easeInQuad, out: easeOutQuad, inOut: easeInOutQuad };
