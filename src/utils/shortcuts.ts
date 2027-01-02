/** Keyboard shortcuts of the website: one list for the handler, the hints next to buttons and the help sheet. Pure. */
export interface Shortcut { id: string; /** Pressed one after the other, or one with Mod (Ctrl, or Command on a Mac). */ keys: readonly string[]; label: string; group: 'Anywhere' | 'Go to' | 'While training' }

export const SHORTCUTS: readonly Shortcut[] = [
  { id: 'menu', keys: ['Mod', 'K'], label: 'Search REPWISE', group: 'Anywhere' },
  { id: 'search', keys: ['/'], label: 'Search on this page', group: 'Anywhere' },
  { id: 'food', keys: ['F'], label: 'Log food', group: 'Anywhere' },
  { id: 'undo', keys: ['Mod', 'Z'], label: 'Undo the last deletion', group: 'Anywhere' },
  { id: 'help', keys: ['?'], label: 'Show this list', group: 'Anywhere' },
  { id: 'go:home', keys: ['G', 'H'], label: 'Home', group: 'Go to' },
  { id: 'go:workouts', keys: ['G', 'W'], label: 'Workouts', group: 'Go to' },
  { id: 'go:progress', keys: ['G', 'P'], label: 'Progress', group: 'Go to' },
  { id: 'go:nutrition', keys: ['G', 'N'], label: 'Nutrition', group: 'Go to' },
  { id: 'go:exercises', keys: ['G', 'E'], label: 'Exercises', group: 'Go to' },
  { id: 'go:coach', keys: ['G', 'A'], label: 'AI Coach', group: 'Go to' },
  { id: 'go:community', keys: ['G', 'C'], label: 'Community', group: 'Go to' },
  { id: 'go:profile', keys: ['G', 'S'], label: 'Profile & settings', group: 'Go to' },
  { id: 'set-done', keys: ['D'], label: 'Mark the next set as done', group: 'While training' },
  { id: 'skip-rest', keys: ['S'], label: 'Skip the rest', group: 'While training' },
];
const BY_ID = new Map(SHORTCUTS.map((s) => [s.id, s]));
/** What to show on the keys. */
export const keysOf = (id: string, mac: boolean): string[] => (BY_ID.get(id)?.keys ?? []).map((k) => (k === 'Mod' ? (mac ? '⌘' : 'Ctrl') : k));

export interface KeyPress { key: string; mod: boolean; alt: boolean; shift: boolean }
/** Time to press the second key. */
export const SEQUENCE_MS = 1200;

/** Remembers the first key of a pair. `single`: whether shortcuts without Ctrl or Command are on (they can be turned off, as some people press keys by accident). */
export class KeyReader {
  private first: { key: string; at: number } | null = null;
  read(p: KeyPress, now: number, single: boolean): string | null {
    const key = p.key.length === 1 ? p.key.toUpperCase() : p.key;
    if (p.alt) return null;
    if (p.mod) { this.first = null; return p.shift ? null : SHORTCUTS.find((s) => s.keys[0] === 'Mod' && s.keys[1] === key)?.id ?? null; }
    if (!single) return null;
    const started = this.first && now - this.first.at < SEQUENCE_MS ? this.first.key : null;
    this.first = null;
    if (started) { const hit = SHORTCUTS.find((s) => s.keys.length === 2 && s.keys[0] === started && s.keys[1] === key); if (hit) return hit.id; }
    if (SHORTCUTS.some((s) => s.keys.length === 2 && s.keys[0] === key)) { this.first = { key, at: now }; return null; }
    return SHORTCUTS.find((s) => s.keys.length === 1 && s.keys[0] === key)?.id ?? null;
  }
}
