/** Favourites and recently viewed exercises. Pure list helpers shared by the server and tests. */
export const MAX_FAVORITES = 200;
export const MAX_RECENT = 20;

export interface ExercisePrefs { favorites: string[]; recent: string[]; rest?: Record<string, number> }

/** Adds or removes a favourite. New favourites go to the front; the list is capped and duplicates are impossible. */
export function setFavorite(list: string[], id: string, on: boolean): { list: string[]; changed: boolean; full: boolean } {
  const has = list.includes(id);
  if (!on) return { list: list.filter((x) => x !== id), changed: has, full: false };
  if (has) return { list, changed: false, full: false };
  if (list.length >= MAX_FAVORITES) return { list, changed: false, full: true };
  return { list: [id, ...list], changed: true, full: false };
}

/** Moves an exercise to the front of the recent list (most recent first), without duplicates, capped. */
export function pushRecent(list: string[], id: string): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, MAX_RECENT);
}

/** Drops ids that no longer exist in the library (an exercise can be removed by an administrator). */
export function pruneToKnown(list: string[], known: ReadonlySet<string>): string[] {
  return list.filter((id) => known.has(id));
}

/** Preferred rest per exercise, in seconds. */
export const MAX_REST_PREFS = 300;
export const isRestPref = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 10 && v <= 900;
/** The person's own rest wins, then the plan's, then 90 seconds. */
export const restFor = (rest: Record<string, number> | undefined, exerciseId: string, planRestSec?: number): number =>
  isRestPref(rest?.[exerciseId]) ? rest![exerciseId] : planRestSec && planRestSec > 0 ? planRestSec : 90;
