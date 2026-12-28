/** Paire de notes, dans un ordre fixe. */
export const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const KEY = process.env.APP_DEV ? 'portable-notes-dev-ignored' : 'portable-notes-ignored';

/** Rapprochements ignorés, gardés sur cet appareil. */
export function readIgnored(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

export function writeIgnored(pairs: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pairs));
  } catch {} // elles reviendront : sans gravité
}
