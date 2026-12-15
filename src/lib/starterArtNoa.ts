/**
 * Starter art for Noa — the sample NO-ARMS body-type character.
 * All illustrations are generated in code (SVG) and belong to Quickwright (MIT).
 */
import type { ImageAsset } from './types';
import { FACE_H, FACE_W, makeSvgAsset } from './starterArtUtils';

const OUT = '#1a1226';
const g = (inner: string, width = 7) =>
  `<g stroke="${OUT}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`;

const defs = {
  sweater: `<linearGradient id="sw" x1="30" y1="20" x2="140" y2="152" gradientUnits="userSpaceOnUse"><stop stop-color="#9b8bff"/><stop offset="0.55" stop-color="#7b66f5"/><stop offset="1" stop-color="#5236cf"/></linearGradient>`,
  skin: `<linearGradient id="sk" x1="48" y1="62" x2="156" y2="190" gradientUnits="userSpaceOnUse"><stop stop-color="#b56f4e"/><stop offset="1" stop-color="#8a4c35"/></linearGradient>`,
  beret: `<linearGradient id="br" x1="44" y1="20" x2="164" y2="92" gradientUnits="userSpaceOnUse"><stop stop-color="#ffc15e"/><stop offset="1" stop-color="#f08a35"/></linearGradient>`,
  hair: `<linearGradient id="hr" x1="30" y1="40" x2="170" y2="140" gradientUnits="userSpaceOnUse"><stop stop-color="#4d3382"/><stop offset="1" stop-color="#2a1a4e"/></linearGradient>`,
  legs: `<linearGradient id="lg" x1="14" y1="16" x2="56" y2="118" gradientUnits="userSpaceOnUse"><stop stop-color="#51409e"/><stop offset="1" stop-color="#2a1f5e"/></linearGradient>`,
  legs2: `<linearGradient id="lg2" x1="14" y1="14" x2="52" y2="112" gradientUnits="userSpaceOnUse"><stop stop-color="#473791"/><stop offset="1" stop-color="#241a54"/></linearGradient>`,
  boot: `<linearGradient id="bt" x1="20" y1="14" x2="82" y2="54" gradientUnits="userSpaceOnUse"><stop stop-color="#7ff4e3"/><stop offset="1" stop-color="#2dbfb7"/></linearGradient>`,
  scarf: `<linearGradient id="sc" x1="150" y1="18" x2="8" y2="84" gradientUnits="userSpaceOnUse"><stop stop-color="#8ff8e8"/><stop offset="0.55" stop-color="#4edcd8"/><stop offset="1" stop-color="#2bb7c9"/></linearGradient>`,
};

const torso = g(`
  <rect x="62" y="8" width="46" height="44" rx="18" fill="#43309c" stroke="none"/>
  <path d="M44 30 Q85 6 126 30 L161 116 Q170 146 134 149 L36 149 Q0 146 9 116 Z" fill="url(#sw)"/>
  <path d="M122 22 Q146 60 120 144 L140 147 Q170 142 160 112 L132 28 Z" fill="#432fae" opacity=".5" stroke="none"/>
  <path d="M20 126 Q85 138 150 126 L155 138 Q85 153 15 138 Z" fill="#4b35be" stroke="none"/>
  <path d="M55 34 Q85 52 115 34 L124 46 Q85 68 46 46 Z" fill="#c9bdff" stroke-width="5"/>
  <path d="M52 46 Q85 66 118 46" fill="none" stroke-width="5" stroke-dasharray="2 8" opacity=".8"/>
  <path d="M70 84 L73 94 L83 96 L75 102 L77 112 L70 106 L63 112 L65 102 L57 96 L67 94 Z" fill="#fff1c7" stroke-width="3.5"/>
  <path d="M116 94 L118 99 L123 100 L119 103 L120 108 L116 105 L112 108 L113 103 L109 100 L114 99 Z" fill="#fff1c7" stroke="none"/>
  <circle cx="98" cy="122" r="5" fill="#8ff8e8" stroke-width="3"/>
  <circle cx="60" cy="118" r="3.5" fill="#fff1c7" stroke="none"/>
`);

