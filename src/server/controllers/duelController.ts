import type { AuthedRequest } from '../auth.ts';
import { createDuel, getDuel, listDuels, respond } from '../services/duels.ts';
import { route } from '../utils/http.ts';

export const listMyDuels = route(async (req: AuthedRequest, res) => {
  res.json(await listDuels(req.authUser!.id));
});
export const getMyDuel = route(async (req: AuthedRequest, res) => {
  res.json({ duel: await getDuel(String(req.params.id), req.authUser!.id) });
});
export const createMyDuel = route(async (req: AuthedRequest, res) => {
  res.status(201).json({ duel: await createDuel(req.authUser!.id, { handle: req.body?.handle, format: req.body?.format, days: req.body?.days }) });
});
export const answerDuel = (action: 'accept' | 'decline' | 'cancel') =>
  route(async (req: AuthedRequest, res) => {
    res.json({ duel: await respond(String(req.params.id), req.authUser!.id, action) });
  });
