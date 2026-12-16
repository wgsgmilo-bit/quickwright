/**
 * Web Audio engine: multi-track playback, live spectrum/level data, voice recording and
 * offline audio mixing for video export. Audio is decoded from the same data URLs that are
 * stored in the project file, so nothing is loaded from the network.
 */
import type { AudioAsset, AudioClip, Project } from './types';
import { uid, nowIso } from './ids';
import { peaksFromChannels } from './beat';
import { readFileAsDataUrl } from './imageCache';

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/** Encode mono float samples as a 16-bit PCM WAV file. */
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
    const start = (b * samples.length) / bins;
    const end = Math.min(samples.length, ((b + 1) * samples.length) / bins);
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

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

export function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Invalid data URL');
  const meta = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  if (/;base64/i.test(meta)) {
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
  const text = decodeURIComponent(body);
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function clampGain(v: number): number {
  return Math.max(0.0001, Math.min(4, v));
}

/** Gain value at a given time inside a clip, including fades. */
export function clipGainAt(clip: Pick<AudioClip, 'volume' | 'fadeIn' | 'fadeOut'>, len: number, clipTime: number): number {
  const fi = Math.min(Math.max(0, clip.fadeIn), len);
  const fo = Math.min(Math.max(0, clip.fadeOut), len);
  const fadeIn = fi > 0 ? Math.max(0, Math.min(1, clipTime / fi)) : 1;
  const fadeOut = fo > 0 ? Math.max(0, Math.min(1, (len - clipTime) / fo)) : 1;
  return clampGain(clip.volume * Math.min(fadeIn, fadeOut));
}

/**
 * Schedule volume/fade automation for one clip.
 * `when` is the context time at which the playable part starts. `startClipTime` is the offset
 * into the clip (after trim) at that moment.
 */
function scheduleClipGain(param: AudioParam, clip: AudioClip, len: number, when: number, startClipTime: number): void {
  const vol = clip.volume;
  const fi = Math.min(Math.max(0, clip.fadeIn), len);
  const fo = Math.min(Math.max(0, clip.fadeOut), len);
  const timeAt = (clipTime: number) => when + (clipTime - startClipTime);
  try {
    param.cancelScheduledValues(0);
    param.setValueAtTime(clipGainAt(clip, len, startClipTime), when);
    if (fi > 0 && startClipTime < fi) {
      param.linearRampToValueAtTime(clampGain(vol), timeAt(fi));
    }
    if (fo > 0) {
      const fadeStart = len - fo;
      if (startClipTime < fadeStart) {
        param.setValueAtTime(clampGain(vol), timeAt(fadeStart));
        param.linearRampToValueAtTime(0.0001, timeAt(len));
      } else {
        // Already inside (or past) the fade-out: ramp to silence at clip end.
        param.linearRampToValueAtTime(0.0001, timeAt(len));
      }
    }
  } catch {
    param.setValueAtTime(clampGain(clipGainAt(clip, len, startClipTime)), when);
  }
}

export function audibleClips(project: Pick<Project, 'audioClips'>): AudioClip[] {
  const clips = project.audioClips.filter((c) => !c.muted);
  const anySolo = clips.some((c) => c.solo);
  return anySolo ? clips.filter((c) => c.solo) : clips;
}

export function clipSourceRange(project: Project, clip: AudioClip): { len: number; start: number; end: number } {
  const asset = project.audioAssets[clip.assetId];
  const total = asset?.duration ?? 0;
  const len = Math.max(0.01, total - clip.trimStart - clip.trimEnd);
  return { len, start: clip.start, end: clip.start + len };
}

/* ------------------------------------------------------------------ */
/* Offline mix (used by exporters)                                     */
/* ------------------------------------------------------------------ */

export interface MixSource {
  clip: AudioClip;
  buffer: AudioBuffer;
}

/**
 * Mix audible clips into a stereo buffer for the range [start, end) at `sampleRate`.
 * Returns null if there is nothing audible in the range.
 */
export async function renderAudioMix(
  sources: MixSource[],
  start: number,
  end: number,
  sampleRate = 48000,
): Promise<AudioBuffer | null> {
  const range = Math.max(0.05, end - start);
  const filtered = sources.filter(({ clip, buffer }) => {
    if (clip.muted) return false;
    const len = Math.max(0.01, buffer.duration - clip.trimStart - clip.trimEnd);
    return clip.start < end - 1e-4 && clip.start + len > start + 1e-4;
  });
  const anySolo = filtered.some(({ clip }) => clip.solo);
  const usable = anySolo ? filtered.filter(({ clip }) => clip.solo) : filtered;
  if (usable.length === 0) return null;
  if (typeof OfflineAudioContext === 'undefined') throw new Error('Offline audio rendering is not available in this WebView.');

  const frames = Math.ceil(range * sampleRate);
  const offline = new OfflineAudioContext(2, frames, sampleRate);
  for (const { clip, buffer } of usable) {
    const len = Math.max(0.01, buffer.duration - clip.trimStart - clip.trimEnd);
    const overlapStart = Math.max(start, clip.start);
    const overlapEnd = Math.min(end, clip.start + len);
    const overlap = overlapEnd - overlapStart;
    if (overlap <= 1e-4) continue;
    const source = offline.createBufferSource();
    source.buffer = buffer;
    const gain = offline.createGain();
    const when = overlapStart - start;
    const startClipTime = overlapStart - clip.start;
    const offset = clip.trimStart + startClipTime;
    scheduleClipGain(gain.gain, clip, len, when, startClipTime);
    source.connect(gain).connect(offline.destination);
    source.start(when, offset, overlap);
  }
  return offline.startRendering();
}

/* ------------------------------------------------------------------ */
/* Playback engine                                                     */
/* ------------------------------------------------------------------ */

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private recAnalyser: AnalyserNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private bufferPromises = new Map<string, Promise<AudioBuffer>>();
  private sources: AudioBufferSourceNode[] = [];
  private playing = false;
  private recStream: MediaStream | null = null;
  private recSource: MediaStreamAudioSourceNode | null = null;
  private recorder: MediaRecorder | null = null;
  private recChunks: Blob[] = [];
  private recStartedAt = 0;
  private recStopPromise: Promise<Blob> | null = null;
  private recMime = '';
  private recActive = false;

  getContext(): AudioContext {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio is not supported in this WebView.');
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.95;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.minDecibels = -86;
      this.analyser.maxDecibels = -14;
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.recAnalyser = this.ctx.createAnalyser();
      this.recAnalyser.fftSize = 512;
      this.recAnalyser.smoothingTimeConstant = 0.6;
    }
    return this.ctx;
  }

  async resume(): Promise<void> {
    const ctx = this.getContext();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
  }

  getPlaybackAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  getRecordingAnalyser(): AnalyserNode | null {
    return this.recAnalyser;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  isRecording(): boolean {
    return this.recActive;
  }

  hasBuffer(assetId: string): boolean {
    return this.buffers.has(assetId);
  }

  getBuffer(assetId: string): AudioBuffer | undefined {
    return this.buffers.get(assetId);
  }

  async ensureBuffer(asset: AudioAsset): Promise<AudioBuffer> {
    const cached = this.buffers.get(asset.id);
    if (cached) return cached;
    const existing = this.bufferPromises.get(asset.id);
    if (existing) return existing;
    const p = (async () => {
      const ctx = this.getContext();
      const data = dataUrlToArrayBuffer(asset.dataUrl);
      let buffer: AudioBuffer;
      try {
        buffer = await ctx.decodeAudioData(data.slice(0));
      } catch {
        throw new Error(`Could not decode "${asset.name}". Try WAV, MP3, OGG or M4A audio.`);
      }
      this.buffers.set(asset.id, buffer);
      this.bufferPromises.delete(asset.id);
      return buffer;
    })();
    this.bufferPromises.set(asset.id, p);
    return p;
  }

  /** Decode every audio asset in the project ahead of playback/export. */
  async preload(project: Project): Promise<void> {
    await Promise.all(
      Object.values(project.audioAssets).map((asset) => this.ensureBuffer(asset).catch(() => undefined)),
    );
  }

  /** Start (or restart) playback of the project's audio clips from `fromTime` (timeline seconds). */
  async play(project: Project, fromTime: number): Promise<void> {
    this.stop();
    const clips = audibleClips(project);
    if (clips.length === 0) {
      this.playing = true;
      return;
    }
    const ctx = this.getContext();
    await this.resume();
    const loaded: MixSource[] = [];
    for (const clip of clips) {
      const asset = project.audioAssets[clip.assetId];
      if (!asset) continue;
      try {
        const buffer = await this.ensureBuffer(asset);
        loaded.push({ clip, buffer });
      } catch (err) {
        console.warn('[audio]', err);
      }
    }
    if (!this.master) return;
    const startAt = ctx.currentTime + 0.04;
    for (const { clip, buffer } of loaded) {
      const len = Math.max(0.01, buffer.duration - clip.trimStart - clip.trimEnd);
      const clipEnd = clip.start + len;
      if (clipEnd <= fromTime + 0.005) continue;
      const startClipTime = Math.max(0, fromTime - clip.start);
      const when = startAt + Math.max(0, clip.start - fromTime);
      const offset = clip.trimStart + startClipTime;
      const playLength = len - startClipTime;
      if (playLength <= 0.005) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      scheduleClipGain(gain.gain, clip, len, when, startClipTime);
      source.connect(gain).connect(this.master);
      source.start(when, offset, playLength);
      this.sources.push(source);
      source.onended = () => {
        this.sources = this.sources.filter((s) => s !== source);
      };
    }
    this.playing = true;
  }

  stop(): void {
    for (const source of this.sources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.playing = false;
  }

  /* --------------------------- microphone --------------------------- */

  async getMicrophonePermission(): Promise<PermissionState | 'unknown'> {
    try {
      const perms = navigator.permissions;
      if (!perms || typeof perms.query !== 'function') return 'unknown';
      const status = await perms.query({ name: 'microphone' as PermissionName });
      return status.state;
    } catch {
      return 'unknown';
    }
  }

  private describeMicError(err: unknown): Error {
    const name = (err as { name?: string })?.name ?? '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return new Error(
        'Microphone permission was denied. Allow microphone access for Quickwright in your system or browser settings, then try again.',
      );
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return new Error('No microphone was found. Connect a microphone and try again.');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return new Error('The microphone is busy in another app. Close it and try again.');
    }
    return new Error('Could not start the microphone. Check that Quickwright has microphone permission.');
  }

  pickRecorderMime(): string {
    if (typeof MediaRecorder === 'undefined') return '';
    for (const mime of MIME_CANDIDATES) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch {
        /* ignore */
      }
    }
    return '';
  }

  async startRecording(): Promise<void> {
    if (this.recActive) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not available in this environment. Use a browser or app build with microphone support.');
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Audio recording (MediaRecorder) is not supported in this WebView.');
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (err) {
      throw this.describeMicError(err);
    }
    const ctx = this.getContext();
    await this.resume().catch(() => undefined);
    if (!this.recAnalyser) this.getContext();
    this.recStream = stream;
    this.recSource = ctx.createMediaStreamSource(stream);
    this.recSource.connect(this.recAnalyser!);
    this.recMime = this.pickRecorderMime();
    let recorder: MediaRecorder;
    try {
      recorder = this.recMime ? new MediaRecorder(stream, { mimeType: this.recMime }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    this.recorder = recorder;
    this.recChunks = [];
    this.recStartedAt = performance.now();
    this.recActive = true;
    this.recStopPromise = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.recChunks.push(e.data);
      };
      recorder.onerror = (e) => {
        const err = (e as unknown as { error?: Error }).error;
        reject(err ?? new Error('Recording failed'));
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || this.recMime || 'audio/webm';
        const blob = new Blob(this.recChunks, { type });
        resolve(blob);
      };
    });
    recorder.start(200);
  }

  async stopRecording(): Promise<{ blob: Blob; duration: number }> {
    if (!this.recActive || !this.recorder) throw new Error('Not recording');
    const duration = Math.max(0.1, (performance.now() - this.recStartedAt) / 1000);
    try {
      if (this.recorder.state !== 'inactive') this.recorder.stop();
    } catch {
      /* ignore */
    }
    const blob = await (this.recStopPromise ?? Promise.resolve(new Blob([], { type: 'audio/webm' })));
    this.cleanupRecorder();
    if (blob.size === 0) throw new Error('The microphone did not record any audio.');
    return { blob, duration };
  }

  cancelRecording(): void {
    if (!this.recActive) return;
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.onstop = null;
        this.recorder.stop();
      }
    } catch {
      /* ignore */
    }
    this.cleanupRecorder();
  }

  private cleanupRecorder(): void {
    this.recActive = false;
    if (this.recSource) {
      try {
        this.recSource.disconnect();
      } catch {
        /* ignore */
      }
      this.recSource = null;
    }
    if (this.recStream) {
      for (const track of this.recStream.getTracks()) track.stop();
      this.recStream = null;
    }
    this.recorder = null;
    this.recStopPromise = null;
    this.recChunks = [];
  }

  /** Current normalized time-domain level from an analyser (0..1). */
  static readLevel(analyser: AnalyserNode | null): number {
    if (!analyser) return 0;
    const arr = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(arr);
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
    const rms = Math.sqrt(sum / arr.length);
    // Map roughly -48..0 dBFS to 0..1.
    if (rms <= 1e-5) return 0;
    return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 52) / 52));
  }

  /** Log-spaced spectrum bars (0..1) from an analyser. */
  static readSpectrum(analyser: AnalyserNode | null, bars = 28): number[] {
    const out = new Array<number>(bars).fill(0);
    if (!analyser) return out;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    const nyquist = analyser.context.sampleRate / 2;
    const fMin = 32;
    const fMax = Math.min(16000, nyquist);
    for (let b = 0; b < bars; b++) {
      const f0 = fMin * Math.pow(fMax / fMin, b / bars);
      const f1 = fMin * Math.pow(fMax / fMin, (b + 1) / bars);
      let i0 = Math.floor((f0 / nyquist) * data.length);
      let i1 = Math.ceil((f1 / nyquist) * data.length);
      i0 = Math.max(0, Math.min(data.length - 1, i0));
      i1 = Math.max(i0 + 1, Math.min(data.length, i1));
      let peak = 0;
      for (let i = i0; i < i1; i++) peak = Math.max(peak, data[i]);
      // Gentle high-frequency tilt so hats are visible.
      const tilt = 0.72 + 0.5 * (b / bars);
      out[b] = Math.max(0, Math.min(1, (peak / 255) * tilt));
    }
    return out;
  }
}

