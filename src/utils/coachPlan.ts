/** Turns a workout the coach suggested into a plan the person can save. Only exercises that exist in the library are used. */
import type { Exercise } from '../types/repwise.ts';
import { WORKOUT_FENCE, validateWorkout, type WorkoutBlock } from './coachBlocks.ts';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/s$/, '');

export function workoutInReply(content: string): WorkoutBlock | null {
  const m = new RegExp('```' + WORKOUT_FENCE + '\\s*\\n([\\s\\S]*?)```').exec(content);
  if (!m) return null;
  try { return validateWorkout(JSON.parse(m[1])); } catch { return null; }
}

export interface CoachPlan {
  title: string;
  exercises: Array<{ exerciseId: string; sets: number; reps: string; restSec: number; suggestedWeightKg?: number; notes?: string }>;
  /** Suggested exercises that are not in the library, so they cannot be saved. */
  skipped: string[];
}

export function planFromReply(content: string, exercises: Exercise[]): CoachPlan | null {
  const w = workoutInReply(content);
  if (!w) return null;
  const byName = new Map(exercises.map((e) => [norm(e.name), e]));
  const out: CoachPlan = { title: w.title ?? 'Coach workout', exercises: [], skipped: [] };
  for (const e of w.exercises) {
    const ex = byName.get(norm(e.name));
    if (!ex) { out.skipped.push(e.name); continue; }
    if (out.exercises.some((x) => x.exerciseId === ex.id)) continue;
    out.exercises.push({
      exerciseId: ex.id, sets: e.sets ?? 3, reps: e.reps ?? ex.recommendedReps, restSec: e.restSec ?? 90,
      ...(e.weightKg ? { suggestedWeightKg: e.weightKg } : {}), ...(e.note ? { notes: e.note } : {}),
    });
  }
  return out.exercises.length ? out : null;
}
