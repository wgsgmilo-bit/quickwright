/**
 * Exporters: PNG sequence (ZIP), animated GIF, WebM and MP4 with audio.
 *
 * Video exports try WebCodecs + a muxer first (fast and offline). If WebCodecs is not
 * available in the current WebView, they fall back to MediaRecorder in real time. PNG and
 * GIF are encoded with pure JavaScript.
 */
import { zipSync, strToU8 } from 'fflate';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from 'webm-muxer';
import type { Project } from './types';
import { evaluateScene } from './evaluate';
import { preloadImages } from './imageCache';
import { renderSceneToContext } from './render2d';
import { audioEngine, renderAudioMix, type MixSource } from './audioEngine';
import { sanitizeFilename } from './fileio';

export type ExportFormat = 'png' | 'gif' | 'webm' | 'mp4';

export interface ExportOptions {
  format: ExportFormat;
  width: number;
  height: number;
  fps: number;
  start: number;
  end: number;
  includeAudio: boolean;
  transparent: boolean;
}

export interface ExportProgress {
  phase: string;
  progress: number; // 0..1
}

export interface ExportResult {
  bytes: Uint8Array;
  filename: string;
  mime: string;
}

export interface FormatCapability {
  available: boolean;
  offline: boolean;
  via?: 'webcodecs' | 'mediarecorder' | 'builtin';
  reason?: string;
  videoCodec?: string;
  audioCodec?: string;
}

export interface ExportCapabilities {
  png: FormatCapability;
  gif: FormatCapability;
  webm: FormatCapability;
  mp4: FormatCapability;
}

const VP9_CODECS = ['vp09.00.10.08'];
const VP8_CODECS = ['vp8'];
const AVC_CODECS = ['avc1.42001f', 'avc1.420028', 'avc1.4d401f', 'avc1.4d4028', 'avc1.640028'];
const RT_WEBM_MIMES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const RT_MP4_MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.42001f,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];

function hasWebCodecs(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

function hasAudioEncoder(): boolean {
  return typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';
}

async function videoCodecSupported(codec: string, width: number, height: number, fps: number): Promise<boolean> {
  if (!hasWebCodecs()) return false;
  try {
    const res = await VideoEncoder.isConfigSupported({
      codec,
      width,
      height,
      bitrate: videoBitrate(width, height, fps),
      framerate: fps,
    });
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

async function audioCodecSupported(codec: string): Promise<boolean> {
  if (!hasAudioEncoder()) return false;
  try {
    const res = await AudioEncoder.isConfigSupported({
      codec,
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 160000,
    });
    if (!res.supported) return false;
    // Some WebViews report support but fail when the encoder actually runs
    // (for example AAC on Linux Chromium). Encode one silent block to be sure.
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let encoder: AudioEncoder | null = null;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        try {
          encoder?.close();
        } catch {
          /* already closed */
        }
        resolve(ok);
      };
      try {
        encoder = new AudioEncoder({ output: () => undefined, error: () => finish(false) });
        encoder.configure({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 });
        const frames = 4800;
        const data = new Float32Array(frames * 2);
        const audio = new AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: frames,
          numberOfChannels: 2,
          timestamp: 0,
          data,
        });
        encoder.encode(audio);
        audio.close();
        encoder
          .flush()
          .then(() => finish(true))
          .catch(() => finish(false));
        setTimeout(() => finish(false), 3000);
      } catch {
        finish(false);
      }
    });
  } catch {
    return false;
  }
}

function audioEncodeMessage(format: 'webm' | 'mp4'): string {
  return format === 'mp4'
    ? 'AAC audio encoding is not available in this WebView. Turn off audio for a silent MP4, or export WebM with audio.'
    : 'Opus audio encoding is not available in this WebView. Turn off audio for a silent export.';
}

function videoBitrate(width: number, height: number, fps: number): number {
  return Math.min(20_000_000, Math.max(1_600_000, Math.round(width * height * fps * 0.12)));
}

