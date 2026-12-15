/**
 * Beat detection and waveform helpers.
 *
 * The detector works on decoded PCM, so it runs offline in the app and in tests:
 *  1. Downmix to mono and emphasise the low end (kick / bass onsets).
 *  2. Build an onset envelope from positive energy differences.
 *  3. Score candidate tempos (60–180 BPM) with autocorrelation.
 *  4. Pick the grid phase that lands on the strongest onsets.
 */
import type { BeatGrid } from './types';

export interface DetectedBeat {
  bpm: number;
  offset: number;
  beats: number[];
  confidence: number;
}

export function downmixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const len = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(len);
  for (const ch of channels) {
    for (let i = 0; i < len; i++) out[i] += ch[i] / channels.length;
  }
  return out;
}

/** Low-pass filter (one-pole, applied twice) to emphasise bass onsets. */
export function lowPass(samples: Float32Array, sampleRate: number, cutoffHz: number): Float32Array {
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const alpha = dt / (rc + dt);
  const out = new Float32Array(samples.length);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    y1 += alpha * (samples[i] - y1);
    y2 += alpha * (y1 - y2);
    out[i] = y2;
  }
  return out;
}

export function detectBeats(
  channels: Float32Array[],
  sampleRate: number,
  duration: number,
  options: { minBpm?: number; maxBpm?: number; sensitivity?: number } = {},
): DetectedBeat {
  const minBpm = options.minBpm ?? 60;
  const maxBpm = options.maxBpm ?? 185;
  const empty: DetectedBeat = { bpm: 0, offset: 0, beats: [], confidence: 0 };
  if (!channels.length || duration <= 0) return empty;

  const mono = downmixToMono(channels);
  const filtered = lowPass(mono, sampleRate, 180);
  const hop = Math.max(128, Math.round(sampleRate * 0.0116)); // ~11.6 ms
  const win = hop * 2;
  const frames = Math.floor((filtered.length - win) / hop);
  if (frames < 16) return empty;

  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    let sum = 0;
    for (let i = 0; i < win; i++) {
      const s = filtered[start + i];
      sum += s * s;
    }
    energy[f] = Math.sqrt(sum / win);
  }

  // Onset strength: half-wave rectified difference of log energy.
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f++) {
    const a = Math.log1p(energy[f] * 40);
    const b = Math.log1p(energy[f - 1] * 40);
    onset[f] = Math.max(0, a - b);
  }
  // Smooth slightly.
  const smooth = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    smooth[f] = (onset[Math.max(0, f - 1)] + onset[f] * 2 + onset[Math.min(frames - 1, f + 1)]) / 4;
  }
  let maxOnset = 0;
  for (let i = 0; i < frames; i++) maxOnset = Math.max(maxOnset, smooth[i]);
  if (maxOnset <= 1e-6) return empty;
  for (let i = 0; i < frames; i++) smooth[i] /= maxOnset;

  // Autocorrelation over tempo candidates. A small tempo prior favours 80–140 BPM.
  const frameRate = sampleRate / hop;
  const minLag = Math.max(4, Math.floor((frameRate * 60) / maxBpm));
  const maxLag = Math.min(frames - 4, Math.ceil((frameRate * 60) / minBpm));
  let bestLag = 0;
  let bestScore = -1;
  const lagScores: { lag: number; score: number }[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let score = 0;
    for (let i = lag; i < frames; i++) score += smooth[i] * smooth[i - lag];
    score /= frames - lag;
    // Prior: gaussian around 112 BPM.
    const bpm = (60 * frameRate) / lag;
    const prior = Math.exp(-((bpm - 112) ** 2) / (2 * 55 * 55));
    const weighted = score * (0.75 + 0.25 * prior);
    lagScores.push({ lag, score: weighted });
    if (weighted > bestScore) {
      bestScore = weighted;
      bestLag = lag;
    }
  }
  if (!bestLag) return empty;

  // Sub-frame refinement using neighbours.
  const at = (lag: number) => lagScores.find((s) => s.lag === lag)?.score ?? 0;
  let refinedLag = bestLag;
  const sL = at(bestLag - 1);
  const sC = bestScore;
  const sR = at(bestLag + 1);
  if (sL > 0 && sR > 0) {
    const denom = sL - 2 * sC + sR;
    if (Math.abs(denom) > 1e-9) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (sL - sR)) / denom));
      refinedLag = bestLag + delta;
    }
  }
  const rawBpm = (60 * frameRate) / refinedLag;
  // Snap to a musically sensible tempo in 70–180 range (half/double ambiguity).
  let bpm = rawBpm;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  // Round to 0.5 BPM when close, else 0.1.
  const rounded = Math.round(bpm * 2) / 2;
  bpm = Math.abs(rounded - bpm) < 0.45 ? rounded : Math.round(bpm * 10) / 10;
  const periodFrames = (60 * frameRate) / bpm;

  // Find best phase (in frames) by summing onset energy on the grid.
  const step = Math.max(1, Math.round(periodFrames * 0.25));
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < Math.max(2, Math.round(periodFrames * 4)); phase++) {
    let sum = 0;
    for (let k = 0; ; k++) {
      const idx = phase + k * periodFrames * 4;
      if (idx > frames - 1) break;
      const i0 = Math.floor(idx);
      const frac = idx - i0;
      const v = (smooth[i0] ?? 0) * (1 - frac) + (smooth[Math.min(frames - 1, i0 + 1)] ?? 0) * frac;
      sum += v;
    }
    if (sum > bestPhaseScore) {
      bestPhaseScore = sum;
      bestPhase = phase;
    }
  }
  // phase is in quarter-frame units because we stepped by 0.25 frame above.
  void step;
  const offsetFrames = ((bestPhase % (periodFrames * 4)) / 4);
  let offset = offsetFrames / frameRate;
  const period = 60 / bpm;

  // Pull the first beat near t=0 (some songs have a pickup before the grid).
  while (offset > period * 0.5 + 0.02) offset -= period;
  while (offset < -period * 0.5 - 0.02) offset += period;
  // Normalise to a non-negative offset for display.
  if (offset < 0) offset = 0;

  const beats: number[] = [];
  const first = offset;
  const maxBeats = 20000;
  for (let k = 0; k < maxBeats; k++) {
    const t = first + k * period;
    if (t > duration + 0.02) break;
    beats.push(Math.round(t * 1000) / 1000);
  }
  const confidence = Math.max(0, Math.min(1, bestScore * 8));
  return { bpm, offset: Math.round(offset * 1000) / 1000, beats, confidence };
}

