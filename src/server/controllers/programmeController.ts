import { addDays } from '../../utils/tz.ts';
import { PROGRAMME_MAX_WEEKS, PROGRAMME_MIN_WEEKS, buildProgramme, programmeStatus, validWeeks } from '../../utils/programme.ts';
import type { AuthedRequest } from '../auth.ts';
import { ProgrammeModel, WorkoutPlanModel } from '../models/index.ts';
import { localToday } from '../services/adaptiveTraining.ts';
import { HttpError, route, text } from '../utils/http.ts';
import { sampleExpiry } from './helpers.ts';

const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

async function shape(row: any, today: string) {
  const weeks = buildProgramme(row.baseExercises.map((e: any) => ({ exerciseId: e.exerciseId, exerciseName: e.exerciseName, sets: e.sets, reps: e.reps })), row.weeks);
  const status = programmeStatus(row.startDate, today, row.weeks);
  return {
    programme: { id: String(row._id), title: row.title, planId: row.planId, weeks: row.weeks, startDate: row.startDate, status: row.status },
    status,
    currentWeek: status.week ? weeks[status.week - 1] : null,
    schedule: weeks.map((w) => ({ week: w.week, phase: w.phase, label: w.label, totalSets: w.totalSets, repsInReserve: w.repsInReserve })),
    method: 'Three build weeks (planned sets, then +1, then +2 sets per exercise) followed by an easier week at 60% of the sets. This is a general strength-training heuristic, not a personalised or clinically validated protocol. It changes sets only; weights still come from your own logs.',
  };
}

/** GET /training/programme: the active programme, where it is today and the week-by-week schedule. */
export const getProgramme = route(async (req: AuthedRequest, res) => {
  const row = await ProgrammeModel.findOne({ userId: req.authUser!.id, status: 'active' }).lean();
  if (!row) {
    res.json({ programme: null, limits: { minWeeks: PROGRAMME_MIN_WEEKS, maxWeeks: PROGRAMME_MAX_WEEKS } });
    return;
  }
  res.json(await shape(row, await localToday(req.authUser!.id)));
});

/** POST /training/programme { planId, weeks, startDate? } (Pro). Replaces any active programme. */
export const createProgramme = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const weeks = Number(req.body?.weeks);
  if (!validWeeks(weeks)) throw new HttpError(400, `weeks must be a whole number from ${PROGRAMME_MIN_WEEKS} to ${PROGRAMME_MAX_WEEKS}.`);
  const plan: any = await WorkoutPlanModel.findOne({ _id: text(req.body?.planId, 100), userId: user.id }).lean();
  if (!plan) throw new HttpError(404, 'Plan not found.');
  if (plan.kind === 'circuit') throw new HttpError(400, 'Programmes are for strength plans, not circuits.');
  const today = await localToday(user.id);
  const startDate = req.body?.startDate === undefined ? today : text(req.body.startDate, 10);
  if (!isDate(startDate) || startDate < addDays(today, -7) || startDate > addDays(today, 60)) {
    throw new HttpError(400, 'startDate must be a date (YYYY-MM-DD) from a week ago to 60 days ahead.');
  }
  await ProgrammeModel.updateMany({ userId: user.id, status: 'active' }, { $set: { status: 'ended' } });
  const row = await ProgrammeModel.create({
    userId: user.id,
    planId: String(plan._id),
    title: plan.title,
    weeks,
    startDate,
    baseExercises: plan.exercises.map((e: any) => ({ exerciseId: e.exerciseId, exerciseName: e.exerciseName, sets: e.sets, reps: e.reps })),
    expiresAt: await sampleExpiry(user),
  });
  res.status(201).json(await shape(row.toObject(), today));
});

/** DELETE /training/programme: ends the active programme. Nothing else is touched. */
export const endProgramme = route(async (req: AuthedRequest, res) => {
  await ProgrammeModel.updateMany({ userId: req.authUser!.id, status: 'active' }, { $set: { status: 'ended' } });
  res.status(204).end();
});
