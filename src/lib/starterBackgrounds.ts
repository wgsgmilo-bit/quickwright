/**
 * Layered demo backgrounds. They are ordinary imported-style image layers so the
 * Backgrounds tab can edit, hide, replace and animate them like any user layer.
 */
import type { ImageAsset } from './types';
import { makeSvgAsset } from './starterArtUtils';

const W = 1280;
const H = 720;

const sky = makeSvgAsset(
  'bg_sky',
  'Aurora Night Sky',
  W,
  H,
  `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="720" gradientUnits="userSpaceOnUse">
      <stop stop-color="#080b1c"/><stop offset=".46" stop-color="#141a40"/><stop offset=".78" stop-color="#2a235e"/><stop offset="1" stop-color="#3b245f"/>
    </linearGradient>
    <radialGradient id="aur1" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(270 250) rotate(15) scale(420 210)">
      <stop stop-color="#58f0ff" stop-opacity=".42"/><stop offset="1" stop-color="#58f0ff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="aur2" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(990 300) rotate(-18) scale(470 240)">
      <stop stop-color="#ff5fc8" stop-opacity=".34"/><stop offset="1" stop-color="#ff5fc8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="aur3" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(640 520) scale(560 190)">
      <stop stop-color="#c8ff4d" stop-opacity=".22"/><stop offset="1" stop-color="#c8ff4d" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <rect width="${W}" height="${H}" fill="url(#aur1)"/>
  <rect width="${W}" height="${H}" fill="url(#aur2)"/>
  <rect width="${W}" height="${H}" fill="url(#aur3)"/>
  <g fill="#ffffff">
    <circle cx="112" cy="84" r="2.2" opacity=".8"/><circle cx="214" cy="156" r="1.6" opacity=".6"/><circle cx="332" cy="62" r="2.6" opacity=".9"/>
    <circle cx="468" cy="112" r="1.8" opacity=".55"/><circle cx="590" cy="48" r="2.2" opacity=".8"/><circle cx="706" cy="138" r="1.5" opacity=".6"/>
    <circle cx="838" cy="72" r="2.8" opacity=".9"/><circle cx="962" cy="142" r="1.7" opacity=".6"/><circle cx="1088" cy="58" r="2.2" opacity=".8"/>
    <circle cx="1196" cy="128" r="2.6" opacity=".85"/><circle cx="172" cy="298" r="1.6" opacity=".5"/><circle cx="422" cy="252" r="2" opacity=".55"/>
    <circle cx="792" cy="270" r="1.8" opacity=".5"/><circle cx="1132" cy="270" r="2.2" opacity=".6"/><circle cx="642" cy="214" r="1.5" opacity=".45"/>
    <circle cx="52" cy="196" r="1.6" opacity=".6"/><circle cx="1232" cy="212" r="1.8" opacity=".55"/>
  </g>
  <g fill="none" stroke="#c8ff4d" stroke-width="3" stroke-linecap="round" opacity=".8">
    <path d="M372 196 L372 216 M362 206 L382 206"/><path d="M922 190 L922 210 M912 200 L932 200"/>
  </g>
  <g fill="none" stroke="#7cf4ff" stroke-width="2.5" stroke-linecap="round" opacity=".65">
    <path d="M672 98 L672 114 M664 106 L680 106"/><path d="M1042 214 L1042 228 M1035 221 L1049 221"/>
  </g>
  <g opacity=".16" fill="#ffffff">
    ${Array.from({ length: 40 }, (_, i) => {
      const x = 24 + ((i * 137) % 1232);
      const y = 36 + ((i * 83) % 400);
      return `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 2 : 1.2}"/>`;
    }).join('')}
  </g>`,
);

const hills = makeSvgAsset(
  'bg_hills',
  'Neon Hills & Grid',
  W,
  H,
  `
  <defs>
    <linearGradient id="h1" x1="0" y1="400" x2="0" y2="720" gradientUnits="userSpaceOnUse">
      <stop stop-color="#2a2c80"/><stop offset="1" stop-color="#14143f"/>
    </linearGradient>
    <linearGradient id="h2" x1="0" y1="470" x2="0" y2="720" gradientUnits="userSpaceOnUse">
      <stop stop-color="#1c1d60"/><stop offset="1" stop-color="#0d0e2c"/>
    </linearGradient>
    <linearGradient id="floor" x1="0" y1="560" x2="0" y2="720" gradientUnits="userSpaceOnUse">
      <stop stop-color="#13143c"/><stop offset="1" stop-color="#090a1f"/>
    </linearGradient>
    <linearGradient id="line" x1="0" y1="0" x2="1280" y2="0" gradientUnits="userSpaceOnUse">
      <stop stop-color="#c8ff4d" stop-opacity="0"/><stop offset=".25" stop-color="#c8ff4d" stop-opacity=".65"/><stop offset=".75" stop-color="#57e6ff" stop-opacity=".65"/><stop offset="1" stop-color="#57e6ff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="380" x2="0" y2="560" gradientUnits="userSpaceOnUse">
      <stop stop-color="#ff7bd5"/><stop offset="1" stop-color="#ffb86b"/>
    </linearGradient>
  </defs>
  <circle cx="870" cy="438" r="104" fill="url(#sun)" opacity=".92"/>
  <g fill="#1a1648" opacity=".55">
    <rect x="790" y="420" width="160" height="9" rx="4"/><rect x="810" y="446" width="120" height="8" rx="4"/>
    <rect x="828" y="472" width="84" height="7" rx="3"/><rect x="846" y="498" width="48" height="6" rx="3"/>
  </g>
  <path d="M0 500 Q170 430 340 486 Q500 536 660 470 Q840 398 1010 470 Q1140 522 1280 462 L1280 720 L0 720 Z" fill="url(#h1)"/>
  <path d="M0 494 Q170 424 340 480 Q500 530 660 464 Q840 392 1010 464 Q1140 516 1280 456" fill="none" stroke="url(#line)" stroke-width="4"/>
  <path d="M0 570 Q220 520 450 556 Q700 596 900 536 Q1090 486 1280 544 L1280 720 L0 720 Z" fill="url(#h2)"/>
  <path d="M0 564 Q220 514 450 550 Q700 590 900 530 Q1090 480 1280 538" fill="none" stroke="#57e6ff" stroke-width="3" opacity=".45"/>
  <path d="M0 612 L1280 612 L1280 720 L0 720 Z" fill="url(#floor)"/>
  <g stroke="#6b7dff" stroke-width="2" opacity=".35">
    <path d="M0 612 L1280 612"/>
    <path d="M640 612 L0 720 M640 612 L200 720 M640 612 L400 720 M640 612 L560 720 M640 612 L720 720 M640 612 L880 720 M640 612 L1080 720 M640 612 L1280 720"/>
    <path d="M0 636 L1280 636 M0 664 L1280 664 M0 696 L1280 696"/>
  </g>
  <path d="M0 612 L1280 612" stroke="#c8ff4d" stroke-width="3" opacity=".55"/>`,
);

const sparkles = makeSvgAsset(
  'bg_sparkles',
  'Floating Sparkles',
  W,
  H,
  `
  <g fill="none" stroke-linecap="round">
    <g stroke="#c8ff4d" stroke-width="5" opacity=".85">
      <path d="M102 178 L102 218 M82 198 L122 198"/><path d="M1184 356 L1184 390 M1167 373 L1201 373"/>
      <path d="M242 556 L242 584 M228 570 L256 570"/>
    </g>
    <g stroke="#57e6ff" stroke-width="4" opacity=".7">
      <path d="M96 430 L96 454 M84 442 L108 442"/><path d="M1112 124 L1112 148 M1100 136 L1124 136"/>
      <path d="M1004 596 L1004 618 M993 607 L1015 607"/>
    </g>
    <g stroke="#ff6bcb" stroke-width="4" opacity=".7">
      <circle cx="1218" cy="552" r="16"/><circle cx="54" cy="292" r="11"/>
      <path d="M330 96 L330 118 M319 107 L341 107"/>
    </g>
  </g>
  <g fill="#ffffff" opacity=".65">
    <circle cx="190" cy="74" r="3"/><circle cx="940" cy="86" r="3"/><circle cx="760" cy="568" r="3"/><circle cx="438" cy="612" r="2.5"/>
  </g>`,
);

export const DEMO_BACKGROUND_IMAGES: Record<string, ImageAsset> = {
  bg_sky: sky,
  bg_hills: hills,
  bg_sparkles: sparkles,
};
