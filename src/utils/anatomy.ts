/**
 * Names and descriptions of the 15 broad muscles used by filters and summaries. The figure and the muscle map use the finer
 * taxonomy in `data/anatomy/muscles.ts`.
 */
import type { Exercise, MuscleGroup, MuscleId } from '../types/repwise.ts';

export const MUSCLES: Record<MuscleId, { name: string; description: string }> = {
  chest: {
    name: 'Chest (pectorals)',
    description: 'Pushes the arms forward and together. The main driver of presses, push-ups and flyes.',
  },
  shoulders: {
    name: 'Shoulders (deltoids)',
    description: 'Raise the arm forward, to the side and overhead. Stabilise the shoulder in nearly every upper-body lift.',
  },
  traps: {
    name: 'Trapezius',
    description: 'Large muscle from the neck to the mid-back. Lifts and steadies the shoulder blades, and holds the shoulders up under heavy loads.',
  },
  lats: {
    name: 'Latissimus dorsi',
    description: 'The wide muscles of the back that pull the arms down and back. The key muscle in pull-ups and rows.',
  },
  upper_back: {
    name: 'Upper back (rhomboids & rear delts)',
    description: 'Pull the shoulder blades together and keep the shoulders healthy. Work hard in rows and when holding posture.',
  },
  lower_back: {
    name: 'Lower back (erector spinae)',
    description: 'Keep the spine neutral and extend the torso. Essential for hinging and heavy pulling.',
  },
  biceps: {
    name: 'Biceps',
    description: 'Bend the elbow and turn the palm up. Assist every pulling movement.',
  },
  triceps: {
    name: 'Triceps',
    description: 'Straighten the elbow. They finish every pressing movement and make up most of the upper-arm size.',
  },
  forearms: {
    name: 'Forearms',
    description: 'Control the wrist and grip. They decide how well you can hold the bar, dumbbell or kettlebell.',
  },
  abs: {
    name: 'Abdominals',
    description: 'Brace the trunk and resist unwanted movement. They keep the torso rigid so force travels safely.',
  },
  obliques: {
    name: 'Obliques',
    description: 'Rotate and side-bend the torso and resist twisting. Important for balance and single-side work.',
  },
  glutes: {
    name: 'Glutes',
    description: 'Extend the hip. The strongest muscles for squatting, hinging, lunging and sprinting.',
  },
  quads: {
    name: 'Quadriceps',
    description: 'Straighten the knee. They drive squats, lunges and leg presses.',
  },
  hamstrings: {
    name: 'Hamstrings',
    description: 'Bend the knee and help extend the hip. Heavily loaded in deadlifts and hip hinges.',
  },
  calves: {
    name: 'Calves',
    description: 'Point the foot and absorb impact. They help with balance in every standing exercise.',
  },
};

const GROUP_TO_MUSCLES: Record<MuscleGroup, MuscleId[]> = {
  Chest: ['chest'],
  Back: ['lats', 'upper_back'],
  Shoulders: ['shoulders'],
  Biceps: ['biceps'],
  Triceps: ['triceps'],
  Forearms: ['forearms'],
  'Abs & Core': ['abs', 'obliques'],
  Quadriceps: ['quads'],
  Hamstrings: ['hamstrings'],
  Glutes: ['glutes'],
  Calves: ['calves'],
  'Full Body': ['quads', 'glutes', 'shoulders', 'abs'],
};

/** Explicit per-exercise muscles when available, otherwise a mapping from the coarse muscle groups. */
export function resolveMuscles(exercise: Pick<Exercise, 'muscles' | 'muscleGroup' | 'secondaryMuscles'>): {
  primary: MuscleId[];
  secondary: MuscleId[];
} {
  if (exercise.muscles && (exercise.muscles.primary?.length || exercise.muscles.secondary?.length)) {
    return { primary: exercise.muscles.primary ?? [], secondary: exercise.muscles.secondary ?? [] };
  }
  const primary = GROUP_TO_MUSCLES[exercise.muscleGroup] ?? [];
  const secondary = (exercise.secondaryMuscles ?? [])
    .flatMap((g) => GROUP_TO_MUSCLES[g] ?? [])
    .filter((m) => !primary.includes(m));
  return { primary, secondary: [...new Set(secondary)] };
}
