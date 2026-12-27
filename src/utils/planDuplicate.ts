import type { WorkoutPlan } from '../types/repwise.ts';

/** Body for POST /plans that copies a saved plan (used by "Duplicate" on circuits). Unscheduled, so it never doubles a reminder day. */
export function buildDuplicateBody(plan: WorkoutPlan, suffix = ' (copy)') {
  const title = plan.title.slice(0, Math.max(1, 120 - suffix.length)) + suffix;
  return {
    title,
    split: plan.split,
    goal: plan.goal,
    experience: plan.experience,
    location: plan.location,
    durationMin: plan.durationMin,
    scheduledDays: [] as string[],
    source: 'custom' as const,
    ...(plan.kind ? { kind: plan.kind } : {}),
    ...(plan.circuit ? { circuit: { ...plan.circuit } } : {}),
    exercises: plan.exercises.map((e) => ({ ...e })),
  };
}