function findRealtimeMime(format: 'webm' | 'mp4'): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null;
  if (!('captureStream' in HTMLCanvasElement.prototype)) return null;
  const list = format === 'webm' ? RT_WEBM_MIMES : RT_MP4_MIMES;
  for (const mime of list) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** Check which export formats this WebView can encode. */
export async function detectExportCapabilities(includeAudio = true): Promise<ExportCapabilities> {
  const builtin: FormatCapability = { available: true, offline: true, via: 'builtin' };

  // WebM
  let webm: FormatCapability = { available: false, offline: false, reason: 'Not supported in this browser.' };
  const webmAudioOk = !includeAudio || (await audioCodecSupported('opus'));
  let webmVideo: string | undefined;
  for (const codec of [...VP9_CODECS, ...VP8_CODECS]) {
    if (await videoCodecSupported(codec, 1280, 720, 30)) {
      webmVideo = codec;
      break;
    }
  }
  if (webmVideo && webmAudioOk) {
    webm = {
      available: true,
      offline: true,
      via: 'webcodecs',
      videoCodec: webmVideo.startsWith('vp09') ? 'VP9' : 'VP8',
      audioCodec: includeAudio ? 'Opus' : undefined,
    };
  } else {
    const rt = findRealtimeMime('webm');
    if (rt) webm = { available: true, offline: false, via: 'mediarecorder', reason: 'Uses real-time recording on this WebView.' };
    else if (webmVideo && !webmAudioOk) webm = { available: !!rt, offline: false, reason: 'Opus audio encoding is not available here. Turn off audio for a silent export.' };
  }

  // MP4
  let mp4: FormatCapability = { available: false, offline: false, reason: 'Not supported in this browser.' };
  const mp4AudioOk = !includeAudio || (await audioCodecSupported('mp4a.40.2'));
  let mp4Video: string | undefined;
  for (const codec of AVC_CODECS) {
    if (await videoCodecSupported(codec, 1280, 720, 30)) {
      mp4Video = codec;
      break;
    }
  }
  if (mp4Video && mp4AudioOk) {
    mp4 = {
      available: true,
      offline: true,
      via: 'webcodecs',
      videoCodec: 'H.264',
      audioCodec: includeAudio ? 'AAC' : undefined,
    };
  } else {
    const rt = findRealtimeMime('mp4');
    if (rt) mp4 = { available: true, offline: false, via: 'mediarecorder', reason: 'Uses real-time recording on this WebView.' };
    else {
      const hasVideoOnly = Boolean(mp4Video) && !includeAudio;
      if (hasVideoOnly) mp4 = { available: true, offline: true, via: 'webcodecs', videoCodec: 'H.264' };
      else if (mp4Video && includeAudio && !mp4AudioOk) {
        mp4 = { available: false, offline: false, reason: 'AAC audio encoding is not available here. Turn off audio for a silent MP4, or export WebM.' };
      }
    }
  }

  const hasCanvas = typeof document !== 'undefined';
  return {
    png: hasCanvas ? builtin : { available: false, offline: false, reason: 'Canvas is not available.' },
    gif: hasCanvas ? builtin : { available: false, offline: false, reason: 'Canvas is not available.' },
    webm,
    mp4,
  };
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function frameCountFor(opts: Pick<ExportOptions, 'start' | 'end' | 'fps'>): number {
  return Math.max(1, Math.round(Math.max(0.01, opts.end - opts.start) * opts.fps));
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The browser could not encode this frame.'));
      },
      type,
      quality,
    );
  });
}

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

async function prepareAudioMix(project: Project, opts: ExportOptions, onProgress: (p: ExportProgress) => void): Promise<AudioBuffer | null> {
  if (!opts.includeAudio) return null;
  const clips = project.audioClips.filter((c) => !c.muted);
  if (clips.length === 0) return null;
  onProgress({ phase: 'Mixing audio', progress: 0.02 });
  await audioEngine.preload(project);
  const sources: MixSource[] = [];
  const missing: string[] = [];
  for (const clip of clips) {
    const asset = project.audioAssets[clip.assetId];
    if (!asset) continue;
    const buffer = audioEngine.getBuffer(asset.id) ?? (await audioEngine.ensureBuffer(asset).catch(() => undefined));
    if (buffer) sources.push({ clip, buffer });
    else missing.push(asset.name);
  }
  if (sources.length === 0 && missing.length > 0) {
    throw new Error(`Could not decode the audio track (${missing.join(', ')}).`);
  }
  const mix = await renderAudioMix(sources, opts.start, opts.end, 48000);
  return mix;
}

