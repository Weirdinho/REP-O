import type { Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { buildToday, saveLayout } from '../services/today.ts';
import { HttpError, route } from '../utils/http.ts';

/** GET /today: what to do today, with the reasons, plus weekly progress, recent workouts, nutrition and milestones. */
export const getToday = route(async (req: AuthedRequest, res: Response) => {
  res.json(await buildToday(req.authUser!));
});

/** PUT /today/layout { order: string[], hidden: string[] }: which Home widgets to show and in what order. */
export const updateLayout = route(async (req: AuthedRequest, res: Response) => {
  const { order, hidden } = req.body ?? {};
  if (!Array.isArray(order) || !Array.isArray(hidden) || order.length > 50 || hidden.length > 50) throw new HttpError(400, 'Send order and hidden as lists of widget names.');
  res.json({ layout: await saveLayout(req.authUser!.id, { order, hidden }) });
});
