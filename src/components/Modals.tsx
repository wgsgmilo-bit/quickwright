import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { LogoMark } from './Logo';
import { NumInput, Toggle } from './Inspectors';
import { APP_VERSION, CREATOR_CREDIT, CREATOR_GITHUB, REPO_URL } from './Chrome';
import { useStore, type MobileSheet, type StageViewMode, type TabId } from '../store';
import { ASPECT_PRESETS, aspectDimensions } from '../lib/templates';
import {
  BODY_TYPE_INFO,
  type AspectPreset,
  type BodyType,
} from '../lib/types';
import { isTauriApp, saveBinaryFile } from '../lib/fileio';
import {
  detectExportCapabilities,
  exportProject,
  type ExportCapabilities,
  type ExportFormat,
  type ExportProgress,
  type FormatCapability,
} from '../lib/exporters';

/* ------------------------------------------------------------------ */
/* Modal shell                                                         */
/* ------------------------------------------------------------------ */

function Modal({
  title,
  subtitle,
  icon,
  size = 'md',
  children,
  footer,
  closable = true,
  className,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
  footer?: ReactNode;
  closable?: boolean;
  className?: string;
}) {
  const closeModal = useStore((s) => s.closeModal);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closable) {
        e.stopPropagation();
        e.preventDefault();
        useStore.getState().closeModal();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [closable]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && closable) closeModal();
      }}
      onTouchStart={(e) => {
        if (e.target === e.currentTarget && closable) closeModal();
      }}
    >
      <div className={`modal modal--${size} glass ${className ?? ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal__head">
          <div className="modal__heading">
            {icon ? (
              <span className="modal__icon">
                <Icon name={icon} size={18} />
              </span>
            ) : null}
            <div>
              <h2>{title}</h2>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
          </div>
          {closable ? (
            <button type="button" className="icon-btn icon-btn--sm modal__close" aria-label="Close dialog" onClick={() => useStore.getState().closeModal()}>
              <Icon name="close" size={17} />
            </button>
          ) : null}
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared body type picker                                             */
/* ------------------------------------------------------------------ */

const BODY_FEATURES: Record<BodyType, string[]> = {
  regular: ['Head + face', 'Torso', 'Both arms', 'Both legs', 'Custom extras'],
  noArms: ['Head + face', 'Torso', 'Both legs', 'Custom extras'],
  objectShow: ['No head', 'Face inside body', 'Toggleable limbs', 'Custom extras'],
};

const BODY_TYPE_ICONS: Record<BodyType, IconName> = { regular: 'rig', noArms: 'skeleton', objectShow: 'cube' };

function BodyTypeCards({ value, onChange }: { value: BodyType; onChange: (v: BodyType) => void }) {
  return (
    <div className="type-grid" role="radiogroup" aria-label="Body type">
      {(Object.keys(BODY_TYPE_INFO) as BodyType[]).map((bt) => {
        const info = BODY_TYPE_INFO[bt];
        const active = value === bt;
        return (
          <button
            key={bt}
            type="button"
            role="radio"
            aria-checked={active}
            className={`type-card ${active ? 'is-active' : ''}`}
            onClick={() => onChange(bt)}
          >
            <span className="type-card__icon">
              <Icon name={BODY_TYPE_ICONS[bt]} size={20} />
            </span>
            <span className="type-card__name">
              {info.name}
              <em>{info.tagline}</em>
            </span>
            <p>{info.description}</p>
            <span className="type-card__chips">
              {BODY_FEATURES[bt].map((f) => (
                <span key={f}>{f}</span>
              ))}
            </span>
            <span className="type-card__radio">{active ? <Icon name="check" size={13} /> : null}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* New project                                                         */
/* ------------------------------------------------------------------ */

function NewProjectModal() {
  const [mode, setMode] = useState<'blank' | 'demo'>('blank');
  const [name, setName] = useState('My Animation');
  const [bodyType, setBodyType] = useState<BodyType>('regular');
  const [aspect, setAspect] = useState<AspectPreset>('16:9');
  const [customW, setCustomW] = useState(1280);
  const [customH, setCustomH] = useState(720);
  const [fps, setFps] = useState(30);
  const [duration, setDuration] = useState(6);

  const dims = aspectDimensions(aspect, customW, customH);

  const submit = () => {
    const st = useStore.getState();
    if (mode === 'demo') {
      st.loadStarterProject();
      st.setTab('animate');
      return;
    }
    st.newBlankProject(name.trim() || 'My Animation', bodyType, aspect, customW, customH);
    st.updateSettings({ fps, duration });
    st.setTab('rig');
    st.showToast('Blank project created. Select a part and import its artwork.', 'success');
  };

  return (
    <Modal
      title="New project"
      subtitle="Start fresh with your own character, or reload the three-character demo studio."
      icon="sparkles"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => useStore.getState().closeModal()}>
            Cancel
          </button>
          <span className="tl-spacer" />
          <button type="button" className="btn btn--primary btn--md" onClick={submit}>
            <Icon name={mode === 'demo' ? 'play' : 'plus'} size={15} />
            {mode === 'demo' ? 'Load demo studio' : 'Create blank project'}
          </button>
        </>
      }
    >
      <div className="mode-pick" role="radiogroup" aria-label="Project starting point">
        <button type="button" role="radio" aria-checked={mode === 'blank'} className={`mode-card ${mode === 'blank' ? 'is-active' : ''}`} onClick={() => setMode('blank')}>
          <span className="mode-card__icon">
            <Icon name="plus" size={20} />
          </span>
          <strong>Blank canvas</strong>
          <p>Pick a body type, aspect ratio and FPS. A rig scaffold is built ready for your images.</p>
          <span className="mode-card__radio">{mode === 'blank' ? <Icon name="check" size={12} /> : null}</span>
        </button>
        <button type="button" role="radio" aria-checked={mode === 'demo'} className={`mode-card ${mode === 'demo' ? 'is-active' : ''}`} onClick={() => setMode('demo')}>
          <span className="mode-card__icon mode-card__icon--pink">
            <Icon name="sparkles" size={20} />
          </span>
          <strong>Demo studio</strong>
          <p>Welcome project with Pip (Regular), Noa (No Arms) and Orby (Object Show), demo beat, backgrounds and animation.</p>
          <span className="mode-card__radio">{mode === 'demo' ? <Icon name="check" size={12} /> : null}</span>
        </button>
      </div>

      {mode === 'blank' ? (
        <>
          <label className="field field--wide">
            <span className="field__label">Project name</span>
            <div className="field__control">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="My Animation" maxLength={80} />
            </div>
          </label>

          <div className="form-section">
            <h4>Body type for your first character</h4>
            <BodyTypeCards value={bodyType} onChange={setBodyType} />
            <p className="form-hint">Every body type can add custom extra parts later (tail, hat, prop, ears…).</p>
          </div>

          <div className="form-section">
            <h4>Aspect ratio &amp; size</h4>
            <div className="aspect-grid" role="radiogroup" aria-label="Aspect ratio">
              {ASPECT_PRESETS.map((p) => {
                const r = p.key === 'custom' ? customW / Math.max(1, customH) : (p.width ?? 16) / (p.height ?? 9);
                const bw = r >= 1 ? 24 : 24 * r;
                const bh = r >= 1 ? 24 / r : 24;
                return (
                  <button
                    key={p.key}
                    type="button"
                    role="radio"
                    aria-checked={aspect === p.key}
                    className={`aspect-chip ${aspect === p.key ? 'is-active' : ''}`}
                    onClick={() => setAspect(p.key)}
                    title={`${p.label} — ${p.hint}`}
                  >
                    <span className="aspect-chip__box">
                      <span style={{ width: bw, height: bh }} />
                    </span>
                    <strong>{p.label}</strong>
                    <em>{p.hint}</em>
                  </button>
                );
              })}
            </div>
            {aspect === 'custom' ? (
              <div className="field-grid">
                <label className="field">
                  <span className="field__label">Width</span>
                  <div className="field__control">
                    <NumInput value={customW} min={64} max={4096} step={10} precision={0} onCommit={(v) => setCustomW(Math.round(v))} />
                  </div>
                </label>
                <label className="field">
                  <span className="field__label">Height</span>
                  <div className="field__control">
                    <NumInput value={customH} min={64} max={4096} step={10} precision={0} onCommit={(v) => setCustomH(Math.round(v))} />
                  </div>
                </label>
              </div>
            ) : (
              <p className="form-hint">
                Canvas will be <strong>{dims.width} × {dims.height} px</strong>. You can change size, ratio and orientation later in project settings.
              </p>
            )}
          </div>

          <div className="form-section">
            <h4>Timing</h4>
            <div className="field-grid">
              <label className="field">
                <span className="field__label">Frame rate</span>
                <div className="field__control">
                  <NumInput value={fps} min={1} max={60} step={1} precision={0} suffix="fps" onCommit={(v) => setFps(Math.round(v))} />
                </div>
              </label>
              <label className="field">
                <span className="field__label">Length</span>
                <div className="field__control">
                  <NumInput value={duration} min={0.5} max={600} step={0.5} precision={2} suffix="s" onCommit={(v) => setDuration(v)} />
                </div>
              </label>
            </div>
            <div className="chip-row">
              {[12, 24, 30, 60].map((f) => (
                <button key={f} type="button" className={`btn btn--chip btn--xs ${fps === f ? 'is-active' : ''}`} onClick={() => setFps(f)}>
                  {f} fps
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="demo-summary">
          <div className="demo-summary__chars">
            {[
              { name: 'Pip', type: 'Regular', icon: 'rig' as IconName, color: '#c8ff4d' },
              { name: 'Noa', type: 'No Arms', icon: 'skeleton' as IconName, color: '#57e6ff' },
              { name: 'Orby', type: 'Object Show', icon: 'cube' as IconName, color: '#ff63b8' },
            ].map((c) => (
              <div className="demo-char" key={c.name}>
                <span className="demo-char__icon" style={{ color: c.color }}>
                  <Icon name={c.icon} size={20} />
                </span>
                <strong>{c.name}</strong>
                <em>{c.type}</em>
              </div>
            ))}
          </div>
          <ul className="tick-list">
            <li><Icon name="check" size={14} /> 1280 × 720, 30 fps, 6 seconds, three layered parallax backgrounds</li>
            <li><Icon name="check" size={14} /> Animated starter tracks: part poses, IK targets, face swaps, Orby body swaps and camera moves</li>
            <li><Icon name="check" size={14} /> A synthesized 120 BPM demo beat, beats grid and timeline markers</li>
            <li><Icon name="check" size={14} /> Body-swap demo on Orby (Closed ↔ Open) with matching face shapes</li>
          </ul>
          <p className="form-hint">Loading the demo replaces the current project. Save your current work as a .qwr file first if you want to keep it.</p>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* New character                                                       */
/* ------------------------------------------------------------------ */

function NewCharacterModal() {
  const [name, setName] = useState('');
  const [bodyType, setBodyType] = useState<BodyType>('regular');
  const charCount = useStore((s) => s.project.characters.length);

  const submit = () => {
    const st = useStore.getState();
    st.addCharacter(name.trim() || `Character ${charCount + 1}`, bodyType);
    st.closeModal();
    st.setTab('rig');
  };

  return (
    <Modal
      title="Add character"
      subtitle="Choose a body type. A scaffold rig with placeholder parts is created for you."
      icon="user"
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => useStore.getState().closeModal()}>
            Cancel
          </button>
          <span className="tl-spacer" />
          <button type="button" className="btn btn--primary btn--md" onClick={submit}>
            <Icon name="plus" size={15} /> Add character
          </button>
        </>
      }
    >
      <label className="field field--wide">
        <span className="field__label">Character name</span>
        <div className="field__control">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`Character ${charCount + 1}`} maxLength={60} autoFocus />
        </div>
      </label>
      <div className="form-section">
        <h4>Body type</h4>
        <BodyTypeCards value={bodyType} onChange={setBodyType} />
        <p className="form-hint">
          You can add custom extra parts, swap images, build IK and add more bodies (for example Open / Closed) at any time in the Rig tab.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

const EXPORT_FORMATS: { id: ExportFormat; name: string; ext: string; icon: IconName; blurb: string }[] = [
  { id: 'webm', name: 'WebM video', ext: '.webm', icon: 'film', blurb: 'VP9 / VP8 + Opus audio — great for web, YouTube and sharing.' },
  { id: 'mp4', name: 'MP4 video', ext: '.mp4', icon: 'film', blurb: 'H.264 + AAC audio — plays almost everywhere.' },
  { id: 'gif', name: 'Animated GIF', ext: '.gif', icon: 'sparkles', blurb: 'Looping 256-colour GIF for chats and memes.' },
  { id: 'png', name: 'PNG sequence', ext: '.zip', icon: 'assets', blurb: 'Every frame as a lossless PNG inside one ZIP.' },
];

function capSummary(cap: FormatCapability | undefined, checking: boolean): string {
  if (checking) return 'Checking encoder support…';
  if (!cap) return '';
  if (!cap.available) return cap.reason ?? 'Not supported in this WebView.';
  if (cap.via === 'webcodecs') {
    const codecs = [cap.videoCodec, cap.audioCodec].filter(Boolean).join(' + ');
    return `Fast offline encode${codecs ? ` · ${codecs}` : ''}`;
  }
  if (cap.via === 'mediarecorder') return cap.reason ?? 'Real-time recording fallback';
  return 'Built in · ready now';
}

function even(v: number): number {
  return Math.max(2, Math.round(v / 2) * 2);
}

function ExportModal() {
  const project = useStore((s) => s.project);
  const hasAudioClips = project.audioClips.length > 0;
  const [format, setFormat] = useState<ExportFormat>('webm');
  const [caps, setCaps] = useState<ExportCapabilities | null>(null);
  const [checking, setChecking] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(hasAudioClips);
  const [transparent, setTransparent] = useState(false);
  const [lockAspect, setLockAspect] = useState(true);
  const [width, setWidth] = useState(project.settings.width);
  const [height, setHeight] = useState(project.settings.height);
  const [fps, setFps] = useState(project.settings.fps);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(project.settings.duration);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [done, setDone] = useState<{ filename: string; bytes: number; location: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const ratio = project.settings.width / Math.max(1, project.settings.height);

  // Stop any running export if the dialog is removed unexpectedly.
  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    detectExportCapabilities(includeAudio && hasAudioClips)
      .then((c) => {
        if (cancelled) return;
        setCaps(c);
        setChecking(false);
        setFormat((prev) => {
          if (c[prev].available) return prev;
          const order: ExportFormat[] = ['webm', 'mp4', 'gif', 'png'];
          return order.find((f) => c[f].available) ?? prev;
        });
      })
      .catch(() => {
        if (cancelled) return;
        setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [includeAudio, hasAudioClips]);

  const frames = Math.max(1, Math.round((end - start) * fps));
  const isStill = format === 'png' || format === 'gif';
  const audioActive = includeAudio && hasAudioClips && (format === 'webm' || format === 'mp4');
  const selectedCap = caps?.[format];
  const canExport = !exporting && !checking && Boolean(selectedCap?.available) && end > start && width >= 16 && height >= 16;

  const setW = (v: number) => {
    const w = Math.round(v);
    setWidth(w);
    if (lockAspect) setHeight(Math.max(16, Math.round(w / ratio)));
  };
  const setH = (v: number) => {
    const h = Math.round(v);
    setHeight(h);
    if (lockAspect) setWidth(Math.max(16, Math.round(h * ratio)));
  };
  const applyScale = (factor: number) => {
    setWidth(even(project.settings.width * factor));
    setHeight(even(project.settings.height * factor));
  };

  const runExport = async () => {
    if (!canExport) return;
    setNotice(null);
    setDone(null);
    setExporting(true);
    setProgress({ phase: 'Preparing…', progress: 0 });
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await exportProject(
        project,
        {
          format,
          width: even(width),
          height: even(height),
          fps: Math.max(1, Math.min(60, Math.round(fps))),
          start: Math.max(0, Math.min(start, project.settings.duration)),
          end: Math.max(0, Math.min(end, project.settings.duration)),
          includeAudio: audioActive,
          transparent: isStill && transparent,
        },
        (p) => setProgress(p),
        ac.signal,
      );
      const save = await saveBinaryFile(res.bytes, res.filename, res.mime);
      if (!save.saved) {
        setNotice({ kind: 'info', text: 'The export finished, but the save dialog was cancelled. Run the export again to save it.' });
        return;
      }
      const location = save.path ? save.path : isTauriApp() ? 'your chosen folder' : 'your Downloads folder';
      setDone({ filename: res.filename, bytes: res.bytes.length, location });
      useStore.getState().showToast('Export complete', 'success');
      void res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      if (ac.signal.aborted || /abort|cancel/i.test(msg)) {
        setNotice({ kind: 'info', text: 'Export cancelled.' });
      } else {
        setNotice({ kind: 'error', text: msg });
      }
    } finally {
      setExporting(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const fmtBytes = (n: number) => (n > 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  return (
    <Modal
      title="Export animation"
      subtitle="PNG sequence, favourite GIF, or share-ready video with your audio mixed in."
      icon="export"
      size="xl"
      closable={!exporting}
      footer={
        done ? (
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDone(null)}>
              Export another
            </button>
            <span className="tl-spacer" />
            <button type="button" className="btn btn--primary btn--md" onClick={() => useStore.getState().closeModal()}>
              Close
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--ghost btn--sm" disabled={exporting} onClick={() => useStore.getState().closeModal()}>
              Cancel
            </button>
            <span className="tl-spacer" />
            {exporting ? (
              <button type="button" className="btn btn--danger btn--md" onClick={() => abortRef.current?.abort()}>
                <Icon name="close" size={15} /> Cancel export
              </button>
            ) : (
              <button type="button" className="btn btn--primary btn--md" disabled={!canExport} onClick={runExport}>
                <Icon name="export" size={15} /> Export {format.toUpperCase()} · {frames} frame{frames === 1 ? '' : 's'}
              </button>
            )}
          </>
        )
      }
    >
      {done ? (
        <div className="export-done">
          <span className="export-done__icon">
            <Icon name="check" size={30} />
          </span>
          <h3>Export complete</h3>
          <p>
            <strong>{done.filename}</strong> · {fmtBytes(done.bytes)} saved to {done.location}
          </p>
          <div className="export-done__actions">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => setDone(null)}>
              <Icon name="export" size={14} /> Export with other settings
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => useStore.getState().closeModal()}>
              Back to studio
            </button>
          </div>
        </div>
      ) : (
        <div className="export-layout">
          <div className="export-main">
            <div className="export-section">
              <h4>Format</h4>
              <div className="format-grid" role="radiogroup" aria-label="Export format">
                {EXPORT_FORMATS.map((f) => {
                  const cap = caps?.[f.id];
                  const enabled = !checking && Boolean(cap?.available) && !exporting;
                  const active = format === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!enabled}
                      className={`format-card ${active ? 'is-active' : ''} ${!cap?.available && !checking ? 'is-unavailable' : ''}`}
                      onClick={() => setFormat(f.id)}
                    >
                      <span className="format-card__top">
                        <span className="format-card__icon">
                          <Icon name={f.icon} size={19} />
                        </span>
                        <span className="format-card__name">
                          <strong>{f.name}</strong>
                          <em>{f.ext}</em>
                        </span>
                        <span className="format-card__radio">{active ? <Icon name="check" size={12} /> : null}</span>
                      </span>
                      <span className="format-card__blurb">{f.blurb}</span>
                      <span className={`format-card__cap ${cap?.available ? 'is-ok' : cap ? 'is-bad' : ''}`}>
                        {cap?.available ? <Icon name="check" size={12} /> : <Icon name="info" size={12} />}
                        {capSummary(cap, checking)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="export-section">
              <h4>Output</h4>
              <div className="export-output-row">
                <label className="field">
                  <span className="field__label">Width</span>
                  <div className="field__control">
                    <NumInput value={width} min={16} max={4096} step={2} precision={0} suffix="px" onCommit={setW} />
                  </div>
                </label>
                <button
                  type="button"
                  className={`icon-btn icon-btn--sm export-lock ${lockAspect ? 'is-active' : ''}`}
                  title={lockAspect ? 'Aspect ratio locked — click to unlock' : 'Aspect ratio unlocked — click to lock'}
                  onClick={() => setLockAspect((v) => !v)}
                >
                  <Icon name={lockAspect ? 'lock' : 'unlock'} size={15} />
                </button>
                <label className="field">
                  <span className="field__label">Height</span>
                  <div className="field__control">
                    <NumInput value={height} min={16} max={4096} step={2} precision={0} suffix="px" onCommit={setH} />
                  </div>
                </label>
                <label className="field">
                  <span className="field__label">FPS</span>
                  <div className="field__control">
                    <NumInput value={fps} min={1} max={60} step={1} precision={0} onCommit={(v) => setFps(Math.round(v))} />
                  </div>
                </label>
              </div>
              <div className="chip-row">
                {[
                  { f: 1, l: '100%' },
                  { f: 0.75, l: '75%' },
                  { f: 0.5, l: '50%' },
                  { f: 0.25, l: '25%' },
                ].map((s) => (
                  <button key={s.f} type="button" className="btn btn--chip btn--xs" disabled={exporting} onClick={() => applyScale(s.f)}>
                    {s.l} · {even(project.settings.width * s.f)}×{even(project.settings.height * s.f)}
                  </button>
                ))}
              </div>
              <p className="form-hint">Project canvas is {project.settings.width} × {project.settings.height}. Video encoders use even pixel sizes; frames are counted at {Math.round(fps)} fps.</p>
            </div>

            <div className="export-section">
              <h4>Range</h4>
              <div className="export-output-row export-output-row--range">
                <label className="field">
                  <span className="field__label">Start</span>
                  <div className="field__control">
                    <NumInput value={start} min={0} max={Math.max(0, end - 1 / Math.max(1, fps))} step={1 / Math.max(1, fps)} precision={2} suffix="s" onCommit={setStart} />
                  </div>
                </label>
                <label className="field">
                  <span className="field__label">End</span>
                  <div className="field__control">
                    <NumInput value={end} min={Math.min(project.settings.duration, start + 1 / Math.max(1, fps))} max={project.settings.duration} step={1 / Math.max(1, fps)} precision={2} suffix="s" onCommit={setEnd} />
                  </div>
                </label>
                <button
                  type="button"
                  className="btn btn--chip btn--xs"
                  disabled={exporting}
                  onClick={() => {
                    setStart(0);
                    setEnd(project.settings.duration);
                  }}
                >
                  Full animation
                </button>
              </div>
              <p className="form-hint">
                {frames} frame{frames === 1 ? '' : 's'} · {(end - start).toFixed(2)}s of animation{format === 'gif' ? ' · GIF palettes are optimized per frame; very long or high-FPS GIFs get large' : ''}
              </p>
            </div>
          </div>

          <aside className="export-side">
            <div className="export-option">
              <div className="switch-row">
                <Toggle checked={audioActive} onChange={(v) => setIncludeAudio(v && hasAudioClips)} label="Include audio" />
                <span>
                  <strong>Include audio</strong>
                  <em>
                    {hasAudioClips
                      ? format === 'webm' || format === 'mp4'
                        ? 'Your mixed clips (volume, fades, mute/solo) are embedded in the video.'
                        : 'Audio is embedded in WebM and MP4 video only.'
                      : 'This project has no audio clips yet.'}
                  </em>
                </span>
              </div>
            </div>

            <div className="export-option">
              <div className="switch-row">
                <Toggle checked={isStill && transparent} onChange={setTransparent} label="Transparent background" />
                <span>
                  <strong>Transparent background</strong>
                  <em>{isStill ? 'Skip the artboard fill. Other background layers still draw.' : 'Available for PNG sequence and GIF exports.'}</em>
                </span>
              </div>
              {!isStill && <span className="export-option__lockhint">Switch to GIF or PNG sequence to enable alpha.</span>}
            </div>

            <div className="export-info">
              <h5>
                <Icon name="info" size={14} /> Good to know
              </h5>
              <ul>
                <li>Export uses the exact same scene evaluation as the stage, so what you see is what you get.</li>
                <li>Everything runs on your device — no uploads, no servers, no accounts.</li>
                <li>{isTauriApp() ? 'A native save dialog asks where to store the file.' : 'In the browser preview the finished file is saved to your Downloads folder.'}</li>
                {format === 'webm' && <li>WebM with Opus audio is the best-tested video format across Chromium-based WebViews and browsers.</li>}
              </ul>
            </div>

            {checking && (
              <div className="callout callout--info">
                <Icon name="timer" size={14} /> Checking which video encoders this device supports…
              </div>
            )}
            {notice && (
              <div className={`callout ${notice.kind === 'error' ? 'callout--error' : 'callout--info'}`} role={notice.kind === 'error' ? 'alert' : undefined}>
                <Icon name={notice.kind === 'error' ? 'info' : 'info'} size={14} />
                <span>{notice.text}</span>
              </div>
            )}
            {exporting && (
              <div className="export-progress">
                <div className="export-progress__top">
                  <strong>{progress?.phase ?? 'Exporting…'}</strong>
                  <span>{Math.round((progress?.progress ?? 0) * 100)}%</span>
                </div>
                <div className="progress-bar">
                  <span style={{ width: `${Math.max(2, Math.min(100, (progress?.progress ?? 0) * 100))}%` }} />
                </div>
                <p>
                  {format === 'webm' || format === 'mp4'
                    ? 'Frames are rendered and encoded on this device. Keep this tab open until it finishes.'
                    : 'Frames are rendered on this device. Keep this tab open until it finishes.'}
                </p>
              </div>
            )}
          </aside>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Tutorial                                                            */
/* ------------------------------------------------------------------ */

interface TourStep {
  icon: IconName;
  kicker: string;
  title: string;
  body: string;
  bullets?: { icon: IconName; title: string; text: string }[];
  tip?: string;
  action?: { label: string; tab: TabId; sheet?: MobileSheet; view?: StageViewMode };
}

const TOUR_STEPS: TourStep[] = [
  {
    icon: 'sparkles',
    kicker: 'Welcome',
    title: 'Meet Quickwright',
    body: 'Quickwright is a rig-first 2D animation studio: import a picture for each body part, rig it by hand, then animate with keyframes on a timeline. No frame-by-frame redrawing and no auto-rigging — you are in control of every joint.',
    bullets: [
      { icon: 'rig', title: 'Three body types', text: 'Regular, No Arms, and Object Show (no head, face inside the body). Every rig can take custom extra parts.' },
      { icon: 'user', title: 'Three demo characters', text: 'Pip, Noa and Orby are already rigged and animated in the welcome project, so you can explore right away.' },
      { icon: 'sparkles', title: 'Five work tabs', text: 'Animate, Rig, Audio and Backgrounds are ready to use. Draw and 2.5D are shown as Coming Soon.' },
    ],
    tip: 'The welcome project is yours to experiment with. Screw something up? Press Ctrl/Cmd+Z or reload the Demo studio from New Project.',
  },
  {
    icon: 'assets',
    kicker: 'Step 1',
    title: 'Bring your own artwork',
    body: 'Every body part uses its own image: PNG, JPG, WebP or SVG. Parts without artwork show as coloured placeholder boxes so you can build the rig first and add pictures whenever you like.',
    bullets: [
      { icon: 'upload', title: 'Assets panel', text: 'Import one or many images. Tap an asset to assign it to the selected part, or add it as a background layer.' },
      { icon: 'sliders', title: 'Per-part controls', text: 'Each part has its own pivot, z-order, base scale and opacity, flip, tint and idle pose.' },
      { icon: 'image', title: 'Everything stays local', text: 'Images are embedded in the project as data, so a .qwr file opens the same way on Windows, Linux and Android.' },
    ],
    tip: 'Use transparent PNGs for limbs, tails and props. Only import images and audio that you own or have permission to use.',
  },
  {
    icon: 'rig',
    kicker: 'Step 2',
    title: 'Build the rig by hand',
    body: 'Open the Rig tab to see the rest pose. Drag parts into position, put the cyan pivot on the joint that should bend, then set parents and limits. Nothing moves until you move it.',
    bullets: [
      { icon: 'touch', title: 'Drag parts & pivots', text: 'Drag a part to adjust its rest position. Select a part and drag the cyan pivot handle onto the elbow, knee, neck or shoulder.' },
      { icon: 'bone', title: 'Hierarchy & limits', text: 'In Properties choose a parent part and optional rotation limits. Parents carry their children along.' },
      { icon: 'rig', title: 'Two-bone IK', text: 'Select a lower limb, press Add chain, then drag the pink target in Animate to pose it.' },
      { icon: 'split', title: 'Rig view & split view', text: 'Use the Art / Rig / Split buttons to see the skeleton alone or beside the artwork. In Animate, Rig view follows your animation live.' },
    ],
    action: { label: 'Open the Rig tab', tab: 'rig' },
  },
  {
    icon: 'motion',
    kicker: 'Step 3',
    title: 'Animate with keyframes',
    body: 'In the Animate tab, auto-keying is always on: drag any part on stage or tweak a pose value in Properties and Quickwright keys it at the playhead. The timeline holds every motion.',
    bullets: [
      { icon: 'move', title: 'Direct manipulation', text: 'Drag parts to translate them. Use Properties for rotation, scale, opacity and flipping, or to key IK targets.' },
      { icon: 'keyframe', title: 'Keyframes & easing', text: 'Click a diamond to change its time and easing — linear, ease, bounce, elastic, back, hold or a custom bezier curve.' },
      { icon: 'camera', title: 'Camera tool', text: 'Pick the Camera tool in the stage toolbar, then drag the stage to key camera movement at the playhead.' },
      { icon: 'sparkles', title: 'Faces & bodies', text: 'Key face shapes (eyes, brows, mouth) from the Character panel. Switch bodies in Animate to add a body-swap key — try Orby Closed ↔ Open.' },
    ],
    tip: 'Space plays and pauses, arrow keys step one frame, and Ctrl/Cmd+C / V copy and paste selected keys at the playhead.',
    action: { label: 'Open Animate', tab: 'animate' },
  },
  {
    icon: 'waveform',
    kicker: 'Step 4',
    title: 'Sound that syncs',
    body: 'The Audio tab turns the timeline into a small mixer. Import songs, SFX and voice clips or record straight from your microphone. Every clip gets a lane, a waveform, volume, fades and trim.',
    bullets: [
      { icon: 'mic', title: 'Record voice', text: 'Press the big microphone button. Allow permission the first time; the take is added at the playhead when you stop.' },
      { icon: 'waveform', title: 'Live mixer', text: 'A spectrum and level meter react in real time to the master bus while you play or record.' },
      { icon: 'magnet', title: 'Beat detection & snap', text: 'Detect BPM from a clip or build a grid manually. Toggle Snap and keyframes, clips and the playhead magnetise to beats and markers.' },
      { icon: 'sliders', title: 'Mix on lanes', text: 'Drag clips to move them; drag their edges to trim; drag vertically to change lane. Set volume, fade in/out, mute and solo in Clip settings.' },
    ],
    action: { label: 'Open Audio', tab: 'audio' },
  },
  {
    icon: 'export',
    kicker: 'Step 5',
    title: 'Worlds, export & what comes next',
    body: 'Backgrounds supports stacked layers with fit, scale, offset and parallax, moved by camera keys. When your shot is ready, Export renders an image sequence, GIF or video with your audio mixed in.',
    bullets: [
      { icon: 'image', title: 'Parallax backgrounds', text: 'Add layers in the Backgrounds tab, give each one a parallax depth, and key the camera in Animate.' },
      { icon: 'export', title: 'Export anywhere', text: 'PNG sequence (ZIP), animated GIF, WebM (VP9/VP8 + Opus) and MP4 (H.264 + AAC) where supported.' },
      { icon: 'save', title: 'Save & autosave', text: 'Work autosaves on this device. Save writes one .qwr bundle with rigs, images, audio, tracks and settings — open it on any platform.' },
      { icon: 'cube', title: 'Coming soon', text: 'The Draw and 2.5D tabs are on the roadmap. Rigging, audio, backgrounds and export are complete today.' },
    ],
    tip: 'Quickwright is free and open source under the MIT licence — created by Milo (WGSGSBit).',
  },
];

function TutorialModal() {
  const [step, setStep] = useState(0);
  const total = TOUR_STEPS.length;
  const s = TOUR_STEPS[step];
  const finish = () => useStore.getState().completeTutorial();

  const goAction = () => {
    if (!s.action) return;
    const st = useStore.getState();
    st.setTab(s.action.tab);
    if (s.action.view) st.setViewMode(s.action.view);
    if (s.action.tab === 'rig' || s.action.tab === 'animate') st.setViewMode('art');
    st.closeModal();
    if (s.action.sheet) st.setMobileSheet(s.action.sheet);
  };

  return (
    <Modal
      title="Quickwright tutorial"
      subtitle={`A two-minute tour · ${step + 1} of ${total}`}
      icon={s.icon}
      size="lg"
      className="tutorial-modal"
      footer={
        <>
          <button type="button" className="btn btn--ghost btn--sm" onClick={finish}>
            Skip tour
          </button>
          <span className="tl-spacer" />
          <button type="button" className="btn btn--soft btn--sm" disabled={step === 0} onClick={() => setStep((v) => Math.max(0, v - 1))}>
            <Icon name="chevronLeft" size={14} /> Back
          </button>
          {step < total - 1 ? (
            <button type="button" className="btn btn--primary btn--md" onClick={() => setStep((v) => Math.min(total - 1, v + 1))}>
              Next <Icon name="chevronRight" size={15} />
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--md" onClick={finish}>
              <Icon name="sparkles" size={15} /> Start animating
            </button>
          )}
        </>
      }
    >
      <div className="tour">
        <div className="tour__progress" aria-hidden="true">
          <span style={{ width: `${((step + 1) / total) * 100}%` }} />
        </div>
        <div className="tour__dots" role="tablist" aria-label="Tutorial steps">
          {TOUR_STEPS.map((t, i) => (
            <button
              key={t.title}
              type="button"
              role="tab"
              aria-selected={i === step}
              aria-label={`Step ${i + 1}: ${t.title}`}
              className={`tour__dot ${i === step ? 'is-active' : ''} ${i < step ? 'is-done' : ''}`}
              onClick={() => setStep(i)}
            >
              {i < step ? <Icon name="check" size={11} /> : i + 1}
            </button>
          ))}
        </div>

        <div className="tour__hero">
          <span className="tour__icon">
            <Icon name={s.icon} size={28} />
          </span>
          <div>
            <span className="tour__kicker">{s.kicker}</span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
          </div>
        </div>

        {s.bullets && (
          <div className="tour__bullets">
            {s.bullets.map((b) => (
              <div className="tour__bullet" key={b.title}>
                <span className="tour__bullet-icon">
                  <Icon name={b.icon} size={17} />
                </span>
                <div>
                  <strong>{b.title}</strong>
                  <p>{b.text}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {s.tip && (
          <div className="callout callout--tip">
            <Icon name="sparkles" size={14} />
            <span>{s.tip}</span>
          </div>
        )}

        {s.action && (
          <button type="button" className="btn btn--glass btn--sm tour__action" onClick={goAction}>
            <Icon name="arrowRight" size={14} /> {s.action.label} — try it now
          </button>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* About                                                               */
/* ------------------------------------------------------------------ */

function AboutModal() {
  return (
    <Modal title="About Quickwright" subtitle={`Version ${APP_VERSION} · Free & open source`} icon="info" size="lg">
      <div className="about-hero">
        <div className="about-hero__mark">
          <LogoMark size={76} />
        </div>
        <div>
          <h3 className="about-hero__name">
            Quick<span>wright</span>
          </h3>
          <p className="about-hero__tagline">Rig it. Key it. Bring it to life.</p>
          <p className="about-hero__credit">
            <Icon name="heart" size={14} /> <strong>{CREATOR_CREDIT}</strong>
          </p>
          <p className="about-hero__sub">
            GitHub: <a href={`https://github.com/${CREATOR_GITHUB}`} target="_blank" rel="noreferrer noopener">@{CREATOR_GITHUB}</a>
          </p>
        </div>
      </div>

      <p className="about-text">
        Quickwright is a free, independent 2D animation studio built around <strong>rigging</strong>. Import a picture for every body part, place pivots and joints by hand, build parent-child hierarchies and two-bone IK, then animate with keyframes, audio, backgrounds and camera moves — all in one project file.
      </p>

      <div className="about-facts">
        <div className="about-fact">
          <Icon name="monitor" size={16} />
          <div>
            <strong>Windows, Linux &amp; Android</strong>
            <span>One codebase with Tauri 2 · .exe/.msi · AppImage/.deb · .apk</span>
          </div>
        </div>
        <div className="about-fact">
          <Icon name="sparkles" size={16} />
          <div>
            <strong>Built with open tech</strong>
            <span>React · TypeScript · PixiJS (WebGL) · Web Audio API · WebCodecs</span>
          </div>
        </div>
        <div className="about-fact">
          <Icon name="book" size={16} />
          <div>
            <strong>MIT License</strong>
            <span>Use it, study it, remix it and share it — keep the copyright notice.</span>
          </div>
        </div>
        <div className="about-fact">
          <Icon name="user" size={16} />
          <div>
            <strong>Your art stays yours</strong>
            <span>Only import images and audio that you own or have permission to use.</span>
          </div>
        </div>
      </div>

      <div className="about-links">
        <a className="btn btn--soft btn--sm" href={REPO_URL} target="_blank" rel="noreferrer noopener">
          <Icon name="github" size={15} /> Star on GitHub
        </a>
        <a className="btn btn--soft btn--sm" href={`https://github.com/${CREATOR_GITHUB}`} target="_blank" rel="noreferrer noopener">
          <Icon name="user" size={15} /> @{CREATOR_GITHUB}
        </a>
        <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().openModal('tutorial')}>
          <Icon name="book" size={15} /> Open tutorial
        </button>
        <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().openModal('shortcuts')}>
          <Icon name="keyboard" size={15} /> Shortcuts
        </button>
      </div>

      <p className="about-legal">
        Quickwright is an independent project and is not affiliated with, endorsed by, or connected to Adobe. No Adobe assets, names, icons or branding are used anywhere in this app. “Animate”, “Flash” and other trademarks belong to their respective owners.
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Rig library                                                         */
/* ------------------------------------------------------------------ */

