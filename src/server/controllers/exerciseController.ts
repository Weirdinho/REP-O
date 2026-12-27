import type { Response } from 'express';
import { listExercises } from '../repository.ts';
import { route } from '../utils/http.ts';
import { exerciseMuscleNote, resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';

export const getExercises = route(async (_req, res: Response) => {
  const exercises = await listExercises();
  // Fine-muscle targeting (ids only, so the payload stays small). `basis: 'derived'` means a coarser, less specific mapping.
  res.json({
    exercises: exercises.map((e) => {
      const { primary, secondary, stabilisers, basis } = resolveExerciseMuscles(e);
      const note = exerciseMuscleNote(e.id);
      return { ...e, anatomy: { primary, secondary, stabilisers, basis, ...(note ? { note } : {}) } };
    }),
  });
});
