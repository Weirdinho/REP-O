import type { Exercise, FitnessExperience, MuscleGroup, MuscleId, StickPose, WorkoutLocation } from '../../types/repwise.ts';

/** One library entry as authored: content + 3D-rig generated views. */
export interface LibraryExercise {
  /** kebab-case, unique across the whole library */
  id: string;
  name: string;
  /** Primary muscle group (library filter chips). */
  group: MuscleGroup;
  secondaryGroups: MuscleGroup[];
  /** Canonical equipment text. FIRST word(s) before '&' is the filter value, e.g. 'Barbell & Flat Bench', 'Cable & Rope', 'Machine', 'Bodyweight'. */
  equipment: string;
  difficulty: FitnessExperience;
  type: 'Compound' | 'Isolation';
  location: WorkoutLocation;
  /** Movement category, e.g. 'Press', 'Fly', 'Row', 'Pulldown', 'Curl', 'Extension', 'Squat', 'Lunge', 'Hinge', 'Raise', 'Crunch', 'Plank'. */
  category: string;
  aliases?: string[];
  /** Fine-grained anatomy ids for the highlighting */
  muscles: { primary: MuscleId[]; secondary: MuscleId[] };
  start: string;
  steps: string[];
  technique: string[];
  breathing: string;
  mistakes: string[];
  safety: string[];
  sets: number;
  reps: string;
  rest: number;
  /** ids of closely related exercises / variations (any region; validated at build time) */
  related: string[];
  views: { front: StickPose[]; side: StickPose[] };
}

const ZONE: Record<MuscleId, Exercise['highlightZones'][number]> = {
  chest: 'chest', shoulders: 'shoulders', traps: 'back', lats: 'back', upper_back: 'back', lower_back: 'back',
  biceps: 'arms', triceps: 'arms', forearms: 'arms', abs: 'core', obliques: 'core', glutes: 'glutes',
  quads: 'quads', hamstrings: 'hamstrings', calves: 'calves',
};

export function toExercise(l: LibraryExercise): Exercise {
  const zones = Array.from(new Set([...l.muscles.primary, ...l.muscles.secondary].map((m) => ZONE[m])));
  return {
    id: l.id,
    name: l.name,
    muscleGroup: l.group,
    secondaryMuscles: l.secondaryGroups,
    equipment: l.equipment,
    difficulty: l.difficulty,
    exerciseType: l.type,
    location: l.location,
    category: l.category,
    ...(l.aliases?.length ? { aliases: l.aliases } : {}),
    startingPosition: l.start,
    movementSequence: l.steps,
    correctTechnique: l.technique,
    breathingInstructions: l.breathing,
    commonMistakes: l.mistakes,
    safetyTips: l.safety,
    recommendedSets: l.sets,
    recommendedReps: l.reps,
    recommendedRestSec: l.rest,
    relatedIds: l.related,
    poses: l.views.front,
    sidePoses: l.views.side,
    muscles: l.muscles,
    highlightZones: zones,
  };
}
