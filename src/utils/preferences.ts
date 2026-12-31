/** Workout preferences saved with the account, so they follow the person across devices. */
export interface WorkoutPrefs {
  /** Start the rest timer when a set is ticked. */
  autoRest: boolean;
  /** Rest for every exercise that has no rest of its own; null keeps what the plan says. */
  defaultRestSec: number | null;
}
export const DEFAULT_WORKOUT_PREFS: WorkoutPrefs = { autoRest: true, defaultRestSec: null };
export const DEFAULT_REST_CHOICES = [60, 90, 120, 180, 240] as const;
export const isRestChoice = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 10 && v <= 900;
export const normalizeWorkoutPrefs = (p: Partial<WorkoutPrefs> | null | undefined): WorkoutPrefs => ({ autoRest: p?.autoRest !== false, defaultRestSec: isRestChoice(p?.defaultRestSec) ? p!.defaultRestSec! : null });
/** The plan's rest, unless the person set one rest for everything. */
export const plannedRest = (p: Partial<WorkoutPrefs> | null | undefined, planRestSec?: number): number | undefined => normalizeWorkoutPrefs(p).defaultRestSec ?? planRestSec;