/* ------------------------------------------------------------------ */
/* PNG sequence                                                         */
/* ------------------------------------------------------------------ */

async function exportPngSequence(
  project: Project,
  opts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const frames = frameCountFor(opts);
  if (frames > 1500) {
    throw new Error('PNG sequence export is limited to 1500 frames at once. Shorten the range, lower the FPS, or export a video.');
  }
  const { canvas, ctx } = makeCanvas(opts.width, opts.height);
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < frames; i++) {
    throwIfAborted(signal);
    const t = Math.min(opts.end, opts.start + i / opts.fps);
    const scene = evaluateScene(project, t);
    renderSceneToContext(ctx, scene, opts.width, opts.height, { transparent: opts.transparent });
    const blob = await canvasToBlob(canvas, 'image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    files[`frames/frame_${String(i + 1).padStart(5, '0')}.png`] = bytes;
    onProgress({ phase: `Rendering frame ${i + 1} / ${frames}`, progress: 0.04 + 0.86 * ((i + 1) / frames) });
    if (i % 2 === 0) await yieldToUi();
  }
  onProgress({ phase: 'Packing ZIP', progress: 0.93 });
  files['quickwright-sequence.json'] = strToU8(
    JSON.stringify(
      {
        app: 'Quickwright 1.1.0',
        type: 'png-sequence',
        fps: opts.fps,
        width: opts.width,
        height: opts.height,
        start: opts.start,
        end: opts.end,
        frameCount: frames,
        transparent: opts.transparent,
        frames: 'frames/frame_00001.png …',
      },
      null,
      2,
    ),
  );
  await yieldToUi();
  const zipped = zipSync(files, { level: 0 });
  onProgress({ phase: 'Done', progress: 1 });
  return {
    bytes: zipped,
    filename: `${sanitizeFilename(project.name).replace(/ /g, '-')}-png-sequence.zip`,
    mime: 'application/zip',
  };
}

/* ------------------------------------------------------------------ */
/* GIF                                                                  */
/* ------------------------------------------------------------------ */

async function exportGif(
  project: Project,
  opts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const frames = frameCountFor(opts);
  if (frames > 900) {
    throw new Error('GIF export is limited to 900 frames at once. Shorten the range, lower the FPS, or export a video.');
  }
  const { canvas, ctx } = makeCanvas(opts.width, opts.height);
  const gif = GIFEncoder();
  const delay = 1000 / opts.fps;
  for (let i = 0; i < frames; i++) {
    throwIfAborted(signal);
    const t = Math.min(opts.end, opts.start + i / opts.fps);
    const scene = evaluateScene(project, t);
    renderSceneToContext(ctx, scene, opts.width, opts.height, { transparent: opts.transparent });
    const imageData = ctx.getImageData(0, 0, opts.width, opts.height);
    const rgba = imageData.data;
    if (opts.transparent) {
      const palette = quantize(rgba, 255, { format: 'rgba4444', oneBitAlpha: true, clearAlpha: true });
      const index = applyPalette(rgba, palette, 'rgba4444');
      let transparentIndex = palette.findIndex((p) => (p[3] ?? 255) === 0);
      if (transparentIndex < 0) {
        palette.push([0, 0, 0, 0]);
        transparentIndex = palette.length - 1;
      }
      gif.writeFrame(index, opts.width, opts.height, {
        palette,
        delay,
        repeat: 0,
        transparent: true,
        transparentIndex,
        dispose: 2,
      });
    } else {
      const palette = quantize(rgba, 256, { format: 'rgb444' });
      const index = applyPalette(rgba, palette, 'rgb444');
      gif.writeFrame(index, opts.width, opts.height, { palette, delay, repeat: 0, dispose: 1 });
    }
    onProgress({ phase: `Encoding GIF frame ${i + 1} / ${frames}`, progress: 0.03 + 0.94 * ((i + 1) / frames) });
    if (i % 2 === 0) await yieldToUi();
  }
  gif.finish();
  onProgress({ phase: 'Done', progress: 1 });
  return {
    bytes: gif.bytes(),
    filename: `${sanitizeFilename(project.name).replace(/ /g, '-')}.gif`,
    mime: 'image/gif',
  };
}

