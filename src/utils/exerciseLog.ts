/** What a person logged for one exercise, newest first. Plain facts for the exercise page; available on every plan. */
import type { WorkoutSession } from '../types/repwise.ts';
import { wUnit, toW } from './units.ts';

export interface ExerciseLogEntry { id: string; date: string; workout: string; sets: string[] }

const setText = (weightKg: number, reps: number) => (weightKg > 0 ? `${toW(weightKg)} ${wUnit()} × ${reps}` : `${reps} ${reps === 1 ? 'rep' : 'reps'}`);

export function exerciseLog(sessions: WorkoutSession[], exerciseId: string): ExerciseLogEntry[] {
  return [...sessions]
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .map((s) => ({
      id: s.id, date: s.completedAt, workout: s.title,
      sets: s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((x) => x.completed && x.reps > 0).map((x) => `${setText(x.weightKg, x.reps)}${x.type === 'warmup' ? ' (warm-up)' : ''}`),
    }))
    .filter((s) => s.sets.length > 0);
}
