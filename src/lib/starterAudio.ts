/**
 * A short synthesised demo beat (120 BPM, 6 s) so the audio tools are usable on first launch.
 * It is generated as PCM WAV in code and stored like any imported audio asset.
 */
import type { AudioAsset, AudioClip, BeatGrid } from './types';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

export function encodeWavMono16(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    o += 2;
  }
  return new Uint8Array(buffer);
}

/** Compute mono peaks for waveform drawing. */
export function computePeaksFromSamples(samples: Float32Array, bins = 600): number[] {
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(samples.length / bins));
  let globalMax = 0;
  for (let b = 0; b < bins; b++) {
    const start = b * samples.length / bins;
    const end = Math.min(samples.length, (b + 1) * samples.length / bins);
    let peak = 0;
    for (let i = Math.floor(start); i < end; i += Math.max(1, Math.floor(step / 24))) {
      const v = Math.abs(samples[i]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
    if (peak > globalMax) globalMax = peak;
  }
  return peaks.map((p) => (globalMax > 0 ? Math.min(1, p / globalMax) : 0));
}

function synthesizeDemoBeat(): { samples: Float32Array; sampleRate: number } {
  const sr = 44100;
  const duration = 6;
  const n = sr * duration;
  const out = new Float32Array(n);
  // Deterministic white noise so the demo is identical every time.
  let seed = 0x1234abcd;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  const addKick = (t0: number, amp = 0.85) => {
    const start = Math.floor(t0 * sr);
    const len = Math.floor(0.34 * sr);
    let phase = 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      const freq = 46 + 120 * Math.exp(-t * 32);
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.exp(-t * 10.5) * (1 - Math.exp(-t * 900));
      const click = t < 0.004 ? (1 - t / 0.004) * 0.35 : 0;
      out[start + i] += (Math.sin(phase) * 0.95 + click) * env * amp;
    }
  };
  const addSnare = (t0: number, amp = 0.4) => {
    const start = Math.floor(t0 * sr);
    const len = Math.floor(0.2 * sr);
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 22) * (1 - Math.exp(-t * 1200));
      const body = Math.sin(2 * Math.PI * 188 * t) * 0.55 + Math.sin(2 * Math.PI * 326 * t) * 0.25;
      out[start + i] += (noise() * 0.8 + body) * env * amp;
    }
  };
  const addHat = (t0: number, amp = 0.17, decay = 60) => {
    const start = Math.floor(t0 * sr);
    const len = Math.floor(0.07 * sr);
    let prev = 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      const nz = noise();
      const hp = nz - prev * 0.92; // crude high-pass
      prev = nz;
      out[start + i] += hp * Math.exp(-t * decay) * amp;
    }
  };
  const addBass = (t0: number, freq: number, length: number, amp = 0.2) => {
    const start = Math.floor(t0 * sr);
    const len = Math.floor(length * sr);
    let phase = 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.min(1, t * 40) * Math.exp(-t * 5) * Math.min(1, (length - t) * 24);
      const wave = Math.sin(phase) + 0.28 * Math.sin(phase * 2) + 0.08 * Math.sin(phase * 3);
      out[start + i] += wave * env * amp;
    }
  };
  const addPad = (t0: number, freqs: number[], length: number, amp = 0.06) => {
    const start = Math.floor(t0 * sr);
    const len = Math.floor(length * sr);
    for (let i = 0; i < len && start + i < n; i++) {
      const t = i / sr;
      const env = Math.min(1, t * 8) * Math.min(1, (length - t) * 5);
      let s = 0;
      for (const f of freqs) s += Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(2 * Math.PI * f * 2 * t);
      out[start + i] += (s / freqs.length) * env * amp;
    }
  };

  const beatLen = 0.5;
  const bassNotes = [65.41, 65.41, 77.78, 98.0, 65.41, 65.41, 116.54, 98.0, 65.41, 65.41, 77.78, 98.0, 87.31, 87.31, 98.0, 77.78];
  for (let b = 0; b < 12; b++) {
    const t = b * beatLen;
    addKick(t, b % 4 === 0 ? 0.92 : 0.8);
    if (b % 4 === 1 || b % 4 === 3) addSnare(t, 0.38);
    addHat(t + 0.25, 0.2, 55);
    addHat(t + 0.125, 0.075, 85);
    addHat(t + 0.375, 0.08, 85);
    addBass(t, bassNotes[b], 0.44, b % 4 === 0 ? 0.23 : 0.18);
  }
  // Two bars of warm pad chords (C minor 7 → A-flat major 7).
  addPad(0, [130.81, 155.56, 196.0, 233.08], 2, 0.065);
  addPad(2, [130.81, 155.56, 196.0, 233.08], 2, 0.065);
  addPad(4, [103.83, 130.81, 155.56, 207.65], 2, 0.07);
  // Little riser into each 4-second phrase.
  for (let i = 0; i < sr * 0.45; i++) {
    const t = i / (sr * 0.45);
    const idx = Math.floor(1.5 * sr) + i;
    if (idx < n) out[idx] += noise() * t * t * 0.09;
  }

  // Soft-clip and normalise.
  let peak = 0;
  for (let i = 0; i < n; i++) {
    out[i] = Math.tanh(out[i] * 1.15);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const gain = peak > 0 ? 0.88 / peak : 1;
  for (let i = 0; i < n; i++) out[i] *= gain;
  // Fade out the tail so the demo does not click at the end.
  const fade = Math.floor(0.25 * sr);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return { samples: out, sampleRate: sr };
}

export function createDemoAudio(): { asset: AudioAsset; clip: AudioClip; beatGrid: BeatGrid } {
  const { samples, sampleRate } = synthesizeDemoBeat();
  const wav = encodeWavMono16(samples, sampleRate);
  const duration = samples.length / sampleRate;
  const asset: AudioAsset = {
    id: 'audio_demo_beat',
    name: 'Demo Beat · 120 BPM',
    mime: 'audio/wav',
    dataUrl: `data:audio/wav;base64,${bytesToBase64(wav)}`,
    duration,
    sampleRate,
    channels: 1,
    peaks: computePeaksFromSamples(samples, 600),
    bytes: wav.byteLength,
  };
  const clip: AudioClip = {
    id: 'clip_demo_beat',
    assetId: asset.id,
    name: asset.name,
    start: 0,
    trimStart: 0,
    trimEnd: 0,
    lane: 0,
    volume: 0.82,
    fadeIn: 0.04,
    fadeOut: 0.35,
    muted: false,
    solo: false,
    color: '#c8ff4d',
  };
  const beats: number[] = [];
  for (let t = 0; t < duration - 0.01; t += 0.5) beats.push(Math.round(t * 1000) / 1000);
  const beatGrid: BeatGrid = { bpm: 120, offset: 0, beats, sourceClipId: clip.id };
  return { asset, clip, beatGrid };
}
