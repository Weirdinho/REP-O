import type { AuthedRequest } from '../auth.ts';
import { catalogue, finishSession, listSessions, logManual, setStepConsent, setStepGoal, startSession, stepStatus, stepSummary, syncSteps } from '../services/mobility.ts';
import { MOBILITY_MOVES } from '../../data/mobility.ts';
import { route } from '../utils/http.ts';

export const mobilityCatalogue = route(async (_req, res) => {
  res.json({ routines: catalogue(), moves: MOBILITY_MOVES });
});
export const mobilityList = route(async (req: AuthedRequest, res) => {
  res.json(await listSessions(req.authUser!.id));
});
export const mobilityStart = route(async (req: AuthedRequest, res) => {
  res.status(201).json(await startSession(req.authUser!.id, String(req.body?.routineId ?? '')));
});
export const mobilityFinish = route(async (req: AuthedRequest, res) => {
  res.json(await finishSession(req.authUser!.id, String(req.params.id), req.body?.movesDone));
});
export const mobilityManual = route(async (req: AuthedRequest, res) => {
  res.status(201).json(await logManual(req.authUser!.id, req.body ?? {}));
});
export const stepsStatus = route(async (req: AuthedRequest, res) => {
  res.json(await stepStatus(req.authUser!.id));
});
export const stepsConsent = route(async (req: AuthedRequest, res) => {
  res.json(await setStepConsent(req.authUser!.id, req.body?.allow === true));
});
export const stepsSync = route(async (req: AuthedRequest, res) => {
  res.json(await syncSteps(req.authUser!.id, req.body ?? {}));
});
export const stepsSummary = route(async (req: AuthedRequest, res) => {
  res.json(await stepSummary(req.authUser!.id));
});
export const stepsGoal = route(async (req: AuthedRequest, res) => {
  res.json(await setStepGoal(req.authUser!.id, req.body?.goal));
});
