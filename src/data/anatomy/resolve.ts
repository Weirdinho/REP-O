import type { Exercise, MuscleGroup, MuscleId } from '../../types/repwise';
import { FINE_MUSCLES, finesForCoarse, type ExerciseMuscleMap, type FineMuscleId } from './muscles.ts';
import { CURATED, CURATED_NOTES } from './exerciseMuscles/index.ts';

/** Older exercise records only know broad `MuscleGroup`s; map them to coarse ids when `muscles` is absent. */
const GROUP_TO_COARSE: Partial<Record<MuscleGroup, MuscleId[]>> = {
  Chest: ['chest'],
  Back: ['lats', 'upper_back', 'lower_back'],
  Shoulders: ['shoulders'],
  Biceps: ['biceps'],
  Triceps: ['triceps'],
  Forearms: ['forearms'],
  'Abs & Core': ['abs', 'obliques'],
  Quadriceps: ['quads'],
  Hamstrings: ['hamstrings'],
  Glutes: ['glutes'],
  Calves: ['calves'],
};

type ExerciseLike = Pick<Exercise, 'id' | 'muscleGroup' | 'secondaryMuscles' | 'muscles'>;

function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

/**
 * Fine-muscle targeting for an exercise. Uses the curated entry when there is one; otherwise it is derived from the older
 * coarse data (every fine muscle in each coarse region) and flagged `basis: 'derived'` so the UI can say it is less specific.
 * Because of the fallback, a newly added exercise works in the body map and heatmap immediately.
 */
export function resolveExerciseMuscles(exercise: ExerciseLike): ExerciseMuscleMap {
  const curated = CURATED[exercise.id];
  if (curated) return { ...curated, basis: 'curated' };

  const coarsePrimary: MuscleId[] = exercise.muscles?.primary?.length
    ? exercise.muscles.primary
    : GROUP_TO_COARSE[exercise.muscleGroup] ?? [];
  const coarseSecondary: MuscleId[] = exercise.muscles
    ? exercise.muscles.secondary
    : unique((exercise.secondaryMuscles ?? []).flatMap((g) => GROUP_TO_COARSE[g] ?? []));

  const primary = unique(coarsePrimary.flatMap(finesForCoarse));
  const secondary = unique(coarseSecondary.flatMap(finesForCoarse)).filter((m) => !primary.includes(m));
  return { primary, secondary, stabilisers: [], basis: 'derived' };
}

/** Every role a fine muscle has in an exercise (primary wins over secondary over stabiliser). */
export function roleMapFor(map: ExerciseMuscleMap): Map<FineMuscleId, 'primary' | 'secondary' | 'stabiliser'> {
  const out = new Map<FineMuscleId, 'primary' | 'secondary' | 'stabiliser'>();
  for (const id of map.stabilisers) out.set(id, 'stabiliser');
  for (const id of map.secondary) out.set(id, 'secondary');
  for (const id of map.primary) out.set(id, 'primary');
  return out;
}

export const KNOWN_FINE_IDS = new Set<string>(FINE_MUSCLES.map((m) => m.id));

/** Why an exercise is mapped the way it is (curated exercises only). */
export function exerciseMuscleNote(exerciseId: string): string | undefined {
  return CURATED_NOTES[exerciseId];
}
