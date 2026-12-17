import { useMemo, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { LimbPad } from './LimbPad';
import { getActiveCharacter, getDisplayedRig, useStore, type KeyRef } from '../store';
import { EASING_LABELS, EASING_ORDER, easingCurvePath } from '../lib/easing';
import { evaluateScene, findPartTrack, sampleTrack } from '../lib/evaluate';
import { pickFiles } from '../lib/fileio';
import { IMAGE_ACCEPT, createImageAssetFromFile } from '../lib/imageCache';
import { clamp } from '../lib/math';
import {
  BODY_TYPE_INFO,
  DEFAULT_PART_POSE,
  FACE_SLOTS,
  PART_ROLE_LABELS,
  faceSlotOffset,
  isLimbRole,
  type AnyTrack,
  type BezierTuple,
  type BodyType,
  type CameraPose,
  type EasingType,
  type FaceSlot,
  type PartPose,
  type PartRest,
  type Project,
  type RigPart,
  type Rig } from '../lib/types';

/* ------------------------------------------------------------------ */
/* Small shared controls                                               */
/* ------------------------------------------------------------------ */

export function NumInput({
  value,
  onCommit,
  step = 1,
  min,
  max,
  precision = 2,
  suffix,
  disabled,
  title,
  ariaLabel,
  className,
}: {
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  precision?: number;
  suffix?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const fmt = (v: number) => {
    if (!Number.isFinite(v)) return '0';
    const p = 10 ** precision;
    return String(Math.round(v * p) / p);
  };
  const commit = (raw: string) => {
    setDraft(raw);
    const n = parseFloat(raw);
    if (Number.isFinite(n)) {
      onCommit(clamp(n, min ?? -Infinity, max ?? Infinity));
    }
  };
  return (
    <span className={`num-wrap ${className ?? ''}`}>
      <input
        className="input input--num"
        type="number"
        inputMode="decimal"
        value={draft ?? fmt(value)}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel ?? title}
        onFocus={() => setDraft(fmt(value))}
        onChange={(e) => commit(e.target.value)}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
        }}
      />
      {suffix ? <span className="num-wrap__suffix">{suffix}</span> : null}
    </span>
  );
}

export function RangeField({
  value,
  min,
  max,
  step,
  onChange,
  label,
  format,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
}) {
  return (
    <div className="range-field">
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={clamp(value, min, max)}
        aria-label={label}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <span className="range-field__value">{format ? format(value) : `${Math.round(value * 100) / 100}`}</span>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__thumb" />
    </button>
  );
}

export function MiniSeg<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="seg seg--sm" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`seg__btn ${o.value === value ? 'is-active' : ''}`}
          title={o.title ?? o.label}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PropSection({
  title,
  icon,
  right,
  children,
  hint,
}: {
  title: string;
  icon?: IconName;
  right?: ReactNode;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <section className="prop-section">
      <div className="prop-section__head">
        <h4 className="prop-section__title">
          {icon ? <Icon name={icon} size={14} /> : null}
          {title}
        </h4>
        {right ? <div className="prop-section__right">{right}</div> : null}
      </div>
      {hint ? <p className="prop-section__hint">{hint}</p> : null}
      <div className="prop-section__body">{children}</div>
    </section>
  );
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`field ${wide ? 'field--wide' : ''}`}>
      <span className="field__label">{label}</span>
      <div className="field__control">{children}</div>
    </div>
  );
}