/* ------------------------------------------------------------------ */
/* WebCodecs video encoders                                             */
/* ------------------------------------------------------------------ */

interface PickedVideo {
  codec: string;
  muxerCodec: string;
}

async function pickVideoCodec(format: 'webm' | 'mp4', width: number, height: number, fps: number): Promise<PickedVideo | null> {
  if (format === 'webm') {
    for (const codec of [...VP9_CODECS, ...VP8_CODECS]) {
      if (await videoCodecSupported(codec, width, height, fps)) {
        return { codec, muxerCodec: codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8' };
      }
    }
    return null;
  }
  for (const codec of AVC_CODECS) {
    if (await videoCodecSupported(codec, width, height, fps)) {
      return { codec, muxerCodec: 'avc' };
    }
  }
  return null;
}

async function waitForEncoderQueue(encoder: { encodeQueueSize: number }, max: number): Promise<void> {
  let guard = 0;
  while (encoder.encodeQueueSize > max && guard < 2000) {
    guard += 1;
    await new Promise<void>((resolve) => setTimeout(resolve, 2));
  }
}

async function encodeWithWebCodecs(
  project: Project,
  opts: ExportOptions,
  format: 'webm' | 'mp4',
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult | null> {
  const width = format === 'mp4' ? opts.width - (opts.width % 2) : opts.width;
  const height = format === 'mp4' ? opts.height - (opts.height % 2) : opts.height;
  const picked = await pickVideoCodec(format, width, height, opts.fps);
  if (!picked) return null;

  // Audio: decide whether this export carries a real audio track.
  const mix = await prepareAudioMix(project, opts, onProgress);
  let audioCodecName = '';
  let audioMuxerCodec: 'opus' | 'aac' = 'opus';
  if (mix) {
    const wanted = format === 'webm' ? 'opus' : 'mp4a.40.2';
    if (!(await audioCodecSupported(wanted))) {
      throw new Error(
        format === 'mp4'
          ? 'AAC audio encoding is not available in this WebView. Turn off audio for a silent MP4 or export WebM.'
          : 'Opus audio encoding is not available in this WebView. Turn off audio for a silent export.',
      );
    }
    audioCodecName = wanted;
    audioMuxerCodec = format === 'webm' ? 'opus' : 'aac';
  }

  const frames = frameCountFor(opts);
  const baseName = sanitizeFilename(project.name).replace(/ /g, '-');
  const filename = `${baseName}.${format}`;
  const mime = format === 'webm' ? 'video/webm' : 'video/mp4';
  let target: Mp4Target | WebmTarget;
  let muxer: Mp4Muxer<Mp4Target> | WebmMuxer<WebmTarget>;
  let encodeError: Error | null = null;

  if (format === 'webm') {
    const t = new WebmTarget();
    target = t;
    muxer = new WebmMuxer({
      target: t,
      video: { codec: picked.muxerCodec, width, height, frameRate: opts.fps },
      ...(mix ? { audio: { codec: 'A_OPUS', numberOfChannels: 2, sampleRate: 48000 } } : {}),
      firstTimestampBehavior: 'offset',
    }) as WebmMuxer<WebmTarget>;
  } else {
    const t = new Mp4Target();
    target = t;
    muxer = new Mp4Muxer({
      target: t,
      video: { codec: 'avc', width, height, frameRate: opts.fps },
      ...(mix ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } } : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    }) as Mp4Muxer<Mp4Target>;
  }

  // ---- Audio encode ----
  if (mix) {
    onProgress({ phase: 'Encoding audio', progress: 0.08 });
    try {
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          try {
            (muxer as { addAudioChunk: (c: EncodedAudioChunk, m?: EncodedAudioChunkMetadata) => void }).addAudioChunk(chunk, meta);
          } catch (err) {
            encodeError = err as Error;
          }
        },
        error: (err) => {
          encodeError = err as Error;
        },
      });
      audioEncoder.configure({
        codec: audioCodecName,
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 160000,
      });
      const left = mix.getChannelData(0);
      const right = mix.numberOfChannels > 1 ? mix.getChannelData(1) : left;
      const total = mix.length;
      const block = 4800; // 100 ms
      for (let off = 0; off < total; off += block) {
        throwIfAborted(signal);
        if (encodeError) throw encodeError;
        const n = Math.min(block, total - off);
        const data = new Float32Array(n * 2);
        data.set(left.subarray(off, off + n), 0);
        data.set(right.subarray(off, off + n), n);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: 48000,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((off * 1_000_000) / 48000),
          data,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        await waitForEncoderQueue(audioEncoder, 16);
        onProgress({ phase: 'Encoding audio', progress: 0.08 + 0.22 * ((off + n) / total) });
      }
      await audioEncoder.flush();
      audioEncoder.close();
      if (encodeError) throw encodeError;
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new Error(audioEncodeMessage(format));
    }
  }

  // ---- Video encode ----
  const { canvas, ctx } = makeCanvas(width, height);
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        (muxer as { addVideoChunk: (c: EncodedVideoChunk, m?: EncodedVideoChunkMetadata) => void }).addVideoChunk(chunk, meta);
      } catch (err) {
        encodeError = err as Error;
      }
    },
    error: (err) => {
      encodeError = err as Error;
    },
  });
  videoEncoder.configure({
    codec: picked.codec,
    width,
    height,
    bitrate: videoBitrate(width, height, opts.fps),
    framerate: opts.fps,
    latencyMode: 'quality',
  });
  const keyEvery = Math.max(1, Math.round(opts.fps * 2));
  for (let i = 0; i < frames; i++) {
    throwIfAborted(signal);
    if (encodeError) throw encodeError;
    const t = Math.min(opts.end, opts.start + i / opts.fps);
    const scene = evaluateScene(project, t);
    renderSceneToContext(ctx, scene, width, height, { transparent: false });
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((i * 1_000_000) / opts.fps),
      duration: Math.round(1_000_000 / opts.fps),
    });
    videoEncoder.encode(frame, { keyFrame: i % keyEvery === 0 });
    frame.close();
    await waitForEncoderQueue(videoEncoder, 6);
    onProgress({ phase: `Encoding video frame ${i + 1} / ${frames}`, progress: 0.3 + 0.66 * ((i + 1) / frames) });
    if (i % 2 === 0) await yieldToUi();
  }
  await videoEncoder.flush();
  videoEncoder.close();
  if (encodeError) throw encodeError;
  onProgress({ phase: 'Finalising video', progress: 0.98 });
  muxer.finalize();
  const buffer = (target as Mp4Target | WebmTarget).buffer;
  if (!buffer || buffer.byteLength === 0) throw new Error('The video encoder returned an empty file.');
  onProgress({ phase: 'Done', progress: 1 });
  return { bytes: new Uint8Array(buffer), filename, mime };
}

