import type { ImageAsset } from './types';
import { nowIso } from './ids';

export function svgDoc(w: number, h: number, body: string, defs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${
    defs ? `<defs>${defs}</defs>` : ''
  }${body}</svg>`;
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function makeSvgAsset(id: string, name: string, w: number, h: number, body: string, defs = ''): ImageAsset {
  const dataUrl = svgDataUrl(svgDoc(w, h, body, defs));
  return {
    id,
    name,
    mime: 'image/svg+xml',
    dataUrl,
    width: w,
    height: h,
    bytes: dataUrl.length,
    createdAt: nowIso(),
  };
}

/** Shared face-slot canvas size so every face layer lines up when centred on the face anchor. */
export const FACE_W = 140;
export const FACE_H = 130;
