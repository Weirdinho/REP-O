import type { AuthedRequest } from '../auth.ts';
import { generateFor, swapFor } from '../services/workoutGenerator.ts';
import { HttpError, route, text } from '../utils/http.ts';

// ---------- WORKOUT GENERATOR ----------
/** Builds one session, or a week of them for a split. Nothing is saved until the person saves it. */
export const generateWorkout = route(async (req: AuthedRequest, res) => {
  res.json(await generateFor(req.authUser!, req.body));
});

/** Suitable replacements for one exercise, under the same rules as the workout it belongs to. */
export const getSwapOptions = route(async (req: AuthedRequest, res) => {
  const replaceId = text(req.body?.replaceId, 120);
  if (!replaceId) throw new HttpError(400, 'Choose the exercise to replace.');
  res.json({ options: await swapFor(req.authUser!, req.body?.input, req.body?.exercises, replaceId) });
});
