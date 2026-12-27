import { Router } from 'express';
import { getMuscleDetail, getMuscleMap } from '../controllers/muscleMapController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

/** Mounted at /api/progress/muscle-map. Overview is free (week | month); custom ranges and per-muscle detail are Pro. */
export const muscleMapRouter = Router();

muscleMapRouter.get('/', requireUser, getMuscleMap);
muscleMapRouter.get('/:muscle', requireUser, requirePro('Muscle detail analytics'), getMuscleDetail);
