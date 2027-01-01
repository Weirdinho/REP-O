/**
 * Sets of a planned exercise, each with its own repetitions and weight. Shared by the plan editor and the workout screen on the web and in
 * the app, and by the server.
 *
 * `setTargets` is optional on a plan: plans made by the generator, by the coach or before January 2027 only have `sets`, `reps` and
 * `suggestedWeightKg`, and keep working. When it is there, those three are always derived from it, so anything that reads only them
 * (older app versions, programmes, progression) still sees the truth.
 */
import type { PlannedExercise, SetTarget } from '../types/repwise.ts';
import { planW, startWeightKg, toW, wUnit } from './units.ts';

export const MAX_PLAN_SETS = 20;
export const MAX_EXERCISES = 30;
export const QUICK_SETS = [1, 2, 3, 4, 5] as const;
export const REP_PRESETS = [5, 8, 10, 12, 15];
export const SECOND_PRESETS = [20, 30, 45, 60, 90];
export const MAX_TARGET_REPS = 999;
export const MAX_TARGET_KG = 1000;

/** Jumps to choose from for the − and + of a weight, in the person's unit. */
export const weightSteps = (unit = wUnit()): number[] => (unit === 'lb' ? [1, 2.5, 5, 10, 25] : [1, 2, 2.5, 5, 10]);

/** The first number in "8-12", "10 per side" or "30 s". Undefined when there is none: no number is made up. */
export const firstNumber = (text: string | undefined | null): number | undefined => {
  const m = /\d+/.exec(String(text ?? ''));
  const n = m ? Number(m[0]) : 0;
  return n > 0 ? Math.min(MAX_TARGET_REPS, n) : undefined;
};

/** What follows the numbers: "per side" in "10 per side", "sec" in "45 sec", nothing in "8-12". */
export const repsUnit = (text: string | undefined | null): string => /^[\d\s,–-]*\d\s*(\D*)$/.exec(String(text ?? ''))?.[1].trim() ?? '';
/** Held for time instead of counted. */
export const isTimed = (text: string | undefined | null): boolean => /^s(ec(onds?)?)?\b/i.test(repsUnit(text));
/** True for "10" and "12, 10, 8", where every set has its number; false for a range or for words. */
const isExact = (text: string): boolean => /^\d+(\s*,\s*\d+)*$/.test(text.slice(0, text.length - repsUnit(text).length).trim());
/** The short form for an empty box: "8-12". */
export const guideText = (text: string | undefined | null): string => /^\d+(?:\s*[-–]\s*\d+)?/.exec(String(text ?? '').trim())?.[0].replace(/\s/g, '').replace('–', '-') ?? '';

/**
 * Exactly `n` rows. Rows that stay keep their own values. New ones come back from `spare` (sets that were taken away a moment ago) or
 * start as a copy of the last, which can then be changed on its own.
 */
export function resizeRows<T>(rows: T[], n: number, copy: (last: T | undefined, index: number) => T, spare: T[] = []): T[] {
  const count = Math.min(MAX_PLAN_SETS, Math.max(1, Math.round(n)));
  const out = rows.slice(0, count);
  while (out.length < count) out.push(spare[out.length] ?? copy(out[out.length - 1], out.length));
  return out;
}

/** The targets of a planned exercise, one per set. Reps are left out where the plan only gives a range. */
export function plannedSets(ex: Pick<PlannedExercise, 'sets' | 'reps' | 'suggestedWeightKg' | 'setTargets'>): SetTarget[] {
  const own = ex.setTargets ?? [];
  const base: SetTarget = ex.suggestedWeightKg === undefined ? {} : { weightKg: planW(ex.suggestedWeightKg) };
  const exact = isExact(ex.reps) && !ex.reps.includes(',') ? firstNumber(ex.reps) : undefined;
  const start = own.length ? own.map((t) => ({ ...t })) : [{ ...(exact ? { reps: exact } : {}), ...base }];
  return resizeRows(start, ex.sets, (last) => ({ ...last }));
}

