/** Random id. crypto.randomUUID only exists in secure contexts, so fall back on plain http (e.g. LAN testing). */
export function uid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Format a weight without float noise: 62.5 → "62.5", 60 → "60". */
export function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}
