import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from './Icon';
import { useStore } from '../store';
import { uid, nowIso } from '../lib/ids';
import type { ImageAsset } from '../lib/types';

const PRESET_COLORS = ['#e8edf7', '#ffd4a4', '#f0a76a', '#7dd3fc', '#c8ff4d', '#ff63b8', '#8b95a8'];

/**
 * Drawing pad for arm and leg parts. Draw with a finger, stylus or mouse,
 * then save the sketch as the part's picture. The pad matches the part's slot shape.
 */
export function LimbPad({
  partId,
  partName,
  slotW,
  slotH,
  onClose,
}: {
  partId: string;
  partName: string;
  slotW: number;
  slotH: number;
  onClose: () => void;
}) {
  const dims = useMemo(() => {
    const ratio = Math.min(2.4, Math.max(0.4, slotW / Math.max(1, slotH)));
    const area = 512 * 512;
    return {
      w: Math.max(128, Math.round(Math.sqrt(area * ratio) / 2) * 2),
      h: Math.max(128, Math.round(Math.sqrt(area / ratio) / 2) * 2),
    };
  }, [slotW, slotH]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokeRef = useRef<{ pointerId: number; last: { x: number; y: number } } | null>(null);
  const historyRef = useRef<string[]>([]);
  const [color, setColor] = useState('#e8edf7');
  const [brush, setBrush] = useState(28);
  const [hasInk, setHasInk] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, []);

  const pointFromEvent = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * dims.w,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * dims.h,
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.preventDefault();
    try {
      historyRef.current.push(canvas.toDataURL('image/png'));
      if (historyRef.current.length > 10) historyRef.current.shift();
      setCanUndo(true);
    } catch {
      /* Undo is optional if the canvas cannot be snapshotted. */
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const p = pointFromEvent(e);
    strokeRef.current = { pointerId: e.pointerId, last: p };
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, brush / 2, 0, Math.PI * 2);
    ctx.fill();
    setHasInk(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current;
    const ctx = canvasRef.current?.getContext('2d');
    if (!stroke || stroke.pointerId !== e.pointerId || !ctx) return;
    e.preventDefault();
    const p = pointFromEvent(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = brush;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.last.x, stroke.last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    stroke.last = p;
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (strokeRef.current?.pointerId !== e.pointerId) return;
    strokeRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const undo = () => {
    const prev = historyRef.current.pop();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!prev || !canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, dims.w, dims.h);
      ctx.drawImage(img, 0, 0, dims.w, dims.h);
    };
    img.src = prev;
    setCanUndo(historyRef.current.length > 0);
    setHasInk(historyRef.current.length > 0);
  };

  const clear = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dims.w, dims.h);
    historyRef.current = [];
    setCanUndo(false);
    setHasInk(false);
  };

  const useDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk || saving) return;
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const asset: ImageAsset = {
        id: uid('img'),
        name: `${partName} drawing`,
        mime: 'image/png',
        dataUrl,
        width: dims.w,
        height: dims.h,
        bytes: Math.max(1, Math.round((dataUrl.length - 22) * 0.75)),
        createdAt: nowIso(),
      };
      useStore.getState().assignImageToPart(partId, asset);
      useStore.getState().showToast(`Drawing saved for ${partName}`, 'success');
      onClose();
    } catch (err) {
      useStore.getState().showToast(err instanceof Error ? err.message : 'Could not save the drawing', 'error');
      setSaving(false);
    }
  };

  return (
    <div className="limb-pad">
      <div className="limb-pad__head">
        <span className="limb-pad__title">
          <Icon name="brush" size={14} /> Draw {partName}
        </span>
        <span className="limb-pad__hint">
          Sketch the limb with your finger. It fills the part slot when you save. Use Artwork size to make it bigger or smaller later.
        </span>
      </div>
      <canvas
        ref={canvasRef}
        width={dims.w}
        height={dims.h}
        className="limb-pad__canvas"
        style={{ aspectRatio: `${dims.w} / ${dims.h}` }}
        aria-label={`Drawing pad for ${partName}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <div className="limb-pad__colors" role="group" aria-label="Brush colour">
        {PRESET_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`limb-pad__swatch ${color.toLowerCase() === c ? 'is-active' : ''}`}
            style={{ background: c }}
            aria-label={`Brush colour ${c}`}
            aria-pressed={color.toLowerCase() === c}
            onClick={() => setColor(c)}
          />
        ))}
        <input
          type="color"
          className="limb-pad__color"
          aria-label="Custom brush colour"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
      </div>
      <label className="limb-pad__brush">
        <span>Brush size</span>
        <input type="range" min={6} max={80} step={2} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
        <em>{brush}</em>
      </label>
      <div className="limb-pad__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          Close
        </button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={!canUndo} onClick={undo}>
          <Icon name="undo" size={14} /> Undo
        </button>
        <button type="button" className="btn btn--ghost btn--sm" disabled={!hasInk} onClick={clear}>
          <Icon name="trash" size={14} /> Clear
        </button>
        <span className="tl-spacer" />
        <button type="button" className="btn btn--primary btn--sm" disabled={!hasInk || saving} onClick={useDrawing}>
          <Icon name="check" size={14} /> Use drawing
        </button>
      </div>
    </div>
  );
}