const complete = (rows: SetTarget[]) => rows.length > 0 && rows.every((r) => r.reps !== undefined);

/** "10" when every set is the same, "12, 10, 8" when not; a long list becomes "5-12". Undefined while a set has no number. */
export function repsText(rows: SetTarget[], unit = ''): string | undefined {
  if (!complete(rows)) return undefined;
  const reps = rows.map((r) => r.reps!), end = unit ? ` ${unit}` : '', list = reps.join(', ');
  const text = new Set(reps).size === 1 ? String(reps[0]) : (list + end).length <= 30 ? list : `${Math.min(...reps)}-${Math.max(...reps)}`;
  return (text + end).slice(0, 30);
}

/**
 * The exercise with these sets. `guide` is the library's range ("8-12"), which describes the exercise while a set has no number of its
 * own. Emptied boxes are kept as empty, so a cleared number does not come back when the plan is opened again.
 */
export function withSets(ex: PlannedExercise, rows: SetTarget[], guide?: string): PlannedExercise {
  const { setTargets: before, suggestedWeightKg: _w, ...rest } = ex;
  const range = !ex.reps || isExact(ex.reps) || (before && complete(before)) ? guide ?? '' : ex.reps;
  const clean = rows.map((r) => ({ ...(r.reps !== undefined ? { reps: r.reps } : {}), ...(r.weightKg !== undefined ? { weightKg: r.weightKg } : {}) }));
  const weight = clean.find((r) => (r.weightKg ?? 0) > 0)?.weightKg;
  return { ...rest, sets: rows.length, reps: repsText(clean, repsUnit(ex.reps || guide)) ?? range, setTargets: clean, ...(weight ? { suggestedWeightKg: weight } : {}) };
}

/** What an empty box stands for: the plan's own range when it has one ("6-8"), else the library's. */
export const guideFor = (ex: Pick<PlannedExercise, 'reps'>, library?: string): string => (!ex.reps || isExact(ex.reps) ? library ?? '' : ex.reps);

/** What is wrong with the numbers, in words, or null. Empty is fine; 0 repetitions is not. */
export function setsProblem(name: string, rows: SetTarget[]): string | null {
  const i = rows.findIndex((r) => r.reps !== undefined && r.reps < 1);
  return i < 0 ? null : `${name}, set ${i + 1}: use at least 1 rep, or leave it empty.`;
}

/** "3 × 10" or "3 sets: 12, 10, 8". In a programme week with more sets than the plan, the extra ones repeat the last number. */
export function setsLine(ex: Pick<PlannedExercise, 'sets' | 'reps'>): string {
  const count = `${ex.sets} ${ex.sets === 1 ? 'set' : 'sets'}`;
  if (!ex.reps) return count;
  if (!ex.reps.includes(',')) return `${ex.sets} × ${ex.reps}`;
  const unit = repsUnit(ex.reps), list = ex.reps.match(/\d+/g) ?? [];
  return `${count}: ${resizeRows(list, ex.sets, (last) => last ?? '').join(', ')}${unit ? ` ${unit}` : ''}`;
}

/** "60 kg", or "60, 65, 70 kg" when the sets differ; null without a weight. */
export function weightsLine(ex: Pick<PlannedExercise, 'sets' | 'reps' | 'suggestedWeightKg' | 'setTargets'>): string | null {
  const w = plannedSets(ex).map((r) => r.weightKg);
  if (w.every((x) => x === undefined)) return null;
  const shown = new Set(w).size === 1 ? [w[0]] : w;
  return `${shown.map((x) => (x === undefined ? '–' : toW(x))).join(', ')} ${wUnit()}`;
}

/** True for exercises that are normally done without a weight, where 0 is the honest starting point. */
export const bodyOnly = (equipment: string | undefined): boolean => /^(body ?weight|none|mat)\b|band|pull.?up.?bar|dip bar/i.test(equipment ?? '') && !/plate|dumbbell|barbell|kettlebell/i.test(equipment ?? '');