const head = g(`
  <circle cx="24" cy="76" r="22" fill="url(#hr)"/>
  <circle cx="176" cy="76" r="22" fill="url(#hr)"/>
  <circle cx="30" cy="118" r="15" fill="#a56243"/>
  <circle cx="170" cy="118" r="15" fill="#a56243"/>
  <circle cx="30" cy="136" r="9" fill="none" stroke="#8ff8e8" stroke-width="5"/>
  <circle cx="170" cy="136" r="9" fill="none" stroke="#8ff8e8" stroke-width="5"/>
  <path d="M100 46 C148 46 174 78 174 122 C174 164 146 192 100 192 C54 192 26 164 26 122 C26 78 52 46 100 46 Z" fill="url(#sk)"/>
  <path d="M30 94 Q56 74 82 88 Q102 70 124 86 Q148 76 172 94 L170 112 Q148 96 130 108 Q108 90 86 108 Q62 94 36 112 Z" fill="url(#hr)" stroke-width="6"/>
  <path d="M29 100 Q20 124 30 142 Q40 124 37 104 Z" fill="#33205f" stroke-width="5"/>
  <path d="M171 100 Q180 124 170 142 Q160 124 163 104 Z" fill="#33205f" stroke-width="5"/>
  <path d="M38 86 Q34 20 103 14 Q172 20 162 76 Q104 52 38 86 Z" fill="url(#br)"/>
  <path d="M60 68 Q102 46 162 68" fill="none" stroke="#c95f24" stroke-width="5" opacity=".65"/>
  <path d="M100 14 Q98 2 111 2" fill="none" stroke-width="8"/>
  <path d="M108 6 Q120 0 129 9 Q118 15 108 6 Z" fill="#8fe55a" stroke-width="5"/>
  <ellipse cx="52" cy="148" rx="13" ry="7" fill="#ff7d6d" opacity=".45" stroke="none"/>
  <ellipse cx="148" cy="148" rx="13" ry="7" fill="#ff7d6d" opacity=".45" stroke="none"/>
  <circle cx="49" cy="131" r="2.4" fill="#ffe6b8" stroke="none"/><circle cx="157" cy="131" r="2.4" fill="#ffe6b8" stroke="none"/>
`);

const upperLeg = g(`
  <path d="M12 24 Q32 12 52 24 L56 94 Q56 108 40 110 L24 110 Q8 108 8 94 Z" fill="url(#lg)"/>
  <path d="M16 60 Q30 68 48 60" fill="none" stroke="#8ff8e8" stroke-width="5"/>
  <path d="M21 82 L43 82" stroke="#c9bdff" stroke-width="4" stroke-dasharray="3 6"/>
`);

const lowerLeg = g(`
  <path d="M12 18 Q28 8 44 18 L48 82 Q48 96 34 98 L26 98 Q10 96 10 82 Z" fill="url(#lg2)"/>
  <path d="M10 82 Q28 90 48 82 L48 92 Q44 98 36 99 L22 99 Q12 98 10 92 Z" fill="#1c1546" stroke-width="6"/>
`);

const foot = g(`
  <path d="M20 20 Q28 8 44 12 L56 28 L80 36 Q94 40 92 50 Q90 56 80 56 L18 56 Q8 56 8 44 Q8 32 20 20 Z" fill="url(#boot)"/>
  <path d="M7 48 L93 48 L89 60 L11 60 Z" fill="${OUT}"/>
  <path d="M28 28 L42 28 M32 38 L48 38" stroke="${OUT}" stroke-width="5"/>
  <circle cx="74" cy="42" r="5" fill="#fff1c7" stroke="none"/>
`);

const scarfTail = g(`
  <path d="M152 16 C116 6 90 34 60 28 C38 24 26 46 6 64 C30 76 46 62 62 64 C94 68 114 88 152 64 Z" fill="url(#sc)"/>
  <path d="M130 24 C104 28 92 44 68 44" stroke="#fff1c7" stroke-width="5" fill="none"/>
  <path d="M22 64 L10 86 M36 68 L26 90 M52 68 L44 90" stroke="${OUT}" stroke-width="6" fill="none"/>
  <circle cx="118" cy="64" r="4" fill="#fff1c7" stroke="none"/>
`);

/* --------------------------- face layers --------------------------- */

const dark = '#2a1529';
const eyesOpen = `
  <g fill="${dark}"><ellipse cx="42" cy="74" rx="12" ry="16"/><ellipse cx="98" cy="74" rx="12" ry="16"/></g>
  <g fill="#ffffff"><circle cx="46" cy="68" r="4.6"/><circle cx="102" cy="68" r="4.6"/></g>
  <g fill="#ffd166"><circle cx="39" cy="81" r="2.4"/><circle cx="95" cy="81" r="2.4"/></g>
  <g stroke="${dark}" stroke-width="5" stroke-linecap="round" fill="none"><path d="M29 64 L22 59"/><path d="M111 64 L118 59"/></g>`;
