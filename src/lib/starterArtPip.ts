/**
 * Starter art for Pip — the sample REGULAR body-type character.
 * All illustrations are generated in code (SVG) and belong to Quickwright (MIT).
 */
import type { ImageAsset } from './types';
import { FACE_H, FACE_W, makeSvgAsset } from './starterArtUtils';

const OUT = '#121527';
const g = (inner: string, width = 7) =>
  `<g stroke="${OUT}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round">${inner}</g>`;

const pipDefs = {
  hood: `<linearGradient id="hood" x1="34" y1="34" x2="150" y2="194" gradientUnits="userSpaceOnUse"><stop stop-color="#31e2d3"/><stop offset="1" stop-color="#1484a8"/></linearGradient>`,
  skin: `<linearGradient id="skin" x1="52" y1="62" x2="160" y2="192" gradientUnits="userSpaceOnUse"><stop stop-color="#ffd4a4"/><stop offset="1" stop-color="#f0a76a"/></linearGradient>`,
  beanie: `<linearGradient id="beanie" x1="52" y1="24" x2="160" y2="94" gradientUnits="userSpaceOnUse"><stop stop-color="#dcff6a"/><stop offset="1" stop-color="#98e52d"/></linearGradient>`,
  sleeve: `<linearGradient id="sleeve" x1="12" y1="16" x2="56" y2="108" gradientUnits="userSpaceOnUse"><stop stop-color="#2fdccf"/><stop offset="1" stop-color="#1686a8"/></linearGradient>`,
  hand: `<linearGradient id="hand" x1="18" y1="14" x2="52" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#ffd4a4"/><stop offset="1" stop-color="#eba064"/></linearGradient>`,
  pants: `<linearGradient id="pants" x1="20" y1="18" x2="56" y2="124" gradientUnits="userSpaceOnUse"><stop stop-color="#4a56b5"/><stop offset="1" stop-color="#232a63"/></linearGradient>`,
  pants2: `<linearGradient id="pants2" x1="18" y1="14" x2="50" y2="114" gradientUnits="userSpaceOnUse"><stop stop-color="#414da9"/><stop offset="1" stop-color="#1e2458"/></linearGradient>`,
  boot: `<linearGradient id="boot" x1="14" y1="12" x2="88" y2="54" gradientUnits="userSpaceOnUse"><stop stop-color="#d9ff65"/><stop offset="1" stop-color="#93dd2c"/></linearGradient>`,
  scarf: `<linearGradient id="scarf" x1="150" y1="16" x2="10" y2="82" gradientUnits="userSpaceOnUse"><stop stop-color="#ff8b6e"/><stop offset="0.5" stop-color="#ff5f8f"/><stop offset="1" stop-color="#ff4fa3"/></linearGradient>`,
};

const torso = g(`
  <rect x="64" y="12" width="52" height="48" rx="20" fill="#0d6a84" stroke="none"/>
  <path d="M38 56 Q40 31 70 28 L110 28 Q140 31 142 56 L160 146 Q168 186 136 190 L44 190 Q12 186 20 146 Z" fill="url(#hood)"/>
  <path d="M138 58 Q151 110 144 168 Q142 181 128 184 Q148 150 132 68 Z" fill="#0c6d8a" opacity=".55" stroke="none"/>
  <path d="M25 166 Q90 178 155 166 L159 177 Q90 191 21 177 Z" fill="#0f6f8f" stroke="none"/>
  <path d="M58 128 L122 128 L116 166 Q90 175 64 166 Z" fill="#1b9bb5" stroke-width="5"/>
  <path d="M66 138 L114 138" stroke="#c8ff4d" stroke-width="4" stroke-dasharray="2 8" fill="none"/>
  <path d="M90 44 L90 180" stroke="#121527" stroke-width="9" fill="none"/>
  <path d="M90 44 L90 180" stroke="#c8ff4d" stroke-width="4" stroke-dasharray="5 7" fill="none"/>
  <circle cx="90" cy="58" r="6" fill="#c8ff4d" stroke-width="4"/>
  <path d="M131 60 L135 69 L145 70 L137 77 L139 87 L131 82 L123 87 L125 77 L117 70 L127 69 Z" fill="#ffe27a" stroke-width="4"/>
  <path d="M72 40 Q68 58 70 78" fill="none" stroke="#e8fff4" stroke-width="5"/>
  <path d="M108 40 Q112 58 110 78" fill="none" stroke="#e8fff4" stroke-width="5"/>
  <circle cx="70" cy="82" r="5" fill="#c8ff4d" stroke-width="3"/>
  <circle cx="110" cy="82" r="5" fill="#c8ff4d" stroke-width="3"/>
  <path d="M35 70 Q42 82 40 96" stroke="#c8ff4d" stroke-width="6" fill="none"/>
  <path d="M145 70 Q138 82 140 96" stroke="#c8ff4d" stroke-width="6" fill="none"/>
`);

