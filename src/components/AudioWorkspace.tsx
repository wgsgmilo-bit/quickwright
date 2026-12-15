import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { ClipInspector, Toggle } from './Inspectors';
import { useStore } from '../store';
import {
  AudioEngine,
  audioEngine,
  buildAudioAssetFromBlob,
  buildAudioAssetFromFile,
} from '../lib/audioEngine';
import { pickFiles } from '../lib/fileio';
import { detectBeats, type DetectedBeat } from '../lib/beat';
import { clamp } from '../lib/math';
import type { AudioClip, BeatGrid } from '../lib/types';

const AUDIO_IMPORT_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac';

function fmtClock(t: number): string {
  const safe = Math.max(0, t);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Live spectrum (FL-style segmented bars + reflections)               */
/* ------------------------------------------------------------------ */

const SPECTRUM_BARS = 32;

function drawSpectrum(
  canvas: HTMLCanvasElement,
  levels: number[],
  peaks: number[],
  wCss: number,
  hCss: number,
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.floor(wCss));
  const h = Math.max(2, Math.floor(hCss));
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const padX = 6;
  const baseY = h - 26;
  const topY = 10;
  const maxBarH = Math.max(20, baseY - topY);
  const gap = 3;
  const barW = Math.max(2, (w - padX * 2 - gap * (SPECTRUM_BARS - 1)) / SPECTRUM_BARS);
  const segH = 4;
  const segGap = 2;
  const maxSegs = Math.max(4, Math.floor(maxBarH / (segH + segGap)));

  // Baseline.
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(padX, baseY + 0.5, w - padX * 2, 1);

  for (let i = 0; i < SPECTRUM_BARS; i++) {
    const x = padX + i * (barW + gap);
    const level = clamp(levels[i] ?? 0, 0, 1);
    const peak = clamp(peaks[i] ?? 0, 0, 1);
    const lit = Math.round(level * maxSegs);
    const peakSeg = Math.round(peak * maxSegs);

    // Lit segments.
    for (let sIdx = 0; sIdx < lit; sIdx++) {
      const y = baseY - (sIdx + 1) * segH - sIdx * segGap;
      const zone = (sIdx + 0.5) / maxSegs;
      ctx.fillStyle = zone < 0.52 ? '#c8ff4d' : zone < 0.8 ? '#6ff2c0' : zone < 0.93 ? '#57e6ff' : '#ff7bd5';
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, segH, 1.4);
      ctx.fill();
    }
    // Peak cap.
    if (peak > 0.02 && peakSeg > 0) {
      const py = baseY - (peakSeg + 1) * segH - peakSeg * segGap - 1;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = peakSeg / maxSegs > 0.86 ? '#ffffff' : '#e9ffb0';
      ctx.fillRect(x, py, barW, 2);
    }
    // Reflection below the baseline.
    const refl = Math.min(lit, Math.floor(24 / (segH + segGap)));
    for (let sIdx = 0; sIdx < refl; sIdx++) {
      const y = baseY + 3 + sIdx * (segH + segGap);
      const zone = (sIdx + 0.5) / maxSegs;
      ctx.globalAlpha = Math.max(0, 0.2 - sIdx * 0.02);
      ctx.fillStyle = zone < 0.52 ? '#c8ff4d' : '#57e6ff';
      ctx.beginPath();
      ctx.roundRect(x, y, barW, segH, 1.4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function LiveMixer() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const playing = useStore((s) => s.playing);
  const loop = useStore((s) => s.loop);
  const time = useStore((s) => s.time);
  const togglePlay = useStore((s) => s.togglePlay);
  const stop = useStore((s) => s.stop);
  const toggleLoop = useStore((s) => s.toggleLoop);
  const clips = useStore((s) => s.project.audioClips);
  const [isRec, setIsRec] = useState(audioEngine.isRecording());

  // Track recording state changes (the button lives in the Recorder card).
  useEffect(() => {
    const id = window.setInterval(() => {
      const r = audioEngine.isRecording();
      setIsRec((prev) => (prev === r ? prev : r));
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let raf = 0;
    const levels = new Array<number>(SPECTRUM_BARS).fill(0);
    const peaks = new Array<number>(SPECTRUM_BARS).fill(0);
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const canvas = canvasRef.current;
      if (canvas) {
        const isPlaying = audioEngine.isPlaying();
        const isRecording = audioEngine.isRecording();
        const analyser = isPlaying
          ? audioEngine.getPlaybackAnalyser()
          : isRecording
            ? audioEngine.getRecordingAnalyser()
            : null;
        const target = analyser
          ? AudioEngine.readSpectrum(analyser, SPECTRUM_BARS)
          : new Array<number>(SPECTRUM_BARS).fill(0);

        // Subtle beat pulse on low bars so the mix visibly punches with the kick.
        if (analyser && isPlaying) {
          const st = useStore.getState();
          const grid = st.project.beatGrid;
          if (grid && grid.beats.length > 0) {
            let near = false;
            for (const b of grid.beats) {
              if (Math.abs(b - st.time) < 0.085) {
                near = true;
                break;
              }
              if (b > st.time + 0.1) break;
            }
            if (near) {
              for (let i = 0; i < 10; i++) target[i] = Math.min(1, target[i] + 0.16 * (1 - i / 12));
            }
          }
        }

        for (let i = 0; i < SPECTRUM_BARS; i++) {
          const t = target[i] ?? 0;
          if (t > levels[i]) levels[i] = levels[i] * 0.3 + t * 0.7;
          else levels[i] = Math.max(0, levels[i] * Math.pow(0.12, dt) + t * 0.08);
          if (levels[i] > peaks[i]) peaks[i] = levels[i];
          else peaks[i] = Math.max(levels[i], peaks[i] - dt * 0.32);
        }
        const wCss = wrapRef.current?.clientWidth ?? 420;
        const hCss = wrapRef.current?.clientHeight ?? 160;
        drawSpectrum(canvas, levels, peaks, wCss, hCss);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const audible = clips.filter((c) => !c.muted).length;

  return (
    <div className="audio-card audio-card--mixer">
      <div className="audio-card__head">
        <div>
          <h3>
            <Icon name="waveform" size={16} /> Live mixer
          </h3>
          <p>{playing ? 'Playing the mix — levels follow your audio in real time.' : 'Spectrum and level meter react while the animation plays.'}</p>
        </div>
        <div className="mini-transport">
          <button type="button" className="icon-btn icon-btn--sm" onClick={stop} title="Stop and return to start">
            <Icon name="stop" size={14} />
          </button>
          <button type="button" className="transport-play transport-play--sm" onClick={togglePlay} title={playing ? 'Pause' : 'Play'}>
            <Icon name={playing ? 'pause' : 'play'} size={15} />
          </button>
          <button type="button" className={`icon-btn icon-btn--sm ${loop ? 'is-active' : ''}`} onClick={toggleLoop} title="Loop playback">
            <Icon name="loop" size={15} />
          </button>
          <span className="timecode timecode--small">{fmtClock(time)}</span>
        </div>
      </div>

      <div className="mixer-body">
        <div className="spectrum-wrap" ref={wrapRef}>
          <canvas ref={canvasRef} className="spectrum-canvas" />
          <div className="spectrum-freq" aria-hidden="true">
            <span>60</span>
            <span>250</span>
            <span>1k</span>
            <span>4k</span>
            <span>12k Hz</span>
          </div>
          {!playing && !isRec && (
            <div className="spectrum-idle">
              <Icon name="headphones" size={18} />
              <span>Press play to see the mix come alive</span>
            </div>
          )}
        </div>
        <div className="mixer-meta">
          <div className="mixer-badge">
            <span className={`dot ${playing ? 'dot--lime dot--pulse' : isRec ? 'dot--pink dot--pulse' : ''}`} />
            {playing ? 'Playback' : isRec ? 'Recording' : 'Idle'}
          </div>
          <div className="mixer-stat">
            <strong>{clips.length}</strong>
            <span>clips · {audible} audible</span>
          </div>
          <div className="mixer-stat">
            <strong>{clips.some((c) => c.solo) ? 'SOLO' : 'MIX'}</strong>
            <span>{clips.some((c) => c.solo) ? 'solo mode active' : 'all unmuted clips'}</span>
          </div>
          <p className="mixer-tip">The analyser runs on the master bus, so fades, volume, mute and solo are all reflected here.</p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Recorder                                                            */
/* ------------------------------------------------------------------ */

function RecorderCard() {
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'stopping'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<PermissionState | 'unknown'>('unknown');
  const startedRef = useRef(0);

  const refreshPermission = useCallback(async () => {
    const p = await audioEngine.getMicrophonePermission();
    setPermission(p);
  }, []);

  useEffect(() => {
    void refreshPermission();
    return () => {
      if (audioEngine.isRecording()) audioEngine.cancelRecording();
    };
  }, [refreshPermission]);

  useEffect(() => {
    if (status !== 'recording') return;
    const id = window.setInterval(() => {
      setElapsed((performance.now() - startedRef.current) / 1000);
    }, 80);
    return () => window.clearInterval(id);
  }, [status]);

  const start = async () => {
    setError(null);
    if (useStore.getState().playing) useStore.getState().setPlaying(false);
    setStatus('starting');
    try {
      await audioEngine.startRecording();
      startedRef.current = performance.now();
      setElapsed(0);
      setStatus('recording');
      void refreshPermission();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the microphone.');
      setStatus('idle');
      void refreshPermission();
    }
  };

  const finish = async () => {
    setStatus('stopping');
    try {
      const { blob } = await audioEngine.stopRecording();
      const existing = Object.values(useStore.getState().project.audioAssets).filter((a) => a.name.startsWith('Voice take')).length;
      const asset = await buildAudioAssetFromBlob(blob, `Voice take ${existing + 1}`);
      const at = useStore.getState().time;
      useStore.getState().importAudioAsset(asset, at);
      useStore.getState().showToast(`Voice take added on lane at ${at.toFixed(2)}s`, 'success');
      setStatus('idle');
      setElapsed(0);
      void refreshPermission();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the recording.');
      setStatus('idle');
    }
  };

  const cancel = () => {
    audioEngine.cancelRecording();
    setStatus('idle');
    setElapsed(0);
    setError(null);
  };

  const recording = status === 'recording';
  const permLabel =
    permission === 'granted'
      ? 'Microphone allowed'
      : permission === 'denied'
        ? 'Microphone blocked'
        : permission === 'prompt'
          ? 'Permission will be asked'
          : 'Permission checked on record';

  return (
    <div className="audio-card audio-card--rec">
      <div className="audio-card__head">
        <div>
          <h3>
            <Icon name="mic" size={16} /> Record voice
          </h3>
          <p>Capture a voice line, sound effect or scratch track straight onto the timeline.</p>
        </div>
        <span className={`perm-badge perm-badge--${permission}`}>
          <Icon name={permission === 'denied' ? 'micOff' : 'mic'} size={13} /> {permLabel}
        </span>
      </div>

      <div className="rec-body">
        <button
          type="button"
          className={`rec-btn ${recording ? 'is-recording' : ''}`}
          onClick={recording ? finish : start}
          disabled={status === 'starting' || status === 'stopping'}
          aria-label={recording ? 'Stop recording' : 'Start recording'}
          title={recording ? 'Stop and add to timeline' : 'Start recording from the microphone'}
        >
          <span className="rec-btn__ring" />
          <span className="rec-btn__core">
            <Icon name={recording ? 'stop' : 'mic'} size={26} />
          </span>
        </button>
        <div className="rec-info">
          <strong className="rec-state">
            {status === 'starting'
              ? 'Waiting for microphone permission…'
              : status === 'stopping'
                ? 'Saving take…'
                : recording
                  ? `Recording… ${elapsed.toFixed(1)}s`
                  : 'Ready to record'}
          </strong>
          <p>
            {recording
              ? 'Speak clearly — live input shows in the mixer above. Press stop to add the take at the playhead.'
              : 'Tap the microphone to start. Your device asks for microphone permission the first time. On Android you can change it later in Settings → Apps → Quickwright → Permissions.'}
          </p>
          {recording && (
            <button type="button" className="btn btn--ghost btn--xs" onClick={cancel}>
              <Icon name="close" size={13} /> Discard take
            </button>
          )}
        </div>
      </div>

      {recording && (
        <div className="rec-live" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => (
            <span key={i} style={{ animationDelay: `${(i % 7) * 0.09}s` }} />
          ))}
        </div>
      )}
      {error && (
        <div className="callout callout--error" role="alert">
          <Icon name="micOff" size={15} />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tracks list                                                         */
/* ------------------------------------------------------------------ */

function TracksCard({ onImport, importing }: { onImport: () => void; importing: boolean }) {
  const clips = useStore((s) => s.project.audioClips);
  const assets = useStore((s) => s.project.audioAssets);
  const selectedClipId = useStore((s) => s.selectedClipId);

  return (
    <div className="audio-card">
      <div className="audio-card__head">
        <div>
          <h3>
            <Icon name="music" size={16} /> Audio tracks
          </h3>
          <p>Voices, sound effects and songs. Each clip lives on its own lane so nothing overlaps.</p>
        </div>
        <button type="button" className="btn btn--primary btn--sm" onClick={onImport} disabled={importing}>
          <Icon name="upload" size={14} /> {importing ? 'Importing…' : 'Import audio'}
        </button>
      </div>
      {clips.length === 0 ? (
        <div className="audio-empty">
          <span className="audio-empty__icon">
            <Icon name="waveform" size={22} />
          </span>
          <div>
            <strong>No audio yet</strong>
            <p>Import an MP3, WAV, OGG, M4A or WebM file, or record a voice take above. Tracks appear on the timeline at the playhead.</p>
          </div>
        </div>
      ) : (
        <div className="track-cards">
          {clips.map((c) => {
            const asset = assets[c.assetId];
            const len = Math.max(0.05, (asset?.duration ?? 0) - c.trimStart - c.trimEnd);
            return (
              <AudioClipRow
                key={c.id}
                clip={c}
                totalDuration={asset?.duration ?? 0}
                len={len}
                selected={selectedClipId === c.id}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function AudioClipRow({ clip, len, totalDuration, selected }: { clip: AudioClip; len: number; totalDuration: number; selected: boolean }) {
  const update = (patch: Partial<AudioClip>, coalesce?: string) =>
    useStore.getState().updateAudioClip(clip.id, patch, coalesce ? { coalesce } : undefined);
  return (
    <div
      className={`track-row ${selected ? 'is-selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => {
        useStore.getState().selectClip(clip.id);
        useStore.getState().selectPart(null);
      }}
      onDoubleClick={() => useStore.getState().setTime(clip.start)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') useStore.getState().selectClip(clip.id);
      }}
      title="Click to edit this clip · double-click to jump to it"
    >
      <span className="track-row__stripe" style={{ background: clip.color }} />
      <span className="track-row__icon" style={{ color: clip.color }}>
        <Icon name={clip.name.toLowerCase().startsWith('voice') ? 'mic' : 'headphones'} size={15} />
      </span>
      <span className="track-row__text">
        <strong>{clip.name}</strong>
        <em>
          starts {clip.start.toFixed(2)}s · {len.toFixed(2)}s of {totalDuration.toFixed(2)}s · lane {clip.lane + 1}
        </em>
      </span>
      <button
        type="button"
        className={`tiny-btn ${clip.muted ? 'is-on' : ''}`}
        title={clip.muted ? 'Unmute' : 'Mute'}
        onClick={(e) => {
          e.stopPropagation();
          update({ muted: !clip.muted });
        }}
      >
        <Icon name={clip.muted ? 'volumeMute' : 'volume'} size={14} />
      </button>
      <button
        type="button"
        className={`tiny-btn tiny-btn--solo ${clip.solo ? 'is-on' : ''}`}
        title={clip.solo ? 'Unsolo' : 'Solo'}
        onClick={(e) => {
          e.stopPropagation();
          update({ solo: !clip.solo });
        }}
      >
        S
      </button>
      <button
        type="button"
        className="icon-btn icon-btn--xs icon-btn--danger"
        title="Delete clip"
        onClick={(e) => {
          e.stopPropagation();
          useStore.getState().deleteAudioClip(clip.id);
          useStore.getState().showToast('Audio clip removed', 'info');
        }}
      >
        <Icon name="trash" size={14} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Beat detection panel                                                */
/* ------------------------------------------------------------------ */

function buildManualGrid(bpm: number, offset: number, duration: number): BeatGrid {
  const period = 60 / Math.max(20, bpm);
  const beats: number[] = [];
  let t = offset;
  let guard = 0;
  while (t <= duration + 0.001 && guard < 5000) {
    if (t >= -0.001) beats.push(Math.round(Math.max(0, t) * 1000) / 1000);
    t += period;
    guard++;
  }
  return { bpm: Math.round(bpm * 100) / 100, offset: Math.round(offset * 1000) / 1000, beats };
}

function BeatPanel() {
  const project = useStore((s) => s.project);
  const selectedClipId = useStore((s) => s.selectedClipId);
  const clips = project.audioClips;
  const grid = project.beatGrid;
  const [sourceId, setSourceId] = useState<string>(selectedClipId ?? clips[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [detected, setDetected] = useState<DetectedBeat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualBpm, setManualBpm] = useState<number>(grid?.bpm ?? 120);
  const [manualOffset, setManualOffset] = useState<number>(grid?.offset ?? 0);

  useEffect(() => {
    if (selectedClipId && clips.some((c) => c.id === selectedClipId)) setSourceId(selectedClipId);
    else if (!clips.some((c) => c.id === sourceId)) setSourceId(clips[0]?.id ?? '');
  }, [selectedClipId, clips, sourceId]);

  const sourceClip = clips.find((c) => c.id === sourceId) ?? clips[0];

  const detect = async () => {
    setError(null);
    if (!sourceClip) {
      setError('Import or record a clip first, then Quickwright can listen for its beat.');
      return;
    }
    const asset = project.audioAssets[sourceClip.assetId];
    if (!asset) {
      setError('The selected clip has no audio file.');
      return;
    }
    setBusy(true);
    try {
      const buffer = await audioEngine.ensureBuffer(asset);
      const channels: Float32Array[] = [];
      for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
      const result = await new Promise<DetectedBeat>((resolve) => {
        // Yield a frame so the busy state paints before the analysis loop.
        window.setTimeout(() => resolve(detectBeats(channels, buffer.sampleRate, buffer.duration)), 30);
      });
      setDetected(result);
      if (!result.bpm || result.beats.length === 0) {
        setError('No steady beat was found in that clip. Try a rhythmic clip, or build a grid from a BPM value.');
        return;
      }
      const audibleEnd = Math.min(asset.duration - sourceClip.trimEnd, asset.duration);
      const duration = project.settings.duration;
      const shifted = result.beats
        .filter((b) => b >= sourceClip.trimStart - 0.02 && b <= audibleEnd + 0.02)
        .map((b) => Math.round((sourceClip.start + (b - sourceClip.trimStart)) * 1000) / 1000)
        .filter((b) => b >= 0 && b <= duration + 0.005);
      const offset = clamp(sourceClip.start + (result.offset - sourceClip.trimStart), 0, duration);
      const nextGrid: BeatGrid = {
        bpm: result.bpm,
        offset: Math.round(offset * 1000) / 1000,
        beats: shifted,
        sourceClipId: sourceClip.id,
      };
      useStore.getState().setBeatGrid(nextGrid, { enableSnap: true });
      setManualBpm(result.bpm);
      setManualOffset(nextGrid.offset);
      useStore.getState().showToast(`Beat detected: ${result.bpm.toFixed(1)} BPM · ${shifted.length} beats`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beat detection failed for this clip.');
    } finally {
      setBusy(false);
    }
  };

  const applyManual = () => {
    const bpm = clamp(Number.isFinite(manualBpm) ? manualBpm : 120, 30, 300);
    const offset = clamp(Number.isFinite(manualOffset) ? manualOffset : 0, 0, project.settings.duration);
    const next = buildManualGrid(bpm, offset, project.settings.duration);
    useStore.getState().setBeatGrid(next, { enableSnap: true });
    setDetected(null);
    useStore.getState().showToast(`Beat grid rebuilt at ${next.bpm} BPM`, 'success');
  };

  return (
    <div className="audio-card audio-card--beat">
      <div className="audio-card__head">
        <div>
          <h3>
            <Icon name="timer" size={16} /> Beat detection
          </h3>
          <p>Find the tempo, drop beat markers on the ruler, and magnetise keyframes to the beat.</p>
        </div>
        {grid && (
          <div className="bpm-display" title="Current beat grid">
            <strong>{Math.round(grid.bpm)}</strong>
            <span>BPM</span>
          </div>
        )}
      </div>

      <div className="beat-source">
        <label className="field field--wide">
          <span className="field__label">Detect from clip</span>
          <div className="field__control">
            <select className="select" value={sourceClip?.id ?? ''} onChange={(e) => setSourceId(e.target.value)} disabled={clips.length === 0}>
              {clips.length === 0 && <option value="">No audio clips yet</option>}
              {clips.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · starts {c.start.toFixed(1)}s
                </option>
              ))}
            </select>
          </div>
        </label>
        <button type="button" className="btn btn--primary btn--sm" onClick={detect} disabled={busy || clips.length === 0}>
          <Icon name="sparkles" size={14} /> {busy ? 'Listening…' : 'Detect beat'}
        </button>
      </div>

      {error && (
        <div className="callout callout--error" role="alert">
          <Icon name="info" size={14} />
          <span>{error}</span>
        </div>
      )}

      {grid ? (
        <div className="beat-grid-info">
          <div className="beat-stat">
            <span>Tempo</span>
            <strong>{grid.bpm.toFixed(1)} BPM</strong>
          </div>
          <div className="beat-stat">
            <span>Beat markers</span>
            <strong>{grid.beats.length}</strong>
          </div>
          <div className="beat-stat">
            <span>First beat</span>
            <strong>{grid.offset.toFixed(2)}s</strong>
          </div>
          <div className="beat-stat">
            <span>Source</span>
            <strong>{clips.find((c) => c.id === grid.sourceClipId)?.name ?? 'Manual BPM'}</strong>
          </div>
        </div>
      ) : (
        <p className="audio-hint">
          <Icon name="info" size={14} /> No beat grid yet. Detect from a clip or build a grid from a BPM value. Beat ticks show on the timeline ruler.
        </p>
      )}

      {detected && detected.bpm > 0 && (
        <p className="audio-hint">
          <Icon name="check" size={14} /> Last analysis: {detected.bpm.toFixed(1)} BPM, confidence {Math.round(detected.confidence * 100)}%.
        </p>
      )}

      <div className="beat-manual">
        <span className="beat-manual__title">Manual grid</span>
        <label className="field">
          <span className="field__label">BPM</span>
          <div className="field__control">
            <input
              className="input input--num"
              type="number"
              min={30}
              max={300}
              step={0.5}
              value={manualBpm}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) setManualBpm(v);
              }}
            />
          </div>
        </label>
        <label className="field">
          <span className="field__label">Offset s</span>
          <div className="field__control">
            <input
              className="input input--num"
              type="number"
              min={0}
              max={project.settings.duration}
              step={0.05}
              value={manualOffset}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) setManualOffset(v);
              }}
            />
          </div>
        </label>
        <button type="button" className="btn btn--soft btn--sm" onClick={applyManual}>
          <Icon name="grid" size={14} /> Build grid
        </button>
      </div>

      <div className="beat-actions">
        <div className="switch-row">
          <Toggle
            checked={project.beatSnap}
            onChange={() => useStore.getState().toggleBeatSnap()}
            label="Snap keyframes to the beat"
          />
          <span>
            <strong>Snap to beat</strong>
            <em>Keyframes, clips and the playhead magnetise to beats and markers.</em>
          </span>
        </div>
        <button
          type="button"
          className="btn btn--ghost btn--sm btn--danger-ghost"
          disabled={!grid}
          onClick={() => {
            useStore.getState().setBeatGrid(null);
            setDetected(null);
            useStore.getState().showToast('Beat grid cleared', 'info');
          }}
        >
          <Icon name="trash" size={14} /> Clear grid
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Audio workspace                                                     */
/* ------------------------------------------------------------------ */

export function AudioWorkspace() {
  const [importing, setImporting] = useState(false);
  const clipCount = useStore((s) => s.project.audioClips.length);
  const beatSnap = useStore((s) => s.project.beatSnap);

  const importAudio = async () => {
    setImporting(true);
    try {
      const files = await pickFiles(AUDIO_IMPORT_ACCEPT, true);
      let ok = 0;
      for (const f of files) {
        try {
          const asset = await buildAudioAssetFromFile(f);
          useStore.getState().importAudioAsset(asset, useStore.getState().time);
          ok += 1;
        } catch (err) {
          useStore.getState().showToast(err instanceof Error ? err.message : `Could not import ${f.name}`, 'error');
        }
      }
      if (ok > 0) useStore.getState().showToast(`${ok} audio file${ok > 1 ? 's' : ''} imported`, 'success');
    } finally {
      setImporting(false);
    }
  };

  return (
    <section className="audio-workspace" aria-label="Audio studio">
      <div className="audio-head">
        <div>
          <h2>
            Audio Studio <span className="badge badge--lime">Web Audio</span>
          </h2>
          <p>Import voices, SFX and songs or record from the microphone, shape them on lanes, then lock your animation to the beat.</p>
        </div>
        <div className="audio-head__actions">
          <span className="badge badge--muted">{clipCount} clip{clipCount === 1 ? '' : 's'}</span>
          <span className={`badge ${beatSnap ? 'badge--cyan' : 'badge--muted'}`}>
            <Icon name="magnet" size={12} /> {beatSnap ? 'Beat snap on' : 'Beat snap off'}
          </span>
          <button type="button" className="btn btn--primary btn--sm" onClick={importAudio} disabled={importing}>
            <Icon name="upload" size={14} /> {importing ? 'Importing…' : 'Import audio'}
          </button>
        </div>
      </div>

      <div className="audio-grid">
        <div className="audio-col">
          <LiveMixer />
          <RecorderCard />
          <TracksCard onImport={importAudio} importing={importing} />
        </div>
        <div className="audio-col">
          <BeatPanel />
          <div className="audio-card audio-card--clip">
            <div className="audio-card__head">
              <div>
                <h3>
                  <Icon name="sliders" size={16} /> Clip settings
                </h3>
                <p>Volume, fades, trim and lane for the selected clip.</p>
              </div>
            </div>
            <div className="clip-inspector-host">
              <ClipInspector />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export { AUDIO_IMPORT_ACCEPT };