const eyesClosed = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 74 Q42 88 57 74"/><path d="M83 74 Q98 88 113 74"/><path d="M29 76 L23 81"/><path d="M111 76 L117 81"/></g>`;
const eyesWide = `
  <g stroke="${dark}" stroke-width="6"><circle cx="42" cy="74" r="17" fill="#ffffff"/><circle cx="98" cy="74" r="17" fill="#ffffff"/></g>
  <circle cx="43" cy="76" r="8.5" fill="${dark}"/><circle cx="99" cy="76" r="8.5" fill="${dark}"/>
  <circle cx="46" cy="72" r="3" fill="#ffffff"/><circle cx="102" cy="72" r="3" fill="#ffffff"/>`;
const eyesHappy = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 82 Q42 62 57 82"/><path d="M83 82 Q98 62 113 82"/></g>`;

const browsNeutral = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 46 Q41 40 56 44"/><path d="M84 44 Q99 40 113 46"/></g>`;
const browsRaised = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 42 Q41 32 56 38"/><path d="M84 38 Q99 32 113 42"/></g>`;
const browsSerious = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 39 L56 48"/><path d="M113 39 L84 48"/></g>`;

const mouthSmile = `<path d="M44 102 Q70 124 96 102" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`;
const mouthOpen = `
  <path d="M42 98 Q70 92 98 98 Q96 126 70 128 Q44 126 42 98 Z" fill="#3a1a34" stroke="${dark}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M54 117 Q70 106 86 117 Q80 127 70 127 Q60 127 54 117 Z" fill="#ff7b9c"/>
  <path d="M49 100 Q70 95 91 100 L89 105 Q70 101 51 105 Z" fill="#ffffff"/>`;
const mouthOh = `<ellipse cx="70" cy="111" rx="11" ry="14" fill="#3a1a34" stroke="${dark}" stroke-width="6"/>`;
const mouthNeutral = `<path d="M54 108 Q70 114 86 108" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`;

export const NOA_IMAGES: Record<string, ImageAsset> = {
  noa_torso: makeSvgAsset('noa_torso', 'Noa / Poncho', 170, 156, torso, defs.sweater),
  noa_head: makeSvgAsset('noa_head', 'Noa / Head', 200, 195, head, defs.skin + defs.beret + defs.hair),
  noa_upper_leg: makeSvgAsset('noa_upper_leg', 'Noa / Upper Leg', 64, 116, upperLeg, defs.legs),
  noa_lower_leg: makeSvgAsset('noa_lower_leg', 'Noa / Lower Leg', 58, 104, lowerLeg, defs.legs2),
  noa_foot: makeSvgAsset('noa_foot', 'Noa / Boot', 96, 62, foot, defs.boot),
  noa_scarf: makeSvgAsset('noa_scarf', 'Noa / Scarf Tail', 165, 96, scarfTail, defs.scarf),

  noa_eyes_open: makeSvgAsset('noa_eyes_open', 'Noa / Eyes Open', FACE_W, FACE_H, eyesOpen),
  noa_eyes_closed: makeSvgAsset('noa_eyes_closed', 'Noa / Eyes Closed', FACE_W, FACE_H, eyesClosed),
  noa_eyes_wide: makeSvgAsset('noa_eyes_wide', 'Noa / Eyes Wide', FACE_W, FACE_H, eyesWide),
  noa_eyes_happy: makeSvgAsset('noa_eyes_happy', 'Noa / Eyes Happy', FACE_W, FACE_H, eyesHappy),
  noa_brows_neutral: makeSvgAsset('noa_brows_neutral', 'Noa / Brows Neutral', FACE_W, FACE_H, browsNeutral),
  noa_brows_raised: makeSvgAsset('noa_brows_raised', 'Noa / Brows Raised', FACE_W, FACE_H, browsRaised),
  noa_brows_serious: makeSvgAsset('noa_brows_serious', 'Noa / Brows Serious', FACE_W, FACE_H, browsSerious),
  noa_mouth_smile: makeSvgAsset('noa_mouth_smile', 'Noa / Mouth Smile', FACE_W, FACE_H, mouthSmile),
  noa_mouth_open: makeSvgAsset('noa_mouth_open', 'Noa / Mouth Open', FACE_W, FACE_H, mouthOpen),
  noa_mouth_oh: makeSvgAsset('noa_mouth_oh', 'Noa / Mouth Oh', FACE_W, FACE_H, mouthOh),
  noa_mouth_neutral: makeSvgAsset('noa_mouth_neutral', 'Noa / Mouth Neutral', FACE_W, FACE_H, mouthNeutral),
};