function RigLibraryModal() {
  const library = useStore((s) => s.library);
  const project = useStore((s) => s.project);
  const activeChar = project.characters.find((c) => c.id === project.activeCharacterId) ?? project.characters[0];
  const activeBody = activeChar?.bodies.find((b) => b.id === activeChar.activeBodyId) ?? activeChar?.bodies[0];

  return (
    <Modal
      title="Rig library"
      subtitle="Save whole bodies once and reuse them on any character or project."
      icon="assets"
      size="lg"
      footer={
        <>
          {activeChar && activeBody ? (
            <button
              type="button"
              className="btn btn--soft btn--sm"
              onClick={() => useStore.getState().saveRigToLibrary(activeBody.id)}
              title={`Save “${activeBody.name}” of ${activeChar.name} to the library`}
            >
              <Icon name="save" size={14} /> Save “{activeBody.name}” body
            </button>
          ) : null}
          <span className="tl-spacer" />
          <button type="button" className="btn btn--primary btn--sm" onClick={() => useStore.getState().closeModal()}>
            Done
          </button>
        </>
      }
    >
      {library.length === 0 ? (
        <div className="rig-lib-empty">
          <span className="info-hero__icon">
            <Icon name="assets" size={30} />
          </span>
          <h3>No saved rigs yet</h3>
          <p>
            Save the body you are working on and it will appear here with its parts, IK chains and face shapes. Then add it to any character as a new body, or replace an existing body — perfect for Open/Closed variants or a cast of similar characters.
          </p>
          {activeChar && activeBody ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => useStore.getState().saveRigToLibrary(activeBody.id)}>
              <Icon name="save" size={14} /> Save “{activeChar.name} / {activeBody.name}” to library
            </button>
          ) : (
            <p className="form-hint">Create a character first to save a rig.</p>
          )}
        </div>
      ) : (
        <>
          <p className="form-hint rig-lib-hint">
            Adding creates a new body on <strong>{activeChar?.name ?? 'the active character'}</strong> and attaches all of its images. Replace swaps the current body while keeping its existing animation tracks when possible.
          </p>
          <div className="rig-lib-list">
            {library.map((entry) => {
              const partsWithImages = entry.rig.parts.filter((p) => p.imageId && entry.images[p.imageId]);
              const thumbs = [...partsWithImages].sort((a, b) => b.z - a.z).slice(0, 4);
              const rigCount = entry.rig.parts.length;
              const chains = entry.rig.ikChains.length;
              return (
                <div className="rig-lib-card" key={entry.id}>
                  <div className="rig-lib-card__preview">
                    {thumbs.length > 0 ? (
                      thumbs.map((p, i) => (
                        <img
                          key={p.id}
                          src={entry.images[p.imageId!].dataUrl}
                          alt=""
                          draggable={false}
                          style={{ zIndex: thumbs.length - i }}
                        />
                      ))
                    ) : (
                      <span className="rig-lib-card__preview-empty">
                        <Icon name="rig" size={26} />
                      </span>
                    )}
                  </div>
                  <div className="rig-lib-card__body">
                    <strong>{entry.name}</strong>
                    <span className="rig-lib-card__meta">
                      {BODY_TYPE_INFO[entry.bodyType]?.name ?? entry.bodyType} · {rigCount} part{rigCount === 1 ? '' : 's'} · {chains} IK chain{chains === 1 ? '' : 's'}
                    </span>
                    <span className="rig-lib-card__date">Saved {new Date(entry.updatedAt).toLocaleDateString()}</span>
                    <div className="rig-lib-card__actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        disabled={!activeChar}
                        title={activeChar ? 'Add as a new body on the active character' : 'No active character'}
                        onClick={() => {
                          useStore.getState().importRigFromLibrary(entry.id);
                          useStore.getState().closeModal();
                          useStore.getState().setTab('rig');
                        }}
                      >
                        <Icon name="plus" size={13} /> Add as body
                      </button>
                      <button
                        type="button"
                        className="btn btn--soft btn--xs"
                        disabled={!activeChar}
                        title="Replace the active body with this rig"
                        onClick={() => {
                          if (window.confirm(`Replace the current body${activeBody ? ` “${activeBody.name}”` : ''} with “${entry.name}”?`)) {
                            useStore.getState().replaceCurrentBodyFromLibrary(entry.id);
                            useStore.getState().closeModal();
                            useStore.getState().setTab('rig');
                          }
                        }}
                      >
                        <Icon name="swap" size={13} /> Replace body
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs icon-btn--danger rig-lib-card__del"
                        title="Remove from library"
                        onClick={() => useStore.getState().deleteLibraryEntry(entry.id)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Keyboard shortcuts                                                  */
/* ------------------------------------------------------------------ */

const SHORTCUT_GROUPS: { title: string; icon: IconName; items: { keys: string[]; label: string }[] }[] = [
  {
    title: 'Playback',
    icon: 'play',
    items: [
      { keys: ['Space'], label: 'Play / pause' },
      { keys: ['←'], label: 'Previous frame' },
      { keys: ['→'], label: 'Next frame' },
      { keys: ['Home'], label: 'Jump to start' },
      { keys: ['End'], label: 'Jump to end' },
    ],
  },
  {
    title: 'Keyframes & editing',
    icon: 'keyframe',
    items: [
      { keys: ['Ctrl/⌘', 'Z'], label: 'Undo' },
      { keys: ['Ctrl/⌘', 'Shift', 'Z'], label: 'Redo (or Ctrl+Y)' },
      { keys: ['Ctrl/⌘', 'C'], label: 'Copy selected keyframes' },
      { keys: ['Ctrl/⌘', 'V'], label: 'Paste keyframes at the playhead' },
      { keys: ['Delete'], label: 'Delete selected keyframes (or Backspace)' },
      { keys: ['K'], label: 'Add a keyframe for the selected part' },
      { keys: ['M'], label: 'Add a marker at the playhead' },
      { keys: ['G'], label: 'Toggle beat snap' },
    ],
  },
  {
    title: 'Project & export',
    icon: 'save',
    items: [
      { keys: ['Ctrl/⌘', 'S'], label: 'Save project as .qwr file' },
      { keys: ['Ctrl/⌘', 'O'], label: 'Open project file' },
      { keys: ['Ctrl/⌘', 'E'], label: 'Open Export dialog' },
      { keys: ['Esc'], label: 'Close dialog or bottom sheet' },
    ],
  },
  {
    title: 'Workspace',
    icon: 'layers',
    items: [
      { keys: ['1'], label: 'Animate tab' },
      { keys: ['2'], label: 'Rig tab' },
      { keys: ['3'], label: 'Audio tab' },
      { keys: ['4'], label: 'Backgrounds tab' },
      { keys: ['5'], label: 'Draw tab (coming soon)' },
      { keys: ['6'], label: '2.5D tab (coming soon)' },
      { keys: ['V'], label: 'Cycle Art / Rig / Split stage view' },
    ],
  },
];

function ShortcutsModal() {
  return (
    <Modal
      title="Keyboard shortcuts"
      subtitle="Speed up desktop work. On a phone, use the toolbar, stage and bottom sheets."
      icon="keyboard"
      size="lg"
      footer={
        <>
          <span className="form-hint">Shortcuts are ignored while you type in a text field (except file shortcuts).</span>
          <span className="tl-spacer" />
          <button type="button" className="btn btn--primary btn--sm" onClick={() => useStore.getState().closeModal()}>
            Got it
          </button>
        </>
      }
    >
      <div className="shortcut-grid">
        {SHORTCUT_GROUPS.map((g) => (
          <section className="shortcut-group" key={g.title}>
            <h4>
              <Icon name={g.icon} size={14} /> {g.title}
            </h4>
            <ul>
              {g.items.map((it) => (
                <li key={it.label}>
                  <span>{it.label}</span>
                  <span className="kbd-row">
                    {it.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Host                                                                */
/* ------------------------------------------------------------------ */

export function ModalHost() {
  const modal = useStore((s) => s.modal);
  const node = useMemo(() => {
    switch (modal) {
      case 'new':
        return <NewProjectModal />;
      case 'newCharacter':
        return <NewCharacterModal />;
      case 'export':
        return <ExportModal />;
      case 'tutorial':
        return <TutorialModal />;
      case 'about':
        return <AboutModal />;
      case 'rigLibrary':
        return <RigLibraryModal />;
      case 'shortcuts':
        return <ShortcutsModal />;
      default:
        return null;
    }
  }, [modal]);
  return node;
}
