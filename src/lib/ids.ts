/** Small ID helpers. Uses crypto.randomUUID when available. */
let counter = 0;

export function uid(prefix = ''): string {
  let base: string;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    base = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } else {
    counter += 1;
    base = `${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
  return prefix ? `${prefix}_${base}` : base;
}

export function nowIso(): string {
  return new Date().toISOString();
}
