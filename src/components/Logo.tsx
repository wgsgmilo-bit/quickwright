import { useId } from 'react';

/** Quickwright brand mark: a "Q" built from a jointed orbit, with a spark dot for "alive". */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  const rawId = useId();
  const id = `qw${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}g`} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e2ff6b" />
          <stop offset="0.52" stopColor="#7dffc4" />
          <stop offset="1" stopColor="#57e6ff" />
        </linearGradient>
        <radialGradient id={`${id}glow`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(30 30) scale(30)">
          <stop stopColor="#c8ff4d" stopOpacity="0.28" />
          <stop offset="1" stopColor="#c8ff4d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="#0c1018" stroke="rgba(255,255,255,0.1)" />
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${id}glow)`} />
      <circle cx="29" cy="30" r="16.5" stroke={`url(#${id}g)`} strokeWidth="6.5" />
      <path d="M37.5 38.5L50.5 51" stroke={`url(#${id}g)`} strokeWidth="6.5" strokeLinecap="round" />
      <circle cx="29" cy="30" r="4.6" fill="#0c1018" stroke="#c8ff4d" strokeWidth="3" />
      <circle cx="49.5" cy="15.5" r="4.2" fill="#ff63c8" />
      <circle cx="49.5" cy="15.5" r="7" stroke="#ff63c8" strokeOpacity="0.28" strokeWidth="2" />
    </svg>
  );
}

export function Logo({ compact = false, size = 32 }: { compact?: boolean; size?: number }) {
  return (
    <span className={`logo ${compact ? 'logo--compact' : ''}`}>
      <LogoMark size={size} />
      {!compact && (
        <span className="logo__text">
          Quickwright<span className="logo__dot">.</span>
        </span>
      )}
    </span>
  );
}
