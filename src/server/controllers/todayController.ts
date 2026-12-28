import type { Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { buildToday } from '../services/today.ts';
import { route } from '../utils/http.ts';

/** GET /today: what to do today, with the reasons, plus weekly progress, recent workouts, nutrition and milestones. */
export const getToday = route(async (req: AuthedRequest, res: Response) => {
  res.json(await buildToday(req.authUser!));
});
