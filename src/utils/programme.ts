/**
 * Multi-week programmes with simple periodisation. Pure and deterministic: the same plan, length and start date always give the
 * same weeks. It changes how many SETS are suggested per week and what effort to aim for. It never invents weights; load changes
 * still come from the progression engine and the person's own logs.
 *
 * The pattern is a heuristic (a 3-week build followed by an easier week), common in strength training, not a clinically
 * validated protocol.
 */
import { addDays } from './tz.ts';

export const PROGRAMME_MIN_WEEKS = 3;
export const PROGRAMME_MAX_WEEKS = 12;
/** Every 4th week is an easier "deload" week. */
export const DELOAD_EVERY = 4;
/** Never ask for more than this many extra sets on an exercise in a build week. */
export const MAX_EXTRA_SETS = 2;
export const DELOAD_SET_FACTOR = 0.6;

export interface BaseExercise { exerciseId: string; exerciseName: string; sets: number; reps: string }

export interface WeekRule {
  week: number;
  phase: 'build' | 'deload';
  /** 1 to 3 inside a build block; 0 for a deload. */
  position: number;
  /** Suggested reps left in the tank on working sets. */
  repsInReserve: number;
  label: string;
  guidance: string;
}

export interface ProgrammeWeek extends WeekRule {
  exercises: Array<BaseExercise & { baseSets: number }>;
  totalSets: number;
}

const BUILD_EXTRA: Record<number, number> = { 1: 0, 2: 1, 3: 2 };
const BUILD_RIR: Record<number, number> = { 1: 3, 2: 2, 3: 1 };

export function weekRule(week: number): WeekRule {
  if (week % DELOAD_EVERY === 0) {
    return { week, phase: 'deload', position: 0, repsInReserve: 4, label: 'Deload', guidance: 'An easier week to recover. Fewer sets, stop well short of failure, and use about 10% less weight than your last build week if it feels heavy.' };
  }
  const position = ((week - 1) % DELOAD_EVERY) + 1;
  const label = position === 1 ? 'Build, week 1 (settle in)' : position === 2 ? 'Build, week 2 (add a set)' : 'Build, week 3 (peak week)';
  const guidance = position === 1
    ? 'Start at your planned sets. Leave about 3 reps in reserve and use your recommended weights.'
    : position === 2
      ? 'One extra set on each exercise. Aim for about 2 reps in reserve.'
      : 'Two extra sets on each exercise. Aim for about 1 rep in reserve and keep form strict.';
  return { week, phase: 'build', position, repsInReserve: BUILD_RIR[position], label, guidance };
}

export function setsForWeek(baseSets: number, week: number): number {
  const rule = weekRule(week);
  if (rule.phase === 'deload') return Math.max(1, Math.round(baseSets * DELOAD_SET_FACTOR));
  return Math.min(baseSets + Math.min(BUILD_EXTRA[rule.position], MAX_EXTRA_SETS), 20);
}

export function validWeeks(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= PROGRAMME_MIN_WEEKS && n <= PROGRAMME_MAX_WEEKS;
}

export function buildProgramme(base: BaseExercise[], weeks: number): ProgrammeWeek[] {
  if (!validWeeks(weeks)) throw new RangeError(`weeks must be a whole number from ${PROGRAMME_MIN_WEEKS} to ${PROGRAMME_MAX_WEEKS}`);
  return Array.from({ length: weeks }, (_, i) => {
    const rule = weekRule(i + 1);
    const exercises = base.map((e) => ({ ...e, baseSets: e.sets, sets: setsForWeek(e.sets, i + 1) }));
    return { ...rule, exercises, totalSets: exercises.reduce((a, e) => a + e.sets, 0) };
  });
}

export interface ProgrammeStatus { state: 'upcoming' | 'active' | 'finished'; week: number | null; daysUntilStart: number; endDate: string }

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Where a programme is on a given local date. Dates are plain YYYY-MM-DD in the person's own time zone. */
export function programmeStatus(startDate: string, today: string, weeks: number): ProgrammeStatus {
  const endDate = addDays(startDate, weeks * 7 - 1);
  const d = dayDiff(startDate, today);
  if (d < 0) return { state: 'upcoming', week: null, daysUntilStart: -d, endDate };
  if (d >= weeks * 7) return { state: 'finished', week: null, daysUntilStart: 0, endDate };
  return { state: 'active', week: Math.floor(d / 7) + 1, daysUntilStart: 0, endDate };
}
