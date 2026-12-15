/**
 * Starter art for Orby — the sample OBJECT SHOW body-type character.
 * Orby has two bodies ("Closed" and "Open") with the face living inside the body shape.
 * All illustrations are generated in code (SVG) and belong to Quickwright (MIT).
 */
import type { ImageAsset } from './types';
import { FACE_H, FACE_W, makeSvgAsset } from './starterArtUtils';

const OUT = '#0a0e20';
const g = (inner: string, width = 7) =>
  `<g stroke="${OUT}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`;

const defs = {
  lid: `<linearGradient id="lid" x1="24" y1="46" x2="206" y2="100" gradientUnits="userSpaceOnUse"><stop stop-color="#63a4ff"/><stop offset="1" stop-color="#2a55d6"/></linearGradient>`,
  box: `<linearGradient id="box" x1="22" y1="90" x2="208" y2="190" gradientUnits="userSpaceOnUse"><stop stop-color="#3a72f2"/><stop offset="1" stop-color="#1e3aa8"/></linearGradient>`,
  screen: `<radialGradient id="scr" cx="115" cy="138" r="95" gradientUnits="userSpaceOnUse"><stop stop-color="#253468"/><stop offset="0.7" stop-color="#121a3a"/><stop offset="1" stop-color="#0b1028"/></radialGradient>`,
  glow: `<linearGradient id="glow" x1="50" y1="20" x2="180" y2="130" gradientUnits="userSpaceOnUse"><stop stop-color="#f5ff9b"/><stop offset="0.45" stop-color="#b9ff4d"/><stop offset="1" stop-color="#ffc857"/></linearGradient>`,
  arm: `<linearGradient id="arm" x1="10" y1="12" x2="40" y2="70" gradientUnits="userSpaceOnUse"><stop stop-color="#6ab4ff"/><stop offset="1" stop-color="#2d58d8"/></linearGradient>`,
  leg: `<linearGradient id="leg" x1="10" y1="10" x2="42" y2="74" gradientUnits="userSpaceOnUse"><stop stop-color="#4c85ff"/><stop offset="1" stop-color="#203cab"/></linearGradient>`,
  shoe: `<linearGradient id="shoe" x1="16" y1="10" x2="72" y2="46" gradientUnits="userSpaceOnUse"><stop stop-color="#dcff6a"/><stop offset="1" stop-color="#8fdc2b"/></linearGradient>`,
  hand: `<radialGradient id="hand" cx="20" cy="16" r="36" gradientUnits="userSpaceOnUse"><stop stop-color="#e8ff8e"/><stop offset="1" stop-color="#a8e52f"/></radialGradient>`,
};

const closedBody = g(`
  <path d="M84 46 Q84 18 115 18 Q146 18 146 46" fill="none" stroke-width="11"/>
  <path d="M84 46 Q84 18 115 18 Q146 18 146 46" fill="none" stroke="#69b2ff" stroke-width="5"/>
  <rect x="20" y="58" width="190" height="50" rx="24" fill="url(#lid)"/>
  <path d="M36 68 Q115 56 194 68" fill="none" stroke="#9cc8ff" stroke-width="5" opacity=".7"/>
  <rect x="14" y="92" width="202" height="98" rx="24" fill="url(#box)"/>
  <path d="M32 100 L52 100" stroke="#8ebcff" stroke-width="5" opacity=".7"/>
  <rect x="38" y="100" width="154" height="76" rx="18" fill="url(#scr)" stroke="#6ff5ff" stroke-width="4"/>
  <rect x="44" y="106" width="142" height="64" rx="14" fill="none" stroke="#6ff5ff" stroke-width="2" opacity=".25"/>
  <rect x="95" y="80" width="40" height="26" rx="9" fill="#c8ff4d" stroke-width="6"/>
  <circle cx="115" cy="93" r="6" fill="${OUT}" stroke="none"/>
  <circle cx="30" cy="110" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="200" cy="110" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="30" cy="172" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="200" cy="172" r="4.5" fill="#ffd166" stroke-width="3"/>
  <rect x="62" y="186" width="36" height="10" rx="5" fill="#c8ff4d" stroke-width="5"/>
  <rect x="132" y="186" width="36" height="10" rx="5" fill="#c8ff4d" stroke-width="5"/>
  <path d="M186 78 L204 96" stroke="#ff6bcb" stroke-width="6" opacity=".9"/>
  <path d="M26 78 L14 90" stroke="#ff6bcb" stroke-width="6" opacity=".9"/>
`);

