/**
 * Tiny in-memory store that lets the meal screens (list, detail, preferences) and the add-food flow tell each other
 * what changed while they sit in the navigation stack. Screens read it on focus.
 */
import type { Macros } from '@shared/types/nutrition';

export interface LogEvent {
  /** What was logged, e.g. a product or recipe name. */
  name: string;
  macros: Macros;
  /** Number of diary entries it created. */
  items: number;
}

let prefsVersion = 0;
const favourites: Record<string, boolean> = {};
const logs: LogEvent[] = [];

export const mealStore = {
  prefsVersion: () => prefsVersion,
  bumpPrefs: () => { prefsVersion += 1; },
  setFavourite: (id: string, on: boolean) => { favourites[id] = on; },
  favourites: (): Record<string, boolean> => ({ ...favourites }),
  pushLog: (e: LogEvent) => { logs.push(e); },
  /** Log events after the caller's cursor (the caller keeps `logs.length` as its next cursor). */
  logsSince: (cursor: number): LogEvent[] => logs.slice(cursor),
  logCount: () => logs.length,
};