function EmptyInspector({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className="inspector-empty">
      <span className="inspector-empty__icon">
        <Icon name={icon} size={22} />
      </span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

function trackLabel(project: Project, track: AnyTrack): string {
  if (track.kind === 'camera') return 'Camera';
  if (track.kind === 'ik') {
    const ch = project.characters.find((c) => c.id === track.characterId);
    return ch?.bodies.flatMap((b) => b.ikChains).find((c) => c.id === track.chainId)?.name ?? 'IK target';
  }
  if (track.kind === 'body') {
    const ch = project.characters.find((c) => c.id === track.characterId);
    return `${ch?.name ?? 'Character'} · Body swap`;
  }
  if (track.kind === 'face') {
    const ch = project.characters.find((c) => c.id === track.characterId);
    return `${ch?.name ?? 'Character'} · Face (${track.slot})`;
  }
  const ch = project.characters.find((c) => c.id === track.characterId);
  const p = ch?.bodies.flatMap((b) => b.parts).find((x) => x.id === track.partId);
  return `${ch?.name ?? 'Character'} · ${p?.name ?? 'Part'}`;
}

function keyValueSummary(track: AnyTrack, value: unknown): string {
  if (track.kind === 'part') {
    const p = value as PartPose;
    return `x ${p.x.toFixed(1)} · y ${p.y.toFixed(1)} · rot ${p.rotation.toFixed(1)}° · scale ${p.scaleX.toFixed(2)} / ${p.scaleY.toFixed(2)} · opacity ${Math.round(p.opacity * 100)}%`;
  }
  if (track.kind === 'camera') {
    const c = value as CameraPose;
    return `x ${c.x.toFixed(0)} · y ${c.y.toFixed(0)} · zoom ${c.zoom.toFixed(2)}×`;
  }
  if (track.kind === 'ik') {
    const v = value as { x: number; y: number };
    return `target ${v.x.toFixed(0)}, ${v.y.toFixed(0)}`;
  }
  return String(value ?? '');
}

/* ------------------------------------------------------------------ */
/* Keyframe inspector                                                  */
/* ------------------------------------------------------------------ */

const BEZIER_PRESETS: { label: string; value: BezierTuple }[] = [
  { label: 'Smooth', value: [0.45, 0, 0.55, 1] },
  { label: 'Snappy', value: [0.2, 0.9, 0.3, 1] },
  { label: 'Overshoot', value: [0.34, 1.56, 0.64, 1] },
  { label: 'Anticipate', value: [0.6, -0.28, 0.735, 0.045] },
];

export function KeyInspector({ refs }: { refs?: KeyRef[] }) {
  const storeRefs = useStore((s) => s.selectedKeys);
  const selected = refs ?? storeRefs;
  const project = useStore((s) => s.project);
  const first = selected[0];
  const track = first ? project.tracks.find((t) => t.id === first.trackId) : undefined;
  const key = first && track ? track.keys.find((k) => k.id === first.keyId) : undefined;

  if (!track || !key) {
    return (
      <EmptyInspector
        icon="keyframe"
        title="No keyframe selected"
        text="Click a keyframe diamond on the timeline to edit its time, easing and curve. Shift-click to select several."
      />
    );
  }

  const multi = selected.length > 1;
  const fps = project.settings.fps;
  const duration = project.settings.duration;
  const easing: EasingType = key.easing;
  const bezier: BezierTuple = key.bezier ?? [0.34, 1.56, 0.64, 1];
  const applyEasing = (e: EasingType, b?: BezierTuple) =>
    useStore.getState().setSelectedKeysEasing(e, b, { coalesce: 'easing' });

  const curvePath = easingCurvePath(easing, easing === 'bezier' ? bezier : undefined, 232, 112);

  let discreteOptions: { id: string; name: string }[] | null = null;
  if (track.kind === 'face') {
    const ch = project.characters.find((c) => c.id === track.characterId);
    const seen = new Set<string>();
    discreteOptions = [];
    for (const rig of ch?.bodies ?? []) {
      for (const v of rig.face.variants[track.slot] ?? []) {
        if (!seen.has(v.id)) {
          seen.add(v.id);
          discreteOptions.push({ id: v.id, name: v.name });
        }
      }
    }
  } else if (track.kind === 'body') {
    const ch = project.characters.find((c) => c.id === track.characterId);
    discreteOptions = (ch?.bodies ?? []).map((b) => ({ id: b.id, name: b.name }));
  }

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="inspector__icon" style={{ color: '#c8ff4d' }}>
          <Icon name="keyframe" size={16} />
        </span>
        <div className="inspector__title">
          <strong>{multi ? `${selected.length} keyframes` : 'Keyframe'}</strong>
          <span>{trackLabel(project, track)}</span>
        </div>
      </div>

      {multi && (
        <p className="callout">
          <Icon name="info" size={14} /> Time and value edit the first selected key. Easing and curve apply to all {selected.length}.
        </p>
      )}

      <PropSection title="Timing" icon="timer">
        <div className="field-grid">
          <Field label="Time">
            <NumInput
              value={key.time}
              min={0}
              max={duration}
              step={1 / Math.max(1, fps)}
              precision={3}
              suffix="s"
              onCommit={(v) =>
                useStore.getState().updateKeyframe(track.id, key.id, { time: v }, { coalesce: `key-time:${track.id}:${key.id}` })
              }
            />
          </Field>
          <Field label="Frame">
            <span className="readout">#{Math.round(key.time * fps)}</span>
          </Field>
        </div>
        {discreteOptions && discreteOptions.length > 0 && (
          <Field label={track.kind === 'face' ? 'Face shape' : 'Body'}>
            <select
              className="select"
              value={String(key.value)}
              disabled={multi}
              onChange={(e) =>
                useStore.getState().updateKeyframe(track.id, key.id, { value: e.target.value })
              }
            >
              {discreteOptions!.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
              {!discreteOptions!.some((o) => o.id === String(key.value)) && (
                <option value={String(key.value)}>Unknown</option>
              )}
            </select>
          </Field>
        )}
        <div className="value-summary">
          <span>Value</span>
          <code>{keyValueSummary(track, key.value)}</code>
        </div>
      </PropSection>

      <PropSection title="Easing" icon="motion">
        <Field label="Curve type">
          <select
            className="select"
            value={easing}
            onChange={(e) => {
              const next = e.target.value as EasingType;
              applyEasing(next, next === 'bezier' ? bezier : undefined);
            }}
          >
            {EASING_ORDER.map((e) => (
              <option key={e} value={e}>
                {EASING_LABELS[e]}
              </option>
            ))}
          </select>
        </Field>
        <div className="curve-preview">
          <svg viewBox="0 0 232 112" className="curve-preview__svg" aria-label="Easing curve preview">
            <defs>
              <linearGradient id="curveStroke" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#c8ff4d" />
                <stop offset="1" stopColor="#57e6ff" />
              </linearGradient>
            </defs>
            <rect x="6" y="6" width="220" height="100" rx="8" className="curve-preview__bg" />
            <path d="M 6 106 L 226 6" className="curve-preview__guide" />
            <line x1="118" y1="6" x2="118" y2="106" className="curve-preview__grid" />
            <line x1="6" y1="56" x2="226" y2="56" className="curve-preview__grid" />
            <path d={curvePath} className="curve-preview__curve" />
            <circle cx="6" cy="106" r="3.2" className="curve-preview__dot" />
            <circle cx="226" cy="6" r="3.2" className="curve-preview__dot" />
          </svg>
          <div className="curve-preview__legend">
            <span>{EASING_LABELS[easing]}</span>
            <span>{easing === 'step' ? 'Value holds, then jumps before the next key.' : 'Outgoing easing to the next key.'}</span>
          </div>
        </div>
        {easing === 'bezier' && (
          <>
            <div className="bezier-presets">
              {BEZIER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="btn btn--chip btn--xs"
                  onClick={() => applyEasing('bezier', p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="field-grid field-grid--4">
              <Field label="X1">
                <NumInput value={bezier[0]} step={0.01} precision={2} min={0} max={1} onCommit={(v) => applyEasing('bezier', [v, bezier[1], bezier[2], bezier[3]])} />
              </Field>
              <Field label="Y1">
                <NumInput value={bezier[1]} step={0.01} precision={2} min={-1} max={2} onCommit={(v) => applyEasing('bezier', [bezier[0], v, bezier[2], bezier[3]])} />
              </Field>
              <Field label="X2">
                <NumInput value={bezier[2]} step={0.01} precision={2} min={0} max={1} onCommit={(v) => applyEasing('bezier', [bezier[0], bezier[1], v, bezier[3]])} />
              </Field>
              <Field label="Y2">
                <NumInput value={bezier[3]} step={0.01} precision={2} min={-1} max={2} onCommit={(v) => applyEasing('bezier', [bezier[0], bezier[1], bezier[2], v])} />
              </Field>
            </div>
            <p className="prop-section__hint">
              Cubic bezier control points <code>cubic-bezier({bezier.map((v) => v.toFixed(2)).join(', ')})</code>
            </p>
          </>
        )}
      </PropSection>

      <div className="inspector__actions">
        <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().setTime(key.time)}>
          <Icon name="stepForward" size={14} /> Jump to key
        </button>
        <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().copySelectedKeys()}>
          <Icon name="copy" size={14} /> Copy
        </button>
        <button
          type="button"
          className="btn btn--danger btn--sm"
          onClick={() => useStore.getState().deleteKeys(selected)}
        >
          <Icon name="trash" size={14} /> Delete
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Part inspector                                                      */
/* ------------------------------------------------------------------ */

function descendantIds(rig: Rig, rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of rig.parts) {
      if (p.parentId && out.has(p.parentId) && !out.has(p.id)) {
        out.add(p.id);
        changed = true;
      }
    }
  }
  return out;
}

function resetPose(): PartPose {
  return { ...DEFAULT_PART_POSE };
}

export function PartInspector() {
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const tab = useStore((s) => s.tab);
  const selectedPartId = useStore((s) => s.selectedPartId);
  const activeChar = useStore((s) => getActiveCharacter(s));
  const rig = useStore((s) => getDisplayedRig(s));
  const part = rig?.parts.find((p) => p.id === selectedPartId);
  const [busy, setBusy] = useState(false);
  const [drawingPart, setDrawingPart] = useState<string | null>(null);

  if (!activeChar || !rig || !part) {
    return (
      <EmptyInspector
        icon="bone"
        title="No part selected"
        text="Tap a body part on the stage or choose one in the Layers panel to edit its image, pivot, z-order, tint and pose."
      />
    );
  }

  const char = activeChar;
  const currentRig = rig;
  const p = part;
  const image = p.imageId ? project.images[p.imageId] : undefined;
  const imageSize = image ? { w: image.width, h: image.height } : p.slotSize;
  const isAnimate = tab === 'animate';
  const sampledPose = sampleTrack<PartPose>(findPartTrack(project, char.id, p.id), time);
  const pose: PartPose = sampledPose ? { ...DEFAULT_PART_POSE, ...sampledPose } : resetPose();
  const pct = (v: number) => Math.round(v * 100);

  // Is this part shown at the playhead? A body-swap key can show another rig.
  const shownRigAtTime = useMemo(() => {
    if (!isAnimate) return true;
    const scene = evaluateScene(project, time);
    const ev = scene.characters.find((c) => c.id === char.id);
    return !ev || ev.rigId === currentRig.id;
  }, [project, time, isAnimate, char.id, currentRig.id]);

  const setRest = (patch: Partial<PartRest>, field: string) =>
    useStore.getState().updatePart(p.id, { rest: patch }, { label: 'Edit transform', coalesce: `rest:${p.id}:${field}` });

  const commitPose = (patch: Partial<PartPose>, field: string) => {
    useStore.getState().upsertPartKey(char.id, p.id, { ...pose, ...patch }, { label: 'Keyframe pose', coalesce: `pose:${p.id}:${field}` });
  };

  const replaceImage = async () => {
    setBusy(true);
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0], p.name);
      useStore.getState().assignImageToPart(p.id, asset);
      useStore.getState().showToast(`Image set for ${p.name}`, 'success');
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeImage = () => {
    useStore.getState().assignImageToPart(p.id, null);
    useStore.getState().showToast('Image detached. The asset stays in your library.', 'info');
  };

  const parentOptions = currentRig.parts.filter((x) => !descendantIds(currentRig, p.id).has(x.id));
  const chains = currentRig.ikChains.filter((c) => c.lowerPartId === p.id || c.upperPartId === p.id);
  const tintValid = /^#[0-9a-fA-F]{6}$/.test(p.tint);
  const limit = p.rotationLimit;

  const deletePart = () => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete "${p.name}" from this body? Its keyframes will be removed.`)) return;
    useStore.getState().deletePart(p.id);
  };

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="part-thumb part-thumb--sm">
          {image ? <img src={image.dataUrl} alt="" draggable={false} /> : <Icon name="bone" size={16} />}
        </span>
        <div className="inspector__title">
          <input
            className="input input--title"
            value={p.name}
            aria-label="Part name"
            onChange={(e) => useStore.getState().updatePart(p.id, { name: e.target.value }, { label: 'Rename part', coalesce: `part-name:${p.id}` })}
          />
          <span>
            {PART_ROLE_LABELS[p.role]} · {char.name} / {currentRig.name}
            {p.extra ? ' · extra' : ''}
          </span>
        </div>
      </div>

      <div className="inline-actions">
        <button
          type="button"
          className="btn btn--ghost btn--xs"
          title="Open character settings: body type, placement, face shapes and face position"
          onClick={() => useStore.getState().selectPart(null)}
        >
          <Icon name="user" size={12} /> Character settings
        </button>
      </div>

      {!shownRigAtTime && (
        <p className="callout callout--warn">
          <Icon name="layers" size={14} /> A body-swap key shows another body at this time. Switch the body in the stage bar to edit this rig.
        </p>
      )}

      {/* Artwork */}
      <PropSection title="Artwork" icon="image" right={<span className="badge badge--muted">{imageSize.w}×{imageSize.h}px</span>}>
        <div className="artwork-row">
          <div className="part-thumb part-thumb--lg">
            {image ? <img src={image.dataUrl} alt="" draggable={false} /> : <span className="part-thumb__empty">No image</span>}
          </div>
          <div className="artwork-row__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={replaceImage} disabled={busy}>
              <Icon name="upload" size={14} /> {image ? 'Replace image' : 'Import image'}
            </button>
            {image ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={removeImage}>
                <Icon name="close" size={14} /> Remove
              </button>
            ) : null}
            {isLimbRole(p.role) ? (
              <button type="button" className="btn btn--soft btn--sm" onClick={() => setDrawingPart(p.id)}>
                <Icon name="brush" size={14} /> {image ? 'Redraw limb' : 'Draw limb'}
              </button>
            ) : null}
            <p className="prop-section__hint">PNG, JPG, WebP or SVG. Pictures fit the part slot; use Artwork size to make them bigger or smaller.</p>
          </div>
        </div>

        {isLimbRole(p.role) && drawingPart === p.id ? (
          <LimbPad partId={p.id} partName={p.name} slotW={p.slotSize.w} slotH={p.slotSize.h} onClose={() => setDrawingPart(null)} />
        ) : null}

        {image ? (
          <Field label="Artwork size">
            <div className="range-with-num">
              <RangeField
                value={p.artScale ?? 1}
                min={0.1}
                max={4}
                step={0.01}
                label="Artwork size"
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) =>
                  useStore.getState().updatePart(p.id, { artScale: Math.round(v * 100) / 100 }, { label: 'Resize artwork', coalesce: `artscale:${p.id}` })
                }
              />
              <button
                type="button"
                className="btn btn--ghost btn--xs"
                title="Fit the picture to the part slot"
                onClick={() => useStore.getState().updatePart(p.id, { artScale: 1 }, { label: 'Fit artwork to slot' })}
              >
                Fit
              </button>
            </div>
          </Field>
        ) : null}

        <div className="field-grid">
          <Field label="Tint">
            <div className="tint-row">
              <input
                type="color"
                className="color-input"
                aria-label="Part tint"
                value={tintValid ? p.tint : '#ffffff'}
                onChange={(e) => useStore.getState().updatePart(p.id, { tint: e.target.value }, { label: 'Tint part', coalesce: `tint:${p.id}` })}
              />
              <span className="readout">{tintValid ? p.tint.toUpperCase() : 'No tint'}</span>
              {tintValid && (
                <button
                  type="button"
                  className="icon-btn icon-btn--xs"
                  title="Clear tint"
                  onClick={() => useStore.getState().updatePart(p.id, { tint: '' }, { label: 'Clear tint' })}
                >
                  <Icon name="close" size={13} />
                </button>
              )}
            </div>
          </Field>
          <Field label="Flip horizontally">
            <Toggle checked={p.flipX} onChange={(v) => useStore.getState().updatePart(p.id, { flipX: v }, { label: 'Flip part' })} label="Flip horizontally" />
          </Field>
        </div>

        <Field label="Base opacity">
          <RangeField
            value={p.rest.opacity}
            min={0}
            max={1}
            step={0.01}
            label="Base opacity"
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setRest({ opacity: v }, 'opacity')}
          />
        </Field>
        <div className="field-grid">
          <Field label="Base scale X">
            <NumInput value={p.rest.scaleX} step={0.05} min={0.01} max={20} precision={2} onCommit={(v) => setRest({ scaleX: v }, 'scaleX')} />
          </Field>
          <Field label="Base scale Y">
            <NumInput value={p.rest.scaleY} step={0.05} min={0.01} max={20} precision={2} onCommit={(v) => setRest({ scaleY: v }, 'scaleY')} />
          </Field>
        </div>
      </PropSection>

      {/* Transform */}
      <PropSection
        title="Transform (rest pose)"
        icon="move"
        right={
          <button
            type="button"
            className="btn btn--ghost btn--xs"
            title="Reset rest transform"
            onClick={() =>
              useStore
                .getState()
                .updatePart(p.id, { rest: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 } }, { label: 'Reset transform' })
            }
          >
            Reset
          </button>
        }
      >
        <div className="field-grid">
          <Field label="Position X">
            <NumInput value={p.rest.x} step={2} precision={1} suffix="px" onCommit={(v) => setRest({ x: v }, 'x')} />
          </Field>
          <Field label="Position Y">
            <NumInput value={p.rest.y} step={2} precision={1} suffix="px" onCommit={(v) => setRest({ y: v }, 'y')} />
          </Field>
        </div>
        <Field label="Rotation">
          <div className="range-with-num">
            <RangeField
              value={p.rest.rotation}
              min={-180}
              max={180}
              step={0.5}
              label="Rest rotation"
              format={(v) => `${v.toFixed(1)}°`}
              onChange={(v) => setRest({ rotation: Math.round(v * 10) / 10 }, 'rotation')}
            />
            <NumInput value={p.rest.rotation} step={1} precision={1} suffix="°" onCommit={(v) => setRest({ rotation: clamp(v, -360, 360) }, 'rotation')} />
          </div>
        </Field>
        <p className="prop-section__hint">Position is relative to the parent part&apos;s pivot. In the Rig tab, drag parts on stage to adjust it.</p>
      </PropSection>

      {/* Rig */}
      <PropSection title="Rig & pivot" icon="rig">
        <div className="field-grid">
          <Field label="Pivot X">
            <NumInput
              value={pct(p.pivot.x)}
              step={1}
              min={0}
              max={100}
              precision={1}
              suffix="%"
              onCommit={(v) => useStore.getState().movePivot(p.id, { x: clamp(v / 100, 0, 1), y: p.pivot.y })}
            />
          </Field>
          <Field label="Pivot Y">
            <NumInput
              value={pct(p.pivot.y)}
              step={1}
              min={0}
              max={100}
              precision={1}
              suffix="%"
              onCommit={(v) => useStore.getState().movePivot(p.id, { x: p.pivot.x, y: clamp(v / 100, 0, 1) })}
            />
          </Field>
        </div>
        <div className="field-grid">
          <Field label="Bone tip X">
            <NumInput value={p.bone.x} step={2} precision={1} suffix="px" onCommit={(v) => useStore.getState().updatePart(p.id, { bone: { x: v } }, { label: 'Edit bone', coalesce: `bone:${p.id}:x` })} />
          </Field>
          <Field label="Bone tip Y">
            <NumInput value={p.bone.y} step={2} precision={1} suffix="px" onCommit={(v) => useStore.getState().updatePart(p.id, { bone: { y: v } }, { label: 'Edit bone', coalesce: `bone:${p.id}:y` })} />
          </Field>
        </div>

        <Field label="Parent">
          <select
            className="select"
            value={p.parentId ?? ''}
            onChange={(e) => useStore.getState().setPartParent(p.id, e.target.value || null)}
          >
            <option value="">None (root part)</option>
            {parentOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Z-order (draw front / back)">
          <div className="z-row">
            <button type="button" className="icon-btn icon-btn--sm" title="Bring forward" onClick={() => useStore.getState().movePartZ(p.id, 'up')}>
              <Icon name="arrowUp" size={15} />
            </button>
            <button type="button" className="icon-btn icon-btn--sm" title="Send backward" onClick={() => useStore.getState().movePartZ(p.id, 'down')}>
              <Icon name="arrowDown" size={15} />
            </button>
            <button type="button" className="btn btn--ghost btn--xs" title="Bring to front" onClick={() => useStore.getState().movePartZ(p.id, 'top')}>
              Front
            </button>
            <button type="button" className="btn btn--ghost btn--xs" title="Send to back" onClick={() => useStore.getState().movePartZ(p.id, 'bottom')}>
              Back
            </button>
            <NumInput
              className="num-wrap--z"
              value={p.z}
              step={1}
              precision={0}
              title="Z-order value"
              onCommit={(v) => useStore.getState().updatePart(p.id, { z: Math.round(v) }, { label: 'Set z-order', coalesce: `z:${p.id}` })}
            />
          </div>
        </Field>

        <Field label="Rotation limit (relative to rest)">
          <div className="limit-row">
            <Toggle
              checked={limit !== null}
              onChange={(on) =>
                useStore.getState().updatePart(p.id, { rotationLimit: on ? { min: -90, max: 90 } : null }, { label: on ? 'Enable rotation limit' : 'Disable rotation limit' })
              }
              label="Enable rotation limit"
            />
            {limit !== null ? (
              <>
                <NumInput
                  value={limit.min}
                  step={5}
                  precision={0}
                  min={-360}
                  max={limit.max}
                  suffix="° min"
                  onCommit={(v) => useStore.getState().updatePart(p.id, { rotationLimit: { min: v, max: limit.max } }, { label: 'Edit rotation limit', coalesce: `rlimit:${p.id}` })}
                />
                <NumInput
                  value={limit.max}
                  step={5}
                  precision={0}
                  min={limit.min}
                  max={360}
                  suffix="° max"
                  onCommit={(v) => useStore.getState().updatePart(p.id, { rotationLimit: { min: limit.min, max: v } }, { label: 'Edit rotation limit', coalesce: `rlimit:${p.id}` })}
                />
              </>
            ) : (
              <span className="readout readout--muted">Free rotation</span>
            )}
          </div>
        </Field>

        <div className="ik-box">
          <div className="ik-box__head">
            <span>
              <Icon name="bone" size={14} /> Two-bone IK
            </span>
            {p.parentId ? (
              <button type="button" className="btn btn--soft btn--xs" onClick={() => useStore.getState().addIKChain(p.id)}>
                <Icon name="plus" size={12} /> Add chain
              </button>
            ) : (
              <span className="readout readout--muted">Needs a parent</span>
            )}
          </div>
          {chains.length > 0 ? (
            <div className="chain-chip-row">
              {chains.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`btn btn--chip btn--xs ${c.enabled ? 'is-active' : ''}`}
                  onClick={() => useStore.getState().selectChain(c.id)}
                  title="Edit this IK chain"
                >
                  <Icon name="bone" size={12} /> {c.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="prop-section__hint">Select the lower limb part (for example Lower Arm R) and add a chain. Drag the pink target in Animate to pose it.</p>
          )}
        </div>
      </PropSection>

      {/* Pose at playhead (Animate only) */}
      {isAnimate && (
        <PropSection
          title="Pose at playhead"
          icon="motion"
          right={
            <div className="inline-actions">
              <button type="button" className="btn btn--primary btn--xs" title="Add a keyframe for this part at the playhead" onClick={() => useStore.getState().addKeyForPart(char.id, p.id)}>
                <Icon name="keyframeAdd" size={13} /> Key
              </button>
              <button type="button" className="btn btn--ghost btn--xs" title="Reset pose to rest" onClick={() => useStore.getState().upsertPartKey(char.id, p.id, resetPose(), { label: 'Reset pose' })}>
                Reset
              </button>
            </div>
          }
          hint="Auto-key is on: changing any value keys it at the playhead."
        >
          <div className="field-grid">
            <Field label="Offset X">
              <NumInput value={pose.x} step={2} precision={1} suffix="px" onCommit={(v) => commitPose({ x: v }, 'x')} />
            </Field>
            <Field label="Offset Y">
              <NumInput value={pose.y} step={2} precision={1} suffix="px" onCommit={(v) => commitPose({ y: v }, 'y')} />
            </Field>
          </div>
          <Field label="Rotation">
            <div className="range-with-num">
              <RangeField value={pose.rotation} min={-180} max={180} step={0.5} label="Pose rotation" format={(v) => `${v.toFixed(1)}°`} onChange={(v) => commitPose({ rotation: Math.round(v * 10) / 10 }, 'rotation')} />
              <NumInput value={pose.rotation} step={1} precision={1} suffix="°" onCommit={(v) => commitPose({ rotation: clamp(v, -360, 360) }, 'rotation')} />
            </div>
          </Field>
          <div className="field-grid">
            <Field label="Scale X">
              <NumInput value={pose.scaleX} step={0.05} precision={2} min={0.01} max={20} onCommit={(v) => commitPose({ scaleX: v }, 'scaleX')} />
            </Field>
            <Field label="Scale Y">
              <NumInput value={pose.scaleY} step={0.05} precision={2} min={0.01} max={20} onCommit={(v) => commitPose({ scaleY: v }, 'scaleY')} />
            </Field>
          </div>
          <Field label="Opacity">
            <RangeField value={pose.opacity} min={0} max={1} step={0.01} label="Pose opacity" format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => commitPose({ opacity: v }, 'opacity')} />
          </Field>
          <div className="inline-actions">
            <button type="button" className="btn btn--soft btn--xs" title="Swap X scale sign" onClick={() => commitPose({ scaleX: -pose.scaleX }, 'scaleX')}>
              <Icon name="swap" size={13} /> Flip scale X
            </button>
            <button type="button" className="btn btn--soft btn--xs" title="Swap Y scale sign" onClick={() => commitPose({ scaleY: -pose.scaleY }, 'scaleY')}>
              <Icon name="swap" size={13} /> Flip scale Y
            </button>
          </div>
        </PropSection>
      )}

      <div className="inspector__actions">
        <button type="button" className="btn btn--danger btn--sm" onClick={deletePart}>
          <Icon name="trash" size={14} /> Delete part
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* IK chain inspector                                                  */
/* ------------------------------------------------------------------ */

export function ChainInspector() {
  const project = useStore((s) => s.project);
  const tab = useStore((s) => s.tab);
  const selectedChainId = useStore((s) => s.selectedChainId);
  const activeChar = useStore((s) => getActiveCharacter(s));
  const rig = useStore((s) => getDisplayedRig(s));
  const chain = rig?.ikChains.find((c) => c.id === selectedChainId);
  if (!activeChar || !rig || !chain) {
    return <EmptyInspector icon="bone" title="No IK chain selected" text="Select a chain chip in a part's Rig section or click an IK track header." />;
  }
  const c = chain;
  const upper = rig.parts.find((p) => p.id === c.upperPartId);
  const lower = rig.parts.find((p) => p.id === c.lowerPartId);
  const mode: 'rest' | 'key' = tab === 'rig' ? 'rest' : 'key';
  const move = (x: number, y: number) => useStore.getState().setIKTarget(c.id, { x, y }, mode, `ik-input:${c.id}`);

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="inspector__icon" style={{ color: '#ff63c8' }}>
          <Icon name="bone" size={16} />
        </span>
        <div className="inspector__title">
          <input
            className="input input--title"
            value={c.name}
            aria-label="IK chain name"
            onChange={(e) => useStore.getState().updateIKChain(c.id, { name: e.target.value })}
          />
          <span>
            {upper?.name ?? '?'} → {lower?.name ?? '?'} · {activeChar.name}
          </span>
        </div>
      </div>

      <PropSection title="Chain" icon="sliders">
        <Field label="Enabled">
          <div className="switch-row">
            <Toggle checked={c.enabled} onChange={(v) => useStore.getState().updateIKChain(c.id, { enabled: v })} label="Enable IK chain" />
            <span className="readout">{c.enabled ? 'Solving IK' : 'Off (parts use keyed rotations)'}</span>
          </div>
        </Field>
        <Field label="Bend direction">
          <MiniSeg
            value={String(c.bend) as '1' | '-1'}
            label="Bend direction"
            options={[
              { value: '1', label: 'Left bend', title: 'Bend one way' },
              { value: '-1', label: 'Right bend', title: 'Bend the other way' },
            ]}
            onChange={(v) => useStore.getState().updateIKChain(c.id, { bend: v === '1' ? 1 : -1 })}
          />
        </Field>
      </PropSection>

      <PropSection
        title="Target"
        icon="touch"
        hint={
          mode === 'rest'
            ? 'Rig tab: edits the rest target. Drag the pink handle on stage.'
            : 'Animate: changes key the IK target at the playhead. Drag the pink handle on stage.'
        }
      >
        <div className="field-grid">
          <Field label="Target X">
            <NumInput value={c.target.x} step={2} precision={1} suffix="px" onCommit={(v) => move(v, c.target.y)} />
          </Field>
          <Field label="Target Y">
            <NumInput value={c.target.y} step={2} precision={1} suffix="px" onCommit={(v) => move(c.target.x, v)} />
          </Field>
        </div>
        {mode === 'key' && (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => useStore.getState().setIKTarget(c.id, c.target, 'key')}>
            <Icon name="keyframeAdd" size={14} /> Key IK target
          </button>
        )}
      </PropSection>

      <div className="inspector__actions">
        <button type="button" className="btn btn--danger btn--sm" onClick={() => useStore.getState().removeIKChain(c.id)}>
          <Icon name="trash" size={14} /> Delete IK chain
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Character inspector + face manager                                  */
/* ------------------------------------------------------------------ */

const BODY_ICONS: Record<BodyType, IconName> = { regular: 'rig', southPark: 'scissors', objectShow: 'cube' };

function VariantRow({
  slot,
  variantId,
  name,
  imageId,
  active,
  canDelete,
  onUse,
}: {
  slot: FaceSlot;
  variantId: string;
  name: string;
  imageId: string | null;
  active: boolean;
  canDelete: boolean;
  onUse: () => void;
}) {
  const project = useStore((s) => s.project);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const image = imageId ? project.images[imageId] : undefined;

  const commitName = () => {
    setEditing(false);
    useStore.getState().renameFaceVariant(slot, variantId, draft);
  };
  const replaceImage = async () => {
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0], name);
      useStore.getState().assignImageToFaceVariant(slot, variantId, asset);
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    }
  };

  return (
    <div className={`variant-row ${active ? 'is-active' : ''}`}>
      <button type="button" className="variant-row__main" onClick={onUse} title={`Use "${name}"`}>
        <span className="variant-row__thumb">{image ? <img src={image.dataUrl} alt="" draggable={false} /> : <Icon name="sparkles" size={14} />}</span>
        {editing ? (
          <input
            className="input input--sm variant-row__input"
            autoFocus
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraft(name);
                setEditing(false);
              }
            }}
          />
        ) : (
          <span className="variant-row__name">{name}</span>
        )}
        {active && <span className="variant-row__dot" title="Current" />}
      </button>
      <div className="variant-row__actions">
        <button type="button" className="icon-btn icon-btn--xs" title="Replace image" onClick={replaceImage}>
          <Icon name="upload" size={13} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--xs"
          title="Rename shape"
          onClick={() => {
            setDraft(name);
            setEditing(true);
          }}
        >
          <Icon name="edit" size={13} />
        </button>
        {canDelete && (
          <button type="button" className="icon-btn icon-btn--xs icon-btn--danger" title="Delete shape" onClick={() => useStore.getState().removeFaceVariant(slot, variantId)}>
            <Icon name="trash" size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

export function CharacterInspector() {
  const project = useStore((s) => s.project);
  const tab = useStore((s) => s.tab);
  const activeChar = useStore((s) => getActiveCharacter(s));
  const rig = useStore((s) => getDisplayedRig(s));
  const [busySlot, setBusySlot] = useState<FaceSlot | null>(null);

  if (!activeChar || !rig) {
    return <EmptyInspector icon="user" title="No character" text="Create a character to start rigging." />;
  }
  const char = activeChar;
  const currentRig = rig;
  const info = BODY_TYPE_INFO[char.bodyType];
  const keyingFace = tab === 'animate';

  const addShape = async (slot: FaceSlot) => {
    setBusySlot(slot);
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0]);
      const baseName = files[0].name.replace(/\.[^.]+$/, '') || `Shape ${currentRig.face.variants[slot].length + 1}`;
      useStore.getState().addFaceVariant(slot, baseName, asset, keyingFace);
      useStore.getState().showToast(
        keyingFace ? `${baseName} added to ${slot} and keyed at the playhead` : `${baseName} added to ${slot}`,
        'success',
      );
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    } finally {
      setBusySlot(null);
    }
  };

  const changeBodyType = (bt: BodyType) => {
    if (bt === char.bodyType) return;
    const msg =
      bt === 'southPark'
        ? 'Change to South Park? A big-head cutout scaffold is used. Parts that exist now keep their artwork, geometry and keyframes.'
        : bt === 'objectShow'
          ? 'Change to Object Show? The head is replaced by the body as the face host, and limbs start hidden. Existing parts keep their artwork, geometry and keyframes.'
          : 'Change to Regular? Missing head and arm parts are added. Existing parts keep their artwork, geometry and keyframes.';
    if (window.confirm(msg)) useStore.getState().changeBodyType(bt);
  };

  const deleteChar = () => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete character "${char.name}" and all of its tracks?`)) return;
    useStore.getState().deleteCharacter(char.id);
  };

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="inspector__icon" style={{ color: '#c8ff4d' }}>
          <Icon name="user" size={16} />
        </span>
        <div className="inspector__title">
          <input
            className="input input--title"
            value={char.name}
            aria-label="Character name"
            onChange={(e) => useStore.getState().updateCharacter(char.id, { name: e.target.value }, { coalesce: `char-name:${char.id}` })}
          />
          <span>
            {info.name} · {char.bodies.length} bod{char.bodies.length === 1 ? 'y' : 'ies'}
          </span>
        </div>
      </div>

      <div className="type-card">
        <span className="type-card__icon">
          <Icon name={BODY_ICONS[char.bodyType]} size={18} />
        </span>
        <div>
          <strong>{info.name} body type</strong>
          <p>{info.description}</p>
        </div>
      </div>

      <PropSection title="Body type" icon="rig" hint="Change the body structure of this character. Matching parts keep their artwork and keyframes.">
        <div className="seg seg--full" role="group" aria-label="Body type">
          {(['regular', 'southPark', 'objectShow'] as BodyType[]).map((bt) => (
            <button
              key={bt}
              type="button"
              className={`seg__btn ${char.bodyType === bt ? 'is-active' : ''}`}
              onClick={() => changeBodyType(bt)}
            >
              {BODY_TYPE_INFO[bt].name}
            </button>
          ))}
        </div>
      </PropSection>

      <PropSection title="Character placement" icon="move">
        <div className="field-grid">
          <Field label="Origin X">
            <NumInput value={char.origin.x} step={5} precision={1} suffix="px" onCommit={(v) => useStore.getState().updateCharacter(char.id, { origin: { ...char.origin, x: v } }, { coalesce: `char-pos:${char.id}` })} />
          </Field>
          <Field label="Origin Y">
            <NumInput value={char.origin.y} step={5} precision={1} suffix="px" onCommit={(v) => useStore.getState().updateCharacter(char.id, { origin: { ...char.origin, y: v } }, { coalesce: `char-pos:${char.id}` })} />
          </Field>
        </div>
        <Field label="Scale">
          <RangeField
            value={char.scale}
            min={0.1}
            max={2.5}
            step={0.01}
            label="Character scale"
            format={(v) => `${v.toFixed(2)}×`}
            onChange={(v) => useStore.getState().updateCharacter(char.id, { scale: Math.round(v * 100) / 100 }, { coalesce: `char-scale:${char.id}` })}
          />
        </Field>
        <div className="inline-actions">
          <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().setTab('rig')}>
            <Icon name="rig" size={14} /> Open Rig tab
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => useStore.getState().openModal('rigLibrary')}>
            <Icon name="assets" size={14} /> Rig library
          </button>
        </div>
      </PropSection>

      <PropSection
        title={`Face & expressions — ${currentRig.name}`}
        icon="sparkles"
        hint={
          keyingFace
            ? 'Animate: add a shape or tap one to key it at the playhead. New shapes show on stage right away.'
            : 'Rig: tap a shape to set the default expression. Add images for eyes, brows and mouths. Drag the pink face handle on stage to move the face.'
        }
      >
        {FACE_SLOTS.map((slot) => {
          const variants = currentRig.face.variants[slot] ?? [];
          return (
            <div className="face-slot" key={slot}>
              <div className="face-slot__head">
                <span className="face-slot__title">{slot === 'brows' ? 'Brows' : slot === 'eyes' ? 'Eyes' : 'Mouth'}</span>
                <button
                  type="button"
                  className="btn btn--soft btn--xs"
                  disabled={busySlot === slot}
                  onClick={() => addShape(slot)}
                  title={`Import an image as a new ${slot} shape`}
                >
                  <Icon name="plus" size={12} /> {busySlot === slot ? 'Importing…' : 'Add shape'}
                </button>
              </div>
              {variants.length === 0 ? (
                <p className="prop-section__hint">No {slot} shapes yet. Add an image to start swapping expressions.</p>
              ) : (
                <div className="variant-list">
                  {variants.map((v) => (
                    <VariantRow
                      key={v.id}
                      slot={slot}
                      variantId={v.id}
                      name={v.name}
                      imageId={v.imageId}
                      active={char.faceState[slot] === v.id}
                      canDelete={variants.length > 1}
                      onUse={() => useStore.getState().setFaceVariant(slot, v.id, keyingFace)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        <div className="face-settings">
          <Field label="Face host part">
            <select
              className="select"
              value={currentRig.face.parentPartId ?? ''}
              onChange={(e) => useStore.getState().updateRigFace({ parentPartId: e.target.value || null })}
            >
              <option value="">None</option>
              {currentRig.parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="field-grid">
            <Field label="Offset X">
              <NumInput value={currentRig.face.offset.x} step={2} precision={1} suffix="px" onCommit={(v) => useStore.getState().updateRigFace({ offset: { x: v } })} />
            </Field>
            <Field label="Offset Y">
              <NumInput value={currentRig.face.offset.y} step={2} precision={1} suffix="px" onCommit={(v) => useStore.getState().updateRigFace({ offset: { y: v } })} />
            </Field>
          </div>
          <Field label="Face scale">
            <RangeField value={currentRig.face.scale} min={0.2} max={3} step={0.01} label="Face scale" format={(v) => `${v.toFixed(2)}×`} onChange={(v) => useStore.getState().updateRigFace({ scale: Math.round(v * 100) / 100 })} />
          </Field>
          <div className="face-offsets">
            <span className="field__label">Shape positions (X / Y)</span>
            {FACE_SLOTS.map((slot) => {
              const off = faceSlotOffset(currentRig.face, slot);
              return (
                <div className="face-offset-row" key={slot}>
                  <span className="face-offset-row__label">{slot === 'brows' ? 'Brows' : slot === 'eyes' ? 'Eyes' : 'Mouth'}</span>
                  <NumInput
                    value={off.x}
                    step={2}
                    precision={1}
                    suffix="px"
                    ariaLabel={`${slot} offset X`}
                    onCommit={(v) => useStore.getState().updateRigFace({ slotOffsets: { [slot]: { x: v } } })}
                  />
                  <NumInput
                    value={off.y}
                    step={2}
                    precision={1}
                    suffix="px"
                    ariaLabel={`${slot} offset Y`}
                    onCommit={(v) => useStore.getState().updateRigFace({ slotOffsets: { [slot]: { y: v } } })}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </PropSection>

      <div className="inspector__actions">
        <button type="button" className="btn btn--danger btn--sm" onClick={deleteChar}>
          <Icon name="trash" size={14} /> Delete character
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Background layer inspector                                          */
/* ------------------------------------------------------------------ */

export function BackgroundInspector() {
  const project = useStore((s) => s.project);
  const selectedLayerId = useStore((s) => s.selectedLayerId);
  const layer =
    project.backgrounds.find((b) => b.id === selectedLayerId) ?? project.backgrounds[project.backgrounds.length - 1];
  const [busy, setBusy] = useState(false);

  const update = (patch: Parameters<ReturnType<typeof useStore.getState>['updateBackgroundLayer']>[1], field: string) => {
    if (!layer) return;
    useStore.getState().updateBackgroundLayer(layer.id, patch, { coalesce: `bg:${layer.id}:${field}` });
  };

  const bgColor = /^#[0-9a-fA-F]{6}$/.test(project.settings.backgroundColor) ? project.settings.backgroundColor : '#10131a';

  const replaceImage = async () => {
    if (!layer) return;
    setBusy(true);
    try {
      const files = await pickFiles(IMAGE_ACCEPT, false);
      if (!files[0]) return;
      const asset = await createImageAssetFromFile(files[0]);
      useStore.getState().addImageOnly(asset);
      useStore.getState().updateBackgroundLayer(layer.id, { imageId: asset.id }, { label: 'Replace background image' });
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not import that image', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!layer) {
    return (
      <div className="inspector">
        <PropSection title="Artboard fill" icon="palette">
          <Field label="Background colour">
            <div className="tint-row">
              <input type="color" className="color-input" value={bgColor} aria-label="Background colour" onChange={(e) => useStore.getState().updateSettings({ backgroundColor: e.target.value }, { coalesce: 'bgcolor' })} />
              <span className="readout">{bgColor.toUpperCase()}</span>
            </div>
          </Field>
        </PropSection>
        <EmptyInspector icon="image" title="No background layers" text="Import a PNG, JPG, WebP or SVG as a background layer. Stack several layers, give each its own parallax, then key the camera." />
      </div>
    );
  }

  const l = layer;
  const image = project.images[l.imageId];
  const idx = project.backgrounds.findIndex((b) => b.id === l.id);
  const isFront = idx === project.backgrounds.length - 1;
  const isBack = idx === 0;

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="part-thumb part-thumb--sm">
          {image ? <img src={image.dataUrl} alt="" draggable={false} /> : <Icon name="image" size={16} />}
        </span>
        <div className="inspector__title">
          <input className="input input--title" value={l.name} aria-label="Background layer name" onChange={(e) => update({ name: e.target.value }, 'name')} />
          <span>
            Layer {idx + 1} of {project.backgrounds.length} · parallax {Math.round(l.parallax * 100)}%
          </span>
        </div>
      </div>

      <PropSection title="Layer image" icon="image">
        <div className="inline-actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={replaceImage} disabled={busy}>
            <Icon name="upload" size={14} /> Replace image
          </button>
          <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().duplicateBackgroundLayer(l.id)}>
            <Icon name="duplicate" size={14} /> Duplicate
          </button>
        </div>
        <div className="field-grid">
          <Field label="Visible">
            <Toggle checked={l.visible} onChange={(v) => update({ visible: v }, 'visible')} label="Layer visible" />
          </Field>
          <Field label="Locked">
            <Toggle checked={Boolean(l.locked)} onChange={(v) => update({ locked: v }, 'locked')} label="Layer locked" />
          </Field>
        </div>
      </PropSection>

      <PropSection title="Camera & parallax" icon="camera" hint="Parallax 0% keeps the layer fixed like a far sky; 100% moves fully with the camera. Animate keys with the Camera tool or camera track.">
        <Field label="Parallax depth">
          <RangeField value={l.parallax} min={0} max={1.5} step={0.01} label="Parallax" format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ parallax: Math.round(v * 100) / 100 }, 'parallax')} />
        </Field>
        <Field label="Opacity">
          <RangeField value={l.opacity} min={0} max={1} step={0.01} label="Layer opacity" format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ opacity: v }, 'opacity')} />
        </Field>
      </PropSection>

      <PropSection title="Transform & fit" icon="move">
        <Field label="Fit mode">
          <MiniSeg
            value={l.fit}
            label="Fit mode"
            options={[
              { value: 'cover', label: 'Cover' },
              { value: 'contain', label: 'Contain' },
              { value: 'stretch', label: 'Stretch' },
            ]}
            onChange={(v) => update({ fit: v }, 'fit')}
          />
        </Field>
        <Field label="Scale">
          <RangeField value={l.scale} min={0.2} max={3} step={0.01} label="Layer scale" format={(v) => `${v.toFixed(2)}×`} onChange={(v) => update({ scale: Math.round(v * 100) / 100 }, 'scale')} />
        </Field>
        <div className="field-grid">
          <Field label="Offset X">
            <NumInput value={l.x} step={10} precision={1} suffix="px" onCommit={(v) => update({ x: v }, 'x')} />
          </Field>
          <Field label="Offset Y">
            <NumInput value={l.y} step={10} precision={1} suffix="px" onCommit={(v) => update({ y: v }, 'y')} />
          </Field>
        </div>
      </PropSection>

      <PropSection title="Artboard fill" icon="palette">
        <Field label="Background colour">
          <div className="tint-row">
            <input type="color" className="color-input" value={bgColor} aria-label="Background colour" onChange={(e) => useStore.getState().updateSettings({ backgroundColor: e.target.value }, { coalesce: 'bgcolor' })} />
            <span className="readout">{bgColor.toUpperCase()}</span>
          </div>
        </Field>
      </PropSection>

      <div className="inspector__actions inspector__actions--wrap">
        <button type="button" className="btn btn--soft btn--sm" disabled={isFront} onClick={() => useStore.getState().moveBackgroundLayer(l.id, 1)} title="Bring layer forward">
          <Icon name="arrowUp" size={14} /> Forward
        </button>
        <button type="button" className="btn btn--soft btn--sm" disabled={isBack} onClick={() => useStore.getState().moveBackgroundLayer(l.id, -1)} title="Send layer backward">
          <Icon name="arrowDown" size={14} /> Backward
        </button>
        <button type="button" className="btn btn--danger btn--sm" onClick={() => useStore.getState().removeBackgroundLayer(l.id)}>
          <Icon name="trash" size={14} /> Delete
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Audio clip inspector                                                */
/* ------------------------------------------------------------------ */

const CLIP_SWATCHES = ['#c8ff4d', '#57e6ff', '#ff6bcb', '#ffb347', '#a78bfa', '#4ade80'];

export function ClipInspector({ clipId }: { clipId?: string }) {
  const storeClipId = useStore((s) => s.selectedClipId);
  const id = clipId ?? storeClipId;
  const project = useStore((s) => s.project);
  const clip = project.audioClips.find((c) => c.id === id);
  if (!clip) {
    return (
      <EmptyInspector
        icon="waveform"
        title="No audio clip selected"
        text="Tap a waveform clip on the timeline or import a song, sound effect or voice recording in the Audio tab."
      />
    );
  }
  const c = clip;
  const asset = project.audioAssets[c.assetId];
  const total = asset?.duration ?? 0;
  const len = Math.max(0.05, total - c.trimStart - c.trimEnd);
  const duration = project.settings.duration;
  const update = (patch: Parameters<ReturnType<typeof useStore.getState>['updateAudioClip']>[1], field: string) =>
    useStore.getState().updateAudioClip(c.id, patch, { coalesce: `clip:${c.id}:${field}`, label: 'Edit audio clip' });

  return (
    <div className="inspector">
      <div className="inspector__head">
        <span className="inspector__icon" style={{ color: c.color }}>
          <Icon name="waveform" size={16} />
        </span>
        <div className="inspector__title">
          <input className="input input--title" value={c.name} aria-label="Clip name" onChange={(e) => update({ name: e.target.value }, 'name')} />
          <span>
            {len.toFixed(2)}s of {total.toFixed(2)}s · lane {c.lane + 1}
          </span>
        </div>
      </div>

      <PropSection title="Placement & trim" icon="scissors">
        <div className="field-grid">
          <Field label="Start on timeline">
            <NumInput value={c.start} min={0} max={Math.max(0, duration - 0.05)} step={0.05} precision={2} suffix="s" onCommit={(v) => update({ start: v }, 'start')} />
          </Field>
          <Field label="Lane">
            <NumInput value={c.lane + 1} min={1} max={32} step={1} precision={0} onCommit={(v) => update({ lane: Math.max(0, Math.round(v) - 1) }, 'lane')} />
          </Field>
        </div>
        <div className="field-grid">
          <Field label="Trim from start">
            <NumInput value={c.trimStart} min={0} max={Math.max(0, total - c.trimEnd - 0.05)} step={0.02} precision={2} suffix="s" onCommit={(v) => update({ trimStart: v }, 'trimStart')} />
          </Field>
          <Field label="Trim from end">
            <NumInput value={c.trimEnd} min={0} max={Math.max(0, total - c.trimStart - 0.05)} step={0.02} precision={2} suffix="s" onCommit={(v) => update({ trimEnd: v }, 'trimEnd')} />
          </Field>
        </div>
        <p className="prop-section__hint">Drag the clip on the timeline to move it, or its edges to trim. Vertical drag changes the audio lane.</p>
      </PropSection>

      <PropSection title="Level & fades" icon="sliders">
        <Field label="Volume">
          <RangeField value={c.volume} min={0} max={2} step={0.01} label="Clip volume" format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ volume: v }, 'volume')} />
        </Field>
        <div className="field-grid">
          <Field label="Fade in">
            <NumInput value={c.fadeIn} min={0} max={Math.max(0, len - c.fadeOut)} step={0.02} precision={2} suffix="s" onCommit={(v) => update({ fadeIn: v }, 'fadeIn')} />
          </Field>
          <Field label="Fade out">
            <NumInput value={c.fadeOut} min={0} max={Math.max(0, len - c.fadeIn)} step={0.02} precision={2} suffix="s" onCommit={(v) => update({ fadeOut: v }, 'fadeOut')} />
          </Field>
        </div>
        <div className="field-grid">
          <Field label="Mute">
            <Toggle checked={c.muted} onChange={(v) => update({ muted: v }, 'muted')} label="Mute clip" />
          </Field>
          <Field label="Solo">
            <Toggle checked={c.solo} onChange={(v) => update({ solo: v }, 'solo')} label="Solo clip" />
          </Field>
        </div>
      </PropSection>

      <PropSection title="Colour" icon="palette">
        <div className="swatch-row">
          {CLIP_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`swatch ${c.color.toLowerCase() === hex ? 'is-active' : ''}`}
              style={{ background: hex }}
              title={hex}
              aria-label={`Clip colour ${hex}`}
              onClick={() => update({ color: hex }, 'color')}
            />
          ))}
        </div>
      </PropSection>

      <div className="inspector__actions">
        <button type="button" className="btn btn--soft btn--sm" onClick={() => useStore.getState().setTime(c.start)}>
          <Icon name="stepForward" size={14} /> Jump to clip
        </button>
        <button
          type="button"
          className="btn btn--danger btn--sm"
          onClick={() => {
            useStore.getState().deleteAudioClip(c.id);
            useStore.getState().showToast('Audio clip removed', 'info');
          }}
        >
          <Icon name="trash" size={14} /> Delete clip
        </button>
      </div>
    </div>
  );
}

// Re-export helper parts used in Props panel.
export type { RigPart };
export { Field };
