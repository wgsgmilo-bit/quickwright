/**
 * Canvas 2D frame renderer used by exports and previews.
 *
 * It consumes the same `EvaluatedScene` as the PixiJS stage, so positions, layering,
 * camera moves and face swaps match the editor. PixiJS handles interactive editing;
 * Canvas2D gives deterministic, offscreen rendering for PNG, GIF, WebM and MP4 export.
 */
import type { EvaluatedScene } from './evaluate';
import type { Mat2D } from './types';
import { getDecodedImage } from './imageCache';

const tintCache = new Map<string, HTMLCanvasElement>();

function getTintedImage(imageId: string, img: HTMLImageElement, tint: string): HTMLCanvasElement | HTMLImageElement {
  if (!tint) return img;
  const key = `${imageId}|${tint}|${img.naturalWidth}x${img.naturalHeight}`;
  const cached = tintCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || 1;
  c.height = img.naturalHeight || 1;
  const g = c.getContext('2d');
  if (!g) return img;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = tint;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(img, 0, 0);
  tintCache.set(key, c);
  // Keep the cache bounded.
  if (tintCache.size > 96) {
    const first = tintCache.keys().next().value;
    if (first) tintCache.delete(first);
  }
  return c;
}

function setMatrix(ctx: CanvasRenderingContext2D, matrix: Mat2D, sx: number, sy: number) {
  ctx.setTransform(matrix[0] * sx, matrix[1] * sy, matrix[2] * sx, matrix[3] * sy, matrix[4] * sx, matrix[5] * sy);
}

export interface RenderOptions {
  /** Fills the background with the project colour. When false the canvas stays transparent. */
  transparent?: boolean;
  /** Extra low-level options for debugging. */
  skipImages?: boolean;
}

/**
 * Render a scene into a 2D context. The canvas can be any size; the scene is scaled from its
 * logical stage width/height to the canvas pixel size.
 */
export function renderSceneToContext(
  ctx: CanvasRenderingContext2D,
  scene: EvaluatedScene,
  canvasWidth: number,
  canvasHeight: number,
  opts: RenderOptions = {},
): void {
  const sx = canvasWidth / scene.width;
  const sy = canvasHeight / scene.height;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  if (!opts.transparent) {
    ctx.fillStyle = scene.backgroundColor;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, canvasWidth, canvasHeight);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!opts.skipImages) {
    // Backgrounds (parallax camera applied inside each matrix).
    for (const bg of scene.backgrounds) {
      const img = getDecodedImage(bg.imageId);
      if (!img) continue;
      ctx.globalAlpha = bg.opacity;
      setMatrix(ctx, bg.matrix, sx, sy);
      ctx.drawImage(img, 0, 0, bg.width, bg.height);
    }

    // Characters in painter's order (back to front).
    for (const ch of scene.characters) {
      const parts = ch.parts;
      const faces = ch.faces;
      let faceIndex = 0;
      for (const part of parts) {
        while (faceIndex < faces.length && faces[faceIndex].z < part.z) {
          drawFace(ctx, faces[faceIndex], sx, sy);
          faceIndex += 1;
        }
        if (!part.visible || !part.imageId) continue;
        const img = getDecodedImage(part.imageId);
        if (!img) continue;
        const drawable = getTintedImage(part.imageId, img, part.tint);
        ctx.globalAlpha = part.opacity;
        setMatrix(ctx, part.imageMatrix, sx, sy);
        ctx.drawImage(drawable, 0, 0, part.width, part.height);
      }
      while (faceIndex < faces.length) {
        drawFace(ctx, faces[faceIndex], sx, sy);
        faceIndex += 1;
      }
    }
  }

  ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;

  function drawFace(ctx2: CanvasRenderingContext2D, face: EvaluatedScene['characters'][number]['faces'][number], scx: number, scy: number) {
    const img = getDecodedImage(face.imageId);
    if (!img) return;
    ctx2.globalAlpha = face.opacity;
    setMatrix(ctx2, face.matrix, scx, scy);
    ctx2.drawImage(img, 0, 0, face.width, face.height);
  }
}

/** Convenience helper for synchronous frame rendering into an existing canvas. */
export function renderSceneToCanvas(
  canvas: HTMLCanvasElement,
  scene: EvaluatedScene,
  opts: RenderOptions = {},
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  renderSceneToContext(ctx, scene, canvas.width, canvas.height, opts);
}