const head = g(`
  <circle cx="32" cy="116" r="17" fill="#f3ad74"/>
  <circle cx="178" cy="116" r="17" fill="#f3ad74"/>
  <circle cx="32" cy="116" r="6" fill="#d9865a" stroke="none"/>
  <circle cx="178" cy="116" r="6" fill="#d9865a" stroke="none"/>
  <path d="M105 48 C152 48 179 78 179 122 C179 164 151 192 105 192 C59 192 31 164 31 122 C31 78 58 48 105 48 Z" fill="url(#skin)"/>
  <path d="M35 94 Q60 76 86 88 Q108 72 134 86 Q156 78 176 96 L174 112 Q154 96 138 108 Q116 92 96 108 Q74 96 48 112 Z" fill="#252744" stroke-width="6"/>
  <path d="M37 102 Q29 124 38 140 Q47 124 44 106 Z" fill="#252744" stroke-width="5"/>
  <path d="M173 102 Q181 124 172 140 Q163 124 166 106 Z" fill="#252744" stroke-width="5"/>
  <path d="M39 86 Q36 30 105 22 Q174 30 171 86 Q105 62 39 86 Z" fill="url(#beanie)"/>
  <path d="M39 84 Q105 60 171 84 L171 104 Q105 80 39 104 Z" fill="#a7e82d"/>
  <path d="M66 82 L62 67 M88 76 L86 58 M110 74 L110 56 M132 76 L134 58 M154 82 L158 67" stroke="#5f8f1d" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>
  <path d="M80 36 Q105 28 130 36" stroke="#f1ffb8" stroke-width="5" fill="none" opacity=".7"/>
  <circle cx="105" cy="21" r="17" fill="#ff6b8b"/>
  <circle cx="100" cy="16" r="5" fill="#ffb3c5" stroke="none"/>
  <ellipse cx="55" cy="148" rx="13" ry="7" fill="#ff7676" opacity=".45" stroke="none"/>
  <ellipse cx="155" cy="148" rx="13" ry="7" fill="#ff7676" opacity=".45" stroke="none"/>
  <circle cx="43" cy="133" r="2.4" fill="#c5744a" stroke="none"/><circle cx="51" cy="137" r="2.2" fill="#c5744a" stroke="none"/>
  <circle cx="167" cy="133" r="2.4" fill="#c5744a" stroke="none"/><circle cx="159" cy="137" r="2.2" fill="#c5744a" stroke="none"/>
`);

const upperArm = g(`
  <path d="M16 24 Q32 8 48 24 L57 86 Q59 107 40 109 L24 109 Q5 107 7 86 Z" fill="url(#sleeve)"/>
  <path d="M7 86 Q32 94 57 86 L57 97 Q59 106 42 108 L22 108 Q5 106 7 97 Z" fill="#0d5d78" stroke-width="6"/>
  <path d="M22 46 L40 46" stroke="#c8ff4d" stroke-width="7"/>
  <circle cx="32" cy="18" r="3.5" fill="${OUT}" stroke="none"/>
`);

const lowerArm = g(`
  <path d="M14 18 Q29 8 44 18 L51 86 Q52 103 36 105 L22 105 Q6 103 7 86 Z" fill="url(#sleeve)"/>
  <path d="M7 86 Q29 94 51 86 L52 95 Q51 102 45 105 L13 105 Q7 102 6 95 Z" fill="#c8ff4d" stroke-width="6"/>
  <path d="M17 38 L41 38" stroke="#127291" stroke-width="4"/>
`);

