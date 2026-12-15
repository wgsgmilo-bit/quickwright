/**
 * Image asset helpers and a small decoded-image cache shared by the PixiJS stage and the
 * Canvas2D exporter. Assets are stored as data URLs, so nothing depends on a network.
 */
import type { ImageAsset } from './types';
import { uid, nowIso } from './ids';

const decoded = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();
const listeners = new Set<() => void>();
let version = 0;

export function subscribeImageCache(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getImageCacheVersion(): number {
  return version;
}

function notify() {
  version += 1;
  for (const fn of listeners) fn();
}

export function getDecodedImage(imageId: string | null | undefined): HTMLImageElement | undefined {
  if (!imageId) return undefined;
  return decoded.get(imageId);
}

/** Load an image asset into an HTMLImageElement (cached by asset id + data URL length). */
export function loadImageAsset(asset: ImageAsset): Promise<HTMLImageElement> {
  const key = asset.id;
  const existing = decoded.get(key);
  if (existing && existing.dataset.qwLen === String(asset.dataUrl.length)) {
    return Promise.resolve(existing);
  }
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.dataset.qwLen = String(asset.dataUrl.length);
    img.onload = () => {
      decoded.set(key, img);
      pending.delete(key);
      notify();
      resolve(img);
    };
    img.onerror = () => {
      pending.delete(key);
      reject(new Error(`Could not decode image "${asset.name}"`));
    };
    img.src = asset.dataUrl;
  });
  pending.set(key, p);
  return p;
}

export async function preloadImages(assets: Record<string, ImageAsset>): Promise<void> {
  await Promise.all(
    Object.values(assets).map((a) => loadImageAsset(a).catch(() => undefined)),
  );
}

export function dropImageFromCache(imageId: string): void {
  if (decoded.delete(imageId)) notify();
}

/* ------------------------------------------------------------------ */
/* Import helpers                                                      */
/* ------------------------------------------------------------------ */

export const SUPPORTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg';
export const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac';

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

function probeImage(dataUrl: string, isSvg: boolean): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if ((!w || !h) && isSvg) {
        // Fall back to parsing width/height/viewBox from the SVG text.
        try {
          const text = decodeURIComponent(dataUrl.split(',')[1] ?? '');
          const vb = /viewBox\s*=\s*["']([^"']+)["']/i.exec(text);
          const wm = /\bwidth\s*=\s*["']\s*([\d.]+)/i.exec(text);
          const hm = /\bheight\s*=\s*["']\s*([\d.]+)/i.exec(text);
          if (wm && hm) {
            w = parseFloat(wm[1]);
            h = parseFloat(hm[1]);
          } else if (vb) {
            const parts = vb[1].trim().split(/[\s,]+/).map(Number);
            w = parts[2] || 512;
            h = parts[3] || 512;
          }
        } catch {
          /* ignore */
        }
      }
      if (!w || !h) {
        w = 512;
        h = 512;
      }
      resolve({ width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
    };
    img.onerror = () => reject(new Error('Unsupported or broken image file. Use PNG, JPG, WebP or SVG.'));
    img.src = dataUrl;
  });
}

/**
 * Turn a picked image file into an ImageAsset. When `existingId` is given the asset replaces
 * that image in-place (used when swapping art on an existing part/variant).
 */
export async function createImageAssetFromFile(file: File, nameOverride?: string): Promise<ImageAsset> {
  const mime = (file.type || guessMimeFromName(file.name)).toLowerCase();
  const isSvg = mime === 'image/svg+xml' || /\.svg$/i.test(file.name);
  if (!isSvg && !mime.startsWith('image/')) {
    throw new Error('Unsupported image file. Use PNG, JPG, WebP or SVG.');
  }
  const dataUrl = await readFileAsDataUrl(file);
  const { width, height } = await probeImage(dataUrl, isSvg);
  return {
    id: uid('img'),
    name: nameOverride ?? (file.name.replace(/\.[^.]+$/, '') || 'Image'),
    mime: isSvg ? 'image/svg+xml' : mime || 'image/png',
    dataUrl,
    width,
    height,
    bytes: file.size,
    createdAt: nowIso(),
  };
}

function guessMimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

/** Create a data-URL image asset directly (used for starter art and programmatic layers). */
export function createSvgImageAssetFromString(id: string, name: string, width: number, height: number, svgBody: string): ImageAsset {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${svgBody}</svg>`;
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return { id, name, mime: 'image/svg+xml', dataUrl, width, height, bytes: dataUrl.length, createdAt: nowIso() };
}
