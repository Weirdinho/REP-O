/** One sheet for everything earned since the last visit, shared by web and native: the biggest thing first, the rest as a list. */
import type { Celebration } from '../types/engagement.ts';

const RARITY = { common: 0, uncommon: 1, rare: 3, epic: 4, legendary: 5 } as const;
const weight = (c: Celebration): number => (c.type === 'badge' ? RARITY[c.rarity ?? 'common'] : 2);
export const LISTED = 5;
/** The server marks at most this many as seen per request. */
const PER_REQUEST = 20;

export interface CelebrationGroup { main: Celebration; others: Celebration[]; hidden: number; totalXp: number; count: number }
export function groupCelebrations(queue: Celebration[]): CelebrationGroup | null {
  if (!queue.length) return null;
  const sorted = queue.map((c, i) => ({ c, i })).sort((a, b) => weight(b.c) - weight(a.c) || a.i - b.i).map((x) => x.c);
  const rest = sorted.slice(1);
  return { main: sorted[0], others: rest.slice(0, LISTED), hidden: Math.max(0, rest.length - LISTED), totalXp: queue.reduce((n, c) => n + c.xp, 0), count: queue.length };
}
export const celebrationLabel = (c: Celebration): string => (c.type === 'badge' ? 'Badge' : c.type === 'level' ? 'Level up' : 'Challenge');
export const seenBatches = (ids: string[]): string[][] => Array.from({ length: Math.ceil(ids.length / PER_REQUEST) }, (_, i) => ids.slice(i * PER_REQUEST, (i + 1) * PER_REQUEST));