const hand = g(`
  <path d="M20 24 Q20 8 36 10 Q40 16 38 24 Q52 22 54 34 Q58 47 48 54 Q40 62 28 58 Q12 52 16 36 Z" fill="url(#hand)"/>
  <path d="M34 30 Q35 42 42 44" stroke="#d98b59" stroke-width="4" fill="none"/>
`);

const upperLeg = g(`
  <path d="M12 26 Q37 12 62 26 L66 104 Q66 120 46 122 L28 122 Q9 120 9 104 Z" fill="url(#pants)"/>
  <path d="M22 78 L53 78 L52 96 L23 96 Z" fill="#2b3275" stroke-width="5"/>
  <path d="M27 84 L48 84" stroke="#c8ff4d" stroke-width="3" stroke-dasharray="3 5"/>
  <path d="M13 35 Q37 43 61 35" stroke="#6f7de0" stroke-width="4" fill="none" opacity=".85"/>
`);

const lowerLeg = g(`
  <path d="M12 20 Q33 8 54 20 L56 92 Q55 108 37 110 L29 110 Q11 108 10 92 Z" fill="url(#pants2)"/>
  <path d="M10 92 Q33 100 56 92 L56 104 Q52 112 42 113 L24 113 Q14 112 10 104 Z" fill="#1b2150" stroke-width="6"/>
  <path d="M20 48 L46 48" stroke="#c8ff4d" stroke-width="4" opacity=".9"/>
`);

const foot = g(`
  <path d="M20 20 Q26 6 44 10 L56 26 L82 34 Q96 38 94 50 Q92 56 82 56 L18 56 Q8 56 8 44 Q8 32 20 20 Z" fill="url(#boot)"/>
  <path d="M7 48 L95 48 L91 60 L11 60 Z" fill="${OUT}"/>
  <path d="M26 26 L42 26 M30 36 L48 36" stroke="${OUT}" stroke-width="5"/>
  <circle cx="76" cy="42" r="5" fill="#c8ff4d" stroke="none"/>
`);

const scarfTail = g(`
  <path d="M150 16 C112 8 86 34 58 30 C36 27 26 46 6 66 C30 74 44 62 60 62 C90 62 112 88 150 66 Z" fill="url(#scarf)"/>
  <path d="M130 25 C104 29 92 45 68 45" stroke="#ffd166" stroke-width="5" fill="none"/>
  <path d="M22 64 L10 86 M36 68 L26 90 M52 66 L44 88" stroke="${OUT}" stroke-width="6" fill="none"/>
`);

/* --------------------------- face layers --------------------------- */

const dark = '#1b1d39';
const eyeDefs = (body: string) => body;
const eyesOpen = eyeDefs(`
  <g fill="${dark}"><ellipse cx="42" cy="74" rx="13" ry="17"/><ellipse cx="98" cy="74" rx="13" ry="17"/></g>
  <g fill="#ffffff"><circle cx="46" cy="68" r="5"/><circle cx="102" cy="68" r="5"/></g>
  <g fill="#c8ff4d"><circle cx="39" cy="81" r="2.6"/><circle cx="95" cy="81" r="2.6"/></g>`);
const eyesClosed = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 74 Q42 88 57 74"/><path d="M83 74 Q98 88 113 74"/></g>`;
const eyesWide = `
  <g stroke="${dark}" stroke-width="6"><circle cx="42" cy="74" r="18" fill="#ffffff"/><circle cx="98" cy="74" r="18" fill="#ffffff"/></g>
  <circle cx="43" cy="76" r="9" fill="${dark}"/><circle cx="99" cy="76" r="9" fill="${dark}"/>
  <circle cx="46" cy="72" r="3.2" fill="#ffffff"/><circle cx="102" cy="72" r="3.2" fill="#ffffff"/>`;
const eyesHappy = `<g fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"><path d="M27 82 Q42 62 57 82"/><path d="M83 82 Q98 62 113 82"/></g>`;

const browColor = '#252744';
const browsNeutral = `<g fill="none" stroke="${browColor}" stroke-width="7" stroke-linecap="round"><path d="M27 45 Q41 39 56 44"/><path d="M84 44 Q99 39 113 45"/></g>`;
const browsRaised = `<g fill="none" stroke="${browColor}" stroke-width="7" stroke-linecap="round"><path d="M27 40 Q41 30 56 37"/><path d="M84 37 Q99 30 113 40"/></g>`;
const browsSerious = `<g fill="none" stroke="${browColor}" stroke-width="7" stroke-linecap="round"><path d="M27 38 L56 48"/><path d="M113 38 L84 48"/></g>`;

