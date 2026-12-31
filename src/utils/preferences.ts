/** Workout preferences saved with the account, so they follow the person across devices. */
export interface WorkoutPrefs {
  /** Start the rest timer when a set is ticked. */
  autoRest: boolean;
  /** Rest for every exercise that has no rest of its own; null keeps what the plan says. */
  defaultRestSec: number | null;
  /** Exercises the person never wants suggested. */
  avoidExerciseIds?: string[];
  /** Days they usually train ("Mon"...). */
  trainingDays?: string[];
}
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const isAvoidList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 100 && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 80);
export const isDayList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 7 && v.every((x) => DAYS.includes(x as string));
export const DEFAULT_WORKOUT_PREFS: WorkoutPrefs = { autoRest: true, defaultRestSec: null };
export const DEFAULT_REST_CHOICES = [60, 90, 120, 180, 240] as const;
export const isRestChoice = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 10 && v <= 900;
export const normalizeWorkoutPrefs = (p: Partial<WorkoutPrefs> | null | undefined): WorkoutPrefs => ({ autoRest: p?.autoRest !== false, defaultRestSec: isRestChoice(p?.defaultRestSec) ? p!.defaultRestSec! : null, ...(isAvoidList(p?.avoidExerciseIds) && p!.avoidExerciseIds!.length ? { avoidExerciseIds: [...new Set(p!.avoidExerciseIds)] } : {}), ...(isDayList(p?.trainingDays) && p!.trainingDays!.length ? { trainingDays: DAYS.filter((d) => p!.trainingDays!.includes(d)) } : {}) });
/** The plan's rest, unless the person set one rest for everything. */
export const plannedRest = (p: Partial<WorkoutPrefs> | null | undefined, planRestSec?: number): number | undefined => normalizeWorkoutPrefs(p).defaultRestSec ?? planRestSec;