/**
 * Where the weight box of a workout starts: what the plan says for that set, else what was lifted last time, else an empty bar for a
 * barbell or 0 for body weight. Anything else stays empty, because any number would be a guess.
 */
export const openingWeight = (target: number | undefined, last: number | undefined, equipment: string | undefined): number | undefined =>
  target ?? last ?? (bodyOnly(equipment) ? 0 : startWeightKg(equipment) || undefined);

/** The sets of a workout as it opens: the plan's own numbers, or the low end of its range when it only has a range. */
export function openingSets(ex: Pick<PlannedExercise, 'sets' | 'reps' | 'suggestedWeightKg' | 'setTargets'>, lastWeightKg: number | undefined, equipment: string | undefined): SetTarget[] {
  const low = ex.setTargets?.length ? undefined : firstNumber(ex.reps);
  return plannedSets(ex).map((t) => ({ reps: t.reps ?? low, weightKg: openingWeight(t.weightKg, lastWeightKg, equipment) }));
}

/** Minutes for a plan put together by hand: the sets, the rest between them and changing exercise. Rounded to 5. */
export function planMinutes(list: Array<Pick<PlannedExercise, 'sets' | 'reps' | 'restSec' | 'setTargets' | 'suggestedWeightKg'>>): number {
  const sec = list.reduce((t, ex) => t + 60 + plannedSets(ex).reduce((a, r) => a + 5 + (r.reps ?? firstNumber(ex.reps) ?? 10) * (isTimed(ex.reps) ? 1 : 3.5), 0) + ex.restSec * (ex.sets - 1), 0);
  return Math.min(240, Math.max(5, Math.round(sec / 300) * 5));
}

/** "Chest and Triceps": a name for a plan that was not given one, from the muscles it trains most. */
export function planName(list: Array<Pick<PlannedExercise, 'targetMuscles' | 'sets'>>): string {
  const sets = new Map<string, number>();
  for (const ex of list) if (ex.targetMuscles[0]) sets.set(ex.targetMuscles[0], (sets.get(ex.targetMuscles[0]) ?? 0) + ex.sets);
  const top = [...sets].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  return top.length === 0 ? 'My workout' : top.length > 3 ? 'Full body' : top.slice(0, 2).join(' and ');
}

// ---------- a plan that is being written ----------
export interface PlanDraft { v: 1; planId?: string; title: string; days: string[]; items: PlannedExercise[]; open?: number; savedAt: number }
/** One slot for a new workout and one for each saved plan that is being changed, so they never overwrite each other. */
export const planDraftKey = (userId: string, planId = 'new'): string => `repwise:plan-editor:v1:${userId}:${planId}`;
const KEEP_MS = 30 * 86_400_000;

/** An unfinished plan kept on this device, or null when it is missing, damaged, empty or older than a month. */
export function readPlanDraft(raw: string | null | undefined, now = Date.now()): PlanDraft | null {
  try {
    const d = JSON.parse(raw ?? 'null') as Partial<PlanDraft> | null;
    if (!d || d.v !== 1 || !Array.isArray(d.items) || typeof d.savedAt !== 'number' || now - d.savedAt > KEEP_MS) return null;
    const items = d.items.filter((x) => x && typeof x.exerciseId === 'string' && typeof x.exerciseName === 'string' && Number.isInteger(x.sets) && x.sets > 0 && typeof x.reps === 'string' && typeof x.restSec === 'number' && Array.isArray(x.targetMuscles));
    const title = typeof d.title === 'string' ? d.title : '';
    if (!items.length && !title.trim()) return null;
    return { v: 1, ...(typeof d.planId === 'string' ? { planId: d.planId } : {}), title, days: Array.isArray(d.days) ? d.days.filter((x) => typeof x === 'string') : [], items, ...(Number.isInteger(d.open) ? { open: d.open } : {}), savedAt: d.savedAt };
  } catch {
    return null;
  }
}