const mouthSmile = `<path d="M42 102 Q70 126 98 102" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`;
const mouthOpen = `
  <path d="M42 98 Q70 92 98 98 Q96 126 70 128 Q44 126 42 98 Z" fill="#3a1a34" stroke="${dark}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M54 117 Q70 106 86 117 Q80 127 70 127 Q60 127 54 117 Z" fill="#ff7b9c"/>
  <path d="M49 100 Q70 95 91 100 L89 105 Q70 101 51 105 Z" fill="#ffffff"/>`;
const mouthOh = `<ellipse cx="70" cy="111" rx="12" ry="15" fill="#3a1a34" stroke="${dark}" stroke-width="6"/>`;
const mouthNeutral = `<path d="M53 108 Q70 114 87 108" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`;

export const PIP_IMAGES: Record<string, ImageAsset> = {
  pip_torso: makeSvgAsset('pip_torso', 'Pip / Torso', 180, 205, torso, pipDefs.hood + pipDefs.sleeve),
  pip_head: makeSvgAsset('pip_head', 'Pip / Head', 210, 205, head, pipDefs.skin + pipDefs.beanie),
  pip_upper_arm: makeSvgAsset('pip_upper_arm', 'Pip / Upper Arm', 64, 116, upperArm, pipDefs.sleeve),
  pip_lower_arm: makeSvgAsset('pip_lower_arm', 'Pip / Lower Arm', 58, 112, lowerArm, pipDefs.sleeve),
  pip_hand: makeSvgAsset('pip_hand', 'Pip / Hand', 66, 68, hand, pipDefs.hand),
  pip_upper_leg: makeSvgAsset('pip_upper_leg', 'Pip / Upper Leg', 74, 130, upperLeg, pipDefs.pants),
  pip_lower_leg: makeSvgAsset('pip_lower_leg', 'Pip / Lower Leg', 66, 122, lowerLeg, pipDefs.pants2),
  pip_foot: makeSvgAsset('pip_foot', 'Pip / Boot', 98, 62, foot, pipDefs.boot),
  pip_scarf: makeSvgAsset('pip_scarf', 'Pip / Scarf Tail', 165, 96, scarfTail, pipDefs.scarf),

  pip_eyes_open: makeSvgAsset('pip_eyes_open', 'Pip / Eyes Open', FACE_W, FACE_H, eyesOpen),
  pip_eyes_closed: makeSvgAsset('pip_eyes_closed', 'Pip / Eyes Closed', FACE_W, FACE_H, eyesClosed),
  pip_eyes_wide: makeSvgAsset('pip_eyes_wide', 'Pip / Eyes Wide', FACE_W, FACE_H, eyesWide),
  pip_eyes_happy: makeSvgAsset('pip_eyes_happy', 'Pip / Eyes Happy', FACE_W, FACE_H, eyesHappy),
  pip_brows_neutral: makeSvgAsset('pip_brows_neutral', 'Pip / Brows Neutral', FACE_W, FACE_H, browsNeutral),
  pip_brows_raised: makeSvgAsset('pip_brows_raised', 'Pip / Brows Raised', FACE_W, FACE_H, browsRaised),
  pip_brows_serious: makeSvgAsset('pip_brows_serious', 'Pip / Brows Serious', FACE_W, FACE_H, browsSerious),
  pip_mouth_smile: makeSvgAsset('pip_mouth_smile', 'Pip / Mouth Smile', FACE_W, FACE_H, mouthSmile),
  pip_mouth_open: makeSvgAsset('pip_mouth_open', 'Pip / Mouth Open', FACE_W, FACE_H, mouthOpen),
  pip_mouth_oh: makeSvgAsset('pip_mouth_oh', 'Pip / Mouth Oh', FACE_W, FACE_H, mouthOh),
  pip_mouth_neutral: makeSvgAsset('pip_mouth_neutral', 'Pip / Mouth Neutral', FACE_W, FACE_H, mouthNeutral),
};