const openBody = g(`
  <path d="M80 116 Q74 60 40 44 Q28 26 52 20 L168 20 Q196 22 190 50 Q158 68 150 116 Z" fill="#2b4fc4"/>
  <path d="M86 112 Q84 70 56 48 L170 48 Q150 72 144 112 Z" fill="url(#glow)" stroke-width="6"/>
  <path d="M100 44 L104 58 L118 62 L104 68 L100 82 L96 68 L82 62 L96 58 Z" fill="#ffffff" stroke="none" opacity=".85"/>
  <circle cx="144" cy="86" r="6" fill="#ffffff" stroke="none" opacity=".8"/>
  <circle cx="70" cy="90" r="4" fill="#ffffff" stroke="none" opacity=".8"/>
  <path d="M50 24 L168 24" stroke="#8ebcff" stroke-width="6" opacity=".6" fill="none"/>
  <rect x="14" y="130" width="202" height="96" rx="24" fill="url(#box)"/>
  <path d="M34 114 L196 114" stroke="${OUT}" stroke-width="12" stroke-linecap="round"/>
  <path d="M34 114 L196 114" stroke="#8ebcff" stroke-width="5" stroke-linecap="round"/>
  <rect x="38" y="139" width="154" height="76" rx="18" fill="url(#scr)" stroke="#6ff5ff" stroke-width="4"/>
  <rect x="44" y="145" width="142" height="64" rx="14" fill="none" stroke="#6ff5ff" stroke-width="2" opacity=".25"/>
  <circle cx="30" cy="148" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="200" cy="148" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="30" cy="210" r="4.5" fill="#ffd166" stroke-width="3"/>
  <circle cx="200" cy="210" r="4.5" fill="#ffd166" stroke-width="3"/>
  <rect x="62" y="224" width="36" height="10" rx="5" fill="#c8ff4d" stroke-width="5"/>
  <rect x="132" y="224" width="36" height="10" rx="5" fill="#c8ff4d" stroke-width="5"/>
`);

const upperArm = g(`
  <path d="M10 22 Q23 8 36 22 L40 60 Q40 74 23 74 Q6 74 6 60 Z" fill="url(#arm)"/>
  <path d="M11 48 Q23 54 35 48" fill="none" stroke="#c8ff4d" stroke-width="5"/>
  <circle cx="23" cy="20" r="4" fill="#ffd166" stroke-width="3"/>
`);

const lowerArm = g(`
  <path d="M9 18 Q21 8 33 18 L36 56 Q36 70 21 70 Q6 70 6 56 Z" fill="url(#arm)"/>
  <path d="M8 58 Q21 64 34 58" fill="none" stroke="${OUT}" stroke-width="5"/>
`);

const hand = g(`
  <circle cx="27" cy="28" r="20" fill="url(#hand)"/>
  <path d="M18 24 Q22 18 28 22" fill="none" stroke="#6f9f18" stroke-width="4"/>
  <circle cx="20" cy="17" r="4" fill="#ffffff" opacity=".55" stroke="none"/>
`);

const upperLeg = g(`
  <path d="M11 22 Q25 8 39 22 L43 62 Q43 76 25 76 Q8 76 8 62 Z" fill="url(#leg)"/>
  <path d="M12 48 Q25 54 39 48" fill="none" stroke="#6ff5ff" stroke-width="5"/>
`);

const lowerLeg = g(`
  <path d="M9 18 Q23 8 37 18 L40 58 Q40 72 23 72 Q6 72 6 58 Z" fill="url(#leg)"/>
  <path d="M9 58 Q23 64 37 58" fill="none" stroke="${OUT}" stroke-width="5"/>
`);

const foot = g(`
  <path d="M18 16 Q25 6 40 10 L52 24 L72 30 Q86 34 84 42 Q82 48 72 48 L16 48 Q6 48 6 38 Q6 27 18 16 Z" fill="url(#shoe)"/>
  <path d="M5 40 L85 40 L81 50 L9 50 Z" fill="${OUT}"/>
  <path d="M24 24 L38 24 M28 32 L44 32" stroke="${OUT}" stroke-width="5"/>
  <circle cx="66" cy="34" r="4" fill="#ffffff" stroke="none" opacity=".7"/>
`);

/* --------------------------- face layers (neon screen style) --------------------------- */

const cyan = '#aef9ff';
const lime = '#c8ff4d';
const ink = '#061021';
const eyesOpen = `
  <g fill="${cyan}" stroke="${ink}" stroke-width="5"><rect x="27" y="58" width="28" height="34" rx="14"/><rect x="85" y="58" width="28" height="34" rx="14"/></g>
  <g fill="${ink}"><circle cx="41" cy="75" r="5.5"/><circle cx="99" cy="75" r="5.5"/></g>
  <g fill="#ffffff"><circle cx="43" cy="72" r="2.2"/><circle cx="101" cy="72" r="2.2"/></g>`;
const eyesClosed = `<g fill="none" stroke="${cyan}" stroke-width="7" stroke-linecap="round"><path d="M27 72 Q41 86 55 72"/><path d="M85 72 Q99 86 113 72"/></g>`;
const eyesWide = `
  <g fill="${cyan}" stroke="${ink}" stroke-width="5"><circle cx="42" cy="74" r="18"/><circle cx="98" cy="74" r="18"/></g>
  <g fill="${ink}"><circle cx="43" cy="76" r="7.5"/><circle cx="99" cy="76" r="7.5"/></g>
  <g fill="#ffffff"><circle cx="46" cy="72" r="3"/><circle cx="102" cy="72" r="3"/></g>`;