export const audioEngine = new AudioEngine();

/* ------------------------------------------------------------------ */
/* Building audio assets                                               */
/* ------------------------------------------------------------------ */

function mimeExtension(mime: string): string {
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('webm')) return 'webm';
  return 'audio';
}

/** Decode a blob and fill in duration, sample rate, channels and waveform peaks. */
export async function buildAudioAssetFromBlob(blob: Blob, name: string, engine: AudioEngine = audioEngine): Promise<AudioAsset> {
  const dataUrl = await readFileAsDataUrl(blob);
  const mime = blob.type || 'audio/webm';
  const asset: AudioAsset = {
    id: uid('audio'),
    name: name.replace(/\.[^.]+$/, '') || 'Recording',
    mime,
    dataUrl,
    duration: 0,
    sampleRate: 44100,
    channels: 1,
    peaks: [],
    bytes: blob.size,
  };
  const buffer = await engine.ensureBuffer(asset);
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
  asset.duration = buffer.duration;
  asset.sampleRate = buffer.sampleRate;
  asset.channels = buffer.numberOfChannels;
  asset.peaks = peaksFromChannels(channels, 600);
  return asset;
}

export async function buildAudioAssetFromFile(file: File, engine: AudioEngine = audioEngine): Promise<AudioAsset> {
  try {
    return await buildAudioAssetFromBlob(file, file.name.replace(/\.[^.]+$/, ''), engine);
  } catch (err) {
    const msg = (err as Error).message ?? '';
    if (/decode/i.test(msg)) {
      throw new Error(`Could not decode "${file.name}". Use WAV, MP3, OGG, M4A or WebM audio.`);
    }
    throw err;
  }
}

/** Synthesize a short notification blip as WAV (used for optional feedback / tests). */
export function makeBeepWav(freq = 880, duration = 0.12, sampleRate = 44100): AudioAsset {
  const n = Math.floor(duration * sampleRate);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    samples[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 26) * 0.35;
  }
  const wav = encodeWavMono16(samples, sampleRate);
  const dataUrl = `data:audio/wav;base64,${bytesToBase64(wav)}`;
  return {
    id: uid('audio'),
    name: 'Beep',
    mime: 'audio/wav',
    dataUrl,
    duration,
    sampleRate,
    channels: 1,
    peaks: computePeaksFromSamples(samples, 200),
    bytes: wav.byteLength,
  };
}

export { mimeExtension };
export { nowIso };