export function beatGridFromDetection(detected: DetectedBeat, sourceClipId?: string): BeatGrid {
  return {
    bpm: detected.bpm,
    offset: detected.offset,
    beats: detected.beats,
    sourceClipId,
  };
}

/** Nearest beat (or marker time) to t within a tolerance in seconds. Returns t if none. */
export function snapToBeats(t: number, grid: BeatGrid | null, tolerance = 0.08): number {
  if (!grid || grid.beats.length === 0) return t;
  let best = t;
  let bestDist = tolerance;
  for (const b of grid.beats) {
    const d = Math.abs(b - t);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    } else if (b > t + tolerance) {
      break;
    }
  }
  return best;
}

/** Compute waveform peaks for an AudioBuffer-like channel list. */
export function peaksFromChannels(channels: Float32Array[], bins = 600): number[] {
  const mono = downmixToMono(channels);
  const peaks: number[] = new Array(bins).fill(0);
  if (mono.length === 0) return peaks;
  let maxPeak = 0;
  for (let b = 0; b < bins; b++) {
    const start = Math.floor((b * mono.length) / bins);
    const end = Math.min(mono.length, Math.floor(((b + 1) * mono.length) / bins));
    let peak = 0;
    const stride = Math.max(1, Math.floor((end - start) / 32));
    for (let i = start; i < end; i += stride) {
      const v = Math.abs(mono[i]);
      if (v > peak) peak = v;
    }
    peaks[b] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  if (maxPeak > 0) for (let b = 0; b < bins; b++) peaks[b] = Math.min(1, peaks[b] / maxPeak);
  return peaks;
}
