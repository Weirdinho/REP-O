import type { Response } from 'express';
import { listExercises } from '../repository.ts';
import { route } from '../utils/http.ts';

export const getExercises = route(async (_req, res: Response) => {
  res.json({ exercises: await listExercises() });
});