const eyesHappy = `<g fill="none" stroke="${cyan}" stroke-width="7" stroke-linecap="round"><path d="M27 82 Q41 62 55 82"/><path d="M85 82 Q99 62 113 82"/></g>`;

const browsNeutral = `<g fill="none" stroke="${lime}" stroke-width="7" stroke-linecap="round"><path d="M27 48 L56 44"/><path d="M84 44 L113 48"/></g>`;
const browsRaised = `<g fill="none" stroke="${lime}" stroke-width="7" stroke-linecap="round"><path d="M27 42 Q41 32 56 38"/><path d="M84 38 Q99 32 113 42"/></g>`;
const browsSerious = `<g fill="none" stroke="${lime}" stroke-width="7" stroke-linecap="round"><path d="M27 38 L56 50"/><path d="M113 38 L84 50"/></g>`;

const mouthSmile = `<path d="M42 102 Q70 124 98 102" fill="none" stroke="${lime}" stroke-width="7" stroke-linecap="round"/>`;
const mouthOpen = `
  <path d="M42 98 Q70 92 98 98 Q96 126 70 128 Q44 126 42 98 Z" fill="#06213a" stroke="${lime}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M54 117 Q70 106 86 117 Q80 127 70 127 Q60 127 54 117 Z" fill="#ff6bcb"/>
  <path d="M49 100 Q70 95 91 100 L89 105 Q70 101 51 105 Z" fill="${cyan}"/>`;
const mouthOh = `<ellipse cx="70" cy="111" rx="12" ry="15" fill="#06213a" stroke="${lime}" stroke-width="6"/>`;
const mouthNeutral = `<path d="M52 108 Q70 114 88 108" fill="none" stroke="${lime}" stroke-width="7" stroke-linecap="round"/>`;

export const ORBY_IMAGES: Record<string, ImageAsset> = {
  orby_body_closed: makeSvgAsset('orby_body_closed', 'Orby / Body — Closed', 230, 195, closedBody, defs.lid + defs.box + defs.screen),
  orby_body_open: makeSvgAsset('orby_body_open', 'Orby / Body — Open', 230, 236, openBody, defs.lid + defs.box + defs.screen + defs.glow),
  orby_upper_arm: makeSvgAsset('orby_upper_arm', 'Orby / Upper Arm', 46, 78, upperArm, defs.arm),
  orby_lower_arm: makeSvgAsset('orby_lower_arm', 'Orby / Lower Arm', 42, 74, lowerArm, defs.arm),
  orby_hand: makeSvgAsset('orby_hand', 'Orby / Hand', 54, 54, hand, defs.hand),
  orby_upper_leg: makeSvgAsset('orby_upper_leg', 'Orby / Upper Leg', 50, 80, upperLeg, defs.leg),
  orby_lower_leg: makeSvgAsset('orby_lower_leg', 'Orby / Lower Leg', 46, 76, lowerLeg, defs.leg),
  orby_foot: makeSvgAsset('orby_foot', 'Orby / Shoe', 78, 52, foot, defs.shoe),

  orby_eyes_open: makeSvgAsset('orby_eyes_open', 'Orby / Eyes Open', FACE_W, FACE_H, eyesOpen),
  orby_eyes_closed: makeSvgAsset('orby_eyes_closed', 'Orby / Eyes Closed', FACE_W, FACE_H, eyesClosed),
  orby_eyes_wide: makeSvgAsset('orby_eyes_wide', 'Orby / Eyes Wide', FACE_W, FACE_H, eyesWide),
  orby_eyes_happy: makeSvgAsset('orby_eyes_happy', 'Orby / Eyes Happy', FACE_W, FACE_H, eyesHappy),
  orby_brows_neutral: makeSvgAsset('orby_brows_neutral', 'Orby / Brows Neutral', FACE_W, FACE_H, browsNeutral),
  orby_brows_raised: makeSvgAsset('orby_brows_raised', 'Orby / Brows Raised', FACE_W, FACE_H, browsRaised),
  orby_brows_serious: makeSvgAsset('orby_brows_serious', 'Orby / Brows Serious', FACE_W, FACE_H, browsSerious),
  orby_mouth_smile: makeSvgAsset('orby_mouth_smile', 'Orby / Mouth Smile', FACE_W, FACE_H, mouthSmile),
  orby_mouth_open: makeSvgAsset('orby_mouth_open', 'Orby / Mouth Open', FACE_W, FACE_H, mouthOpen),
  orby_mouth_oh: makeSvgAsset('orby_mouth_oh', 'Orby / Mouth Oh', FACE_W, FACE_H, mouthOh),
  orby_mouth_neutral: makeSvgAsset('orby_mouth_neutral', 'Orby / Mouth Neutral', FACE_W, FACE_H, mouthNeutral),
};
