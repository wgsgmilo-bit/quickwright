import { useId, type CSSProperties, type ReactNode } from 'react';

/**
 * Quickwright's custom icon set. Every icon is hand-built from simple 24×24 line geometry
 * so the UI has one consistent family with no external icon font or image requests.
 */
const ICONS = {
  play: <path d="M8 5.2v13.6L19 12z" fill="currentColor" stroke="none" />,
  pause: (
    <g fill="currentColor" stroke="none">
      <rect x="6.5" y="5" width="4" height="14" rx="1.3" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.3" />
    </g>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none" />,
  record: (
    <g>
      <circle cx="12" cy="12" r="6.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="9" opacity=".35" />
    </g>
  ),
  loop: (
    <g>
      <path d="M17 3.5l3 3-3 3" />
      <path d="M20 6.5H8a4.5 4.5 0 0 0-4.5 4.5V12" />
      <path d="M7 20.5l-3-3 3-3" />
      <path d="M4 17.5h12a4.5 4.5 0 0 0 4.5-4.5V12" />
    </g>
  ),
  skipStart: (
    <g>
      <path d="M6 5v14" />
      <path d="M19 5.5v13L9 12z" fill="currentColor" stroke="none" />
    </g>
  ),
  skipEnd: (
    <g>
      <path d="M18 5v14" />
      <path d="M5 5.5v13L15 12z" fill="currentColor" stroke="none" />
    </g>
  ),
  stepBack: (
    <g>
      <path d="M15.5 6.5L9 12l6.5 5.5" />
      <path d="M6.5 6.5v11" />
    </g>
  ),
  stepForward: (
    <g>
      <path d="M8.5 6.5L15 12l-6.5 5.5" />
      <path d="M17.5 6.5v11" />
    </g>
  ),
  undo: (
    <g>
      <path d="M8.5 5L4 9.5 8.5 14" />
      <path d="M4.5 9.5H14a5 5 0 0 1 5 5v1.5" />
    </g>
  ),
  redo: (
    <g>
      <path d="M15.5 5L20 9.5 15.5 14" />
      <path d="M19.5 9.5H10a5 5 0 0 0-5 5v1.5" />
    </g>
  ),
  save: (
    <g>
      <path d="M4.5 4.5h11l4 4v11h-15z" />
      <path d="M8 4.5v5h7v-5" />
      <path d="M7.5 19.5v-6h9v6" />
    </g>
  ),
  folder: (
    <g>
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
      <path d="M3.8 10.5h16.4" />
    </g>
  ),
  upload: (
    <g>
      <path d="M12 16V4.5" />
      <path d="M7.5 9L12 4.5 16.5 9" />
      <path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
    </g>
  ),
  download: (
    <g>
      <path d="M12 4.5V16" />
      <path d="M7.5 11.5L12 16l4.5-4.5" />
      <path d="M4.5 15.5v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3" />
    </g>
  ),
  export: (
    <g>
      <path d="M13 4.5h6.5V11" />
      <path d="M19.5 4.5L11 13" />
      <path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </g>
  ),
  settings: (
    <g>
      <path d="M4 7h8M16 7h4M4 12h3M11 12h9M4 17h10M18 17h2" />
      <circle cx="14" cy="7" r="2.2" />
      <circle cx="9" cy="12" r="2.2" />
      <circle cx="16" cy="17" r="2.2" />
    </g>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
  chevronLeft: <path d="M15 6l-6 6 6 6" />,
  chevronRight: <path d="M9 6l6 6-6 6" />,
  arrowUp: <path d="M12 19V5M6.5 10.5L12 5l5.5 5.5" />,
  arrowDown: <path d="M12 5v14M6.5 13.5L12 19l5.5-5.5" />,
  arrowLeft: <path d="M19 12H5M10.5 6.5L5 12l5.5 5.5" />,
  arrowRight: <path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </g>
  ),
  trash: (
    <g>
      <path d="M4.5 7h15" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12" />
      <path d="M10 11v5.5M14 11v5.5" />
    </g>
  ),
  copy: (
    <g>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.2" />
      <path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </g>
  ),
  paste: (
    <g>
      <path d="M9 4.5H7A2 2 0 0 0 5 6.5v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-12a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="3.4" rx="1.2" />
      <path d="M8.5 11.5h7M8.5 15h5" />
    </g>
  ),
  duplicate: (
    <g>
      <rect x="3.5" y="3.5" width="10" height="10" rx="2.2" />
      <rect x="10.5" y="10.5" width="10" height="10" rx="2.2" />
      <path d="M15.5 13.5v4M13.5 15.5h4" />
    </g>
  ),
  edit: (
    <g>
      <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z" />
      <path d="M14.5 6l3.5 3.5" />
    </g>
  ),
  eye: (
    <g>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </g>
  ),
  eyeOff: (
    <g>
      <path d="M4 4l16 16" />
      <path d="M9.9 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.5M6.2 7.5A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9.7 9.7 0 0 0 4-.9" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </g>
  ),
  lock: (
    <g>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <circle cx="12" cy="15.3" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
  unlock: (
    <g>
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2" />
      <path d="M8 10.5V8a4 4 0 0 1 7.5-2" />
      <circle cx="12" cy="15.3" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
  layers: (
    <g>
      <path d="M12 3.5l9 5-9 5-9-5z" />
      <path d="M3.5 12l8.5 4.7 8.5-4.7" />
      <path d="M3.5 16.3L12 21l8.5-4.7" />
    </g>
  ),
  image: (
    <g>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.6" />
      <circle cx="8.6" cy="9.4" r="1.7" />
      <path d="M4 16.5l4.6-4 3.7 3.1 2.6-2.4 5.1 5" />
    </g>
  ),
  assets: (
    <g>
      <rect x="3.5" y="4" width="7.5" height="7.5" rx="2" />
      <rect x="13" y="4" width="7.5" height="7.5" rx="2" />
      <rect x="3.5" y="13.5" width="7.5" height="7.5" rx="2" />
      <path d="M16.75 13.5v7.5M13 17.25h7.5" />
    </g>
  ),
  sliders: (
    <g>
      <path d="M5 4v6M5 14v6M12 4v2M12 10v10M19 4v9M19 17v3" />
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="8" r="2" />
      <circle cx="19" cy="15" r="2" />
    </g>
  ),
  bone: (
    <g>
      <path d="M9.2 14.8l5.6-5.6" />
      <circle cx="7.2" cy="16.8" r="2.6" />
      <circle cx="11" cy="19.4" r="2.2" />
      <circle cx="16.8" cy="7.2" r="2.6" />
      <circle cx="13" cy="4.6" r="2.2" />
    </g>
  ),
  rig: (
    <g>
      <circle cx="12" cy="5" r="2.4" />
      <path d="M12 7.4v6.2M8 10.5l4-1.8 4 1.8M12 13.6l-3.5 6M12 13.6l3.5 6" />
      <circle cx="7.5" cy="20.5" r="1.8" />
      <circle cx="16.5" cy="20.5" r="1.8" />
    </g>
  ),
  move: (
    <g>
      <path d="M12 3v18M3 12h18" />
      <path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </g>
  ),
  rotate: (
    <g>
      <path d="M20 12a8 8 0 1 1-2.4-5.7" />
      <path d="M20 4.5V9h-4.5" />
    </g>
  ),
  scale: (
    <g>
      <path d="M14 4.5h5.5V10" />
      <path d="M19.5 4.5l-7 7" />
      <rect x="4" y="11" width="9" height="9" rx="2" />
    </g>
  ),
  camera: (
    <g>
      <path d="M3.5 8.5a2 2 0 0 1 2-2h6.5a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-6.5a2 2 0 0 1-2-2z" />
      <path d="M14 10.5l5.2-2.6a1 1 0 0 1 1.3.9v6.4a1 1 0 0 1-1.3.9L14 13.5z" />
    </g>
  ),
  mic: (
    <g>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </g>
  ),
  micOff: (
    <g>
      <path d="M4 4l16 16" />
      <path d="M9 9v2a3 3 0 0 0 4.8 2.5M15 11.5V6a3 3 0 0 0-5.5-1.6" />
      <path d="M5.5 11a6.5 6.5 0 0 0 10.8 4.9M18.5 11v.5M12 17.5V21M8.5 21h7" />
    </g>
  ),
  waveform: (
    <g>
      <path d="M3 12h1.5M7 8v8M10.5 4.5v15M14 7v10M17.5 9.5v5M21 11.5v1" />
    </g>
  ),
  volume: (
    <g>
      <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" />
      <path d="M15.5 9a4.3 4.3 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
    </g>
  ),
  volumeMute: (
    <g>
      <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </g>
  ),
  music: (
    <g>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </g>
  ),
  palette: (
    <g>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.3 0 2-.9 2-1.8 0-1.7-1.3-1.9-1.3-3.1 0-1.1.9-1.9 2.4-1.9h1.8a3.9 3.9 0 0 0 3.9-3.9c0-4-4-6.9-8.8-6.9z" />
      <circle cx="7.6" cy="11.2" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="10.3" cy="7.3" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="7.3" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="17.6" cy="10.4" r="1.1" fill="currentColor" stroke="none" />
    </g>
  ),
  headphones: (
    <g>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13" width="4" height="7" rx="2" />
      <rect x="17" y="13" width="4" height="7" rx="2" />
    </g>
  ),
  sparkles: (
    <g>
      <path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z" />
      <path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
    </g>
  ),
  magnet: (
    <g>
      <path d="M5 4.5v7.5a7 7 0 0 0 14 0V4.5h-4.5V12a2.5 2.5 0 0 1-5 0V4.5z" />
      <path d="M5 8.5h4.5M14.5 8.5H19" />
    </g>
  ),
  marker: (
    <g>
      <path d="M6 3.5h12v17l-6-4.3-6 4.3z" />
      <path d="M9.5 8.5h5" />
    </g>
  ),
  keyframe: (
    <g>
      <path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z" fill="currentColor" stroke="none" />
    </g>
  ),
  keyframeAdd: (
    <g>
      <path d="M11 4.2l7.8 7.8-7.8 7.8L3.2 12z" />
      <path d="M11 8.7v6.6M7.7 12h6.6" />
    </g>
  ),
  scissors: (
    <g>
      <circle cx="6" cy="6.5" r="2.5" />
      <circle cx="6" cy="17.5" r="2.5" />
      <path d="M8 8.2L20 18M8 15.8L20 6" />
    </g>
  ),
  timer: (
    <g>
      <circle cx="12" cy="13.5" r="8" />
      <path d="M12 9.5v4l2.7 1.7M9.5 3h5M12 3v2.5" />
    </g>
  ),
  grid: (
    <g>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17" />
    </g>
  ),
  magnetSnap: (
    <g>
      <path d="M5 4.5v7.5a7 7 0 0 0 14 0V4.5h-4.5V12a2.5 2.5 0 0 1-5 0V4.5z" />
    </g>
  ),
  zoomIn: (
    <g>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21M8 10.5h5M10.5 8v5" />
    </g>
  ),
  zoomOut: (
    <g>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21M8 10.5h5" />
    </g>
  ),
  fit: (
    <g>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1.5" />
    </g>
  ),
  split: (
    <g>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M12 4.5v15" />
      <path d="M6 10l2-2 2 2M18 14l-2 2-2-2" opacity=".8" />
    </g>
  ),
  art: (
    <g>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.8" />
      <path d="M3.8 17l5-4.2 3.4 2.8 3.2-3 4.8 4.4" />
      <path d="M18.8 4.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z" fill="currentColor" stroke="none" />
    </g>
  ),
  skeleton: (
    <g>
      <circle cx="12" cy="5" r="2.3" />
      <path d="M12 7.5l0 6.5M12 14l-3.5 6M12 14l3.5 6M8.5 10.5L12 9l3.5 1.5" />
      <circle cx="8.5" cy="10.5" r="1.5" />
      <circle cx="12" cy="14" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="10.5" r="1.5" />
    </g>
  ),
  hand: (
    <g>
      <path d="M8.5 12V5.5a1.5 1.5 0 0 1 3 0V11M11.5 11V4.5a1.5 1.5 0 0 1 3 0V11M14.5 11V5.5a1.5 1.5 0 0 1 3 0v7.5M17.5 12V9a1.5 1.5 0 0 1 3 0v5.5a6.5 6.5 0 0 1-6.5 6.5h-1.8a6 6 0 0 1-5-2.7L4 13.7a1.5 1.5 0 0 1 2.3-1.9L8.5 14" />
    </g>
  ),
  panelLeft: (
    <g>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16" />
    </g>
  ),
  panelRight: (
    <g>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M15 4v16" />
    </g>
  ),
  info: (
    <g>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.8V17" />
      <circle cx="12" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
  help: (
    <g>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.3 9.2a2.8 2.8 0 1 1 4.2 2.4c-.9.6-1.5 1.1-1.5 2.3" />
      <circle cx="12" cy="17" r="1.2" fill="currentColor" stroke="none" />
    </g>
  ),
  book: (
    <g>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v17H6.5A2.5 2.5 0 0 0 4 22z" />
      <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v17h4.5A2.5 2.5 0 0 1 20 22z" />
    </g>
  ),
  keyboard: (
    <g>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7 14h10" />
    </g>
  ),
  github: (
    <path
      d="M12 2.5a9.5 9.5 0 0 0-3 18.5c.5.1.7-.2.7-.5v-1.8c-2.7.6-3.3-1.2-3.3-1.2-.4-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.4-2.1-.2-4.4-1.1-4.4-4.8 0-1.1.4-1.9 1-2.6-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.6 1a9 9 0 0 1 4.8 0c1.8-1.3 2.6-1 2.6-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.5 1 2.6 0 3.7-2.3 4.6-4.4 4.8.3.3.7 1 .7 2v2.9c0 .3.2.6.7.5A9.5 9.5 0 0 0 12 2.5z"
      fill="currentColor"
      stroke="none"
    />
  ),
  heart: <path d="M12 20.5S3.5 15.5 3.5 9.3A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 8.5 2.8c0 6.2-8.5 11.2-8.5 11.2z" />,
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.8z" />,
  swap: (
    <g>
      <path d="M4 8h14M14.5 4.5L18 8l-3.5 3.5" />
      <path d="M20 16H6M9.5 12.5L6 16l3.5 3.5" />
    </g>
  ),
  film: (
    <g>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d="M7.5 4.5v15M16.5 4.5v15M3 9.5h4.5M3 14.5h4.5M16.5 9.5H21M16.5 14.5H21" />
    </g>
  ),
  cube: (
    <g>
      <path d="M12 3l8.5 4.6v8.8L12 21l-8.5-4.6V7.6z" />
      <path d="M3.5 7.6L12 12.2l8.5-4.6M12 12.2V21" />
    </g>
  ),
  brush: (
    <g>
      <path d="M14.5 4.5l5 5L10 19l-5.5 1 1-5.5z" />
      <path d="M12 7l5 5M4.5 20l3-3" />
    </g>
  ),
  touch: (
    <g>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="7" opacity=".55" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
    </g>
  ),
  user: (
    <g>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </g>
  ),
  users: (
    <g>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.5 19.5a6.5 6.5 0 0 1 13 0" />
      <path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14a5.5 5.5 0 0 1 4 5.5" />
    </g>
  ),
  phone: (
    <g>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.8" />
      <path d="M10.5 18.5h3" />
    </g>
  ),
  monitor: (
    <g>
      <rect x="2.5" y="4" width="19" height="12.5" rx="2.2" />
      <path d="M8.5 20.5h7M12 16.5v4" />
    </g>
  ),
  motion: (
    <g>
      <path d="M3 8h10M3 12h14M3 16h8" />
      <circle cx="18.5" cy="16" r="2.2" />
    </g>
  ),
  open: (
    <g>
      <path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v1.8" />
      <path d="M3.5 10h16.8a1.2 1.2 0 0 1 1.1 1.5l-1.4 6a2 2 0 0 1-2 1.5H5.3a2 2 0 0 1-2-1.7z" />
    </g>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}

export function Icon({ name, size = 18, strokeWidth = 1.8, className, style, title }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {ICONS[name]}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(ICONS) as IconName[];