/* ------------------------------------------------------------------ */
/* MediaRecorder fallback (real-time)                                   */
/* ------------------------------------------------------------------ */

async function encodeRealtime(
  project: Project,
  opts: ExportOptions,
  format: 'webm' | 'mp4',
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const mime = findRealtimeMime(format);
  if (!mime) {
    throw new Error(
      format === 'mp4'
        ? 'MP4 video export is not supported in this WebView. Export WebM with audio, or use the desktop or Android app.'
        : 'Video export is not supported in this WebView.',
    );
  }
  const mix = await prepareAudioMix(project, opts, onProgress);
  const { canvas, ctx } = makeCanvas(opts.width, opts.height);
  const duration = Math.max(0.05, opts.end - opts.start);
  const fps = opts.fps;
  const scene0 = evaluateScene(project, opts.start);
  renderSceneToContext(ctx, scene0, opts.width, opts.height, { transparent: false });

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  const lead = 0.14;
  if (mix) {
    audioCtx = new AudioContext({ sampleRate: 48000 });
    await audioCtx.resume().catch(() => undefined);
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = mix;
    audioSource.connect(dest);
    tracks.push(...dest.stream.getAudioTracks());
  }
  const stream = new MediaStream(tracks);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: videoBitrate(opts.width, opts.height, fps),
    audioBitsPerSecond: 160000,
  });
  const chunks: Blob[] = [];
  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime }));
    recorder.onerror = (e) => reject((e as unknown as { error?: Error }).error ?? new Error('Recording failed'));
  });

  recorder.start(200);
  const startPerf = performance.now() + lead * 1000;
  if (audioCtx && audioSource) audioSource.start(audioCtx.currentTime + lead);

  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) {
        reject(new DOMException('Export cancelled', 'AbortError'));
        return;
      }
      const elapsed = (performance.now() - startPerf) / 1000;
      if (elapsed >= duration) {
        resolve();
        return;
      }
      const t = opts.start + Math.max(0, elapsed);
      const scene = evaluateScene(project, Math.min(opts.end, t));
      renderSceneToContext(ctx, scene, opts.width, opts.height, { transparent: false });
      onProgress({ phase: `Recording frame in real time (${Math.round(Math.max(0, elapsed) * 10) / 10}s / ${Math.round(duration * 10) / 10}s)`, progress: 0.05 + 0.9 * Math.max(0, elapsed / duration) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).catch(async (err) => {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      /* ignore */
    }
    throw err;
  });

  // Let the last frames + audio tail land, then stop.
  await new Promise((r) => setTimeout(r, 120));
  try {
    if (recorder.state !== 'inactive') recorder.stop();
  } catch {
    /* ignore */
  }
  const blob = await finished;
  for (const track of stream.getTracks()) track.stop();
  for (const track of videoStream.getTracks()) track.stop();
  if (audioSource) {
    try {
      audioSource.stop();
    } catch {
      /* ignore */
    }
  }
  if (audioCtx) await audioCtx.close().catch(() => undefined);
  if (blob.size === 0) throw new Error('The recorder returned an empty file.');
  onProgress({ phase: 'Done', progress: 1 });
  const baseName = sanitizeFilename(project.name).replace(/ /g, '-');
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    filename: `${baseName}.${format}`,
    mime: format === 'webm' ? 'video/webm' : 'video/mp4',
  };
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                   */
/* ------------------------------------------------------------------ */

export async function exportProject(
  project: Project,
  opts: ExportOptions,
  onProgress: (p: ExportProgress) => void = () => undefined,
  signal?: AbortSignal,
): Promise<ExportResult> {
  if (!(opts.end > opts.start)) throw new Error('The export range is empty. Set an end time after the start time.');
  if (opts.width < 2 || opts.height < 2) throw new Error('The export size is too small.');
  throwIfAborted(signal);
  onProgress({ phase: 'Loading artwork', progress: 0.01 });
  await preloadImages(project.images);
  // Let the image decode callbacks flush before the first frame.
  await yieldToUi();
  throwIfAborted(signal);

  if (opts.format === 'png') return exportPngSequence(project, opts, onProgress, signal);
  if (opts.format === 'gif') return exportGif(project, opts, onProgress, signal);

  // Video formats
  const format = opts.format;
  if (hasWebCodecs()) {
    const offline = await encodeWithWebCodecs(project, opts, format, onProgress, signal);
    if (offline) return offline;
  }
  return encodeRealtime(project, opts, format, onProgress, signal);
}
