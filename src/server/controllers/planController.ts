import type { CircuitConfig, User, WorkoutKind, WorkoutPlan } from '../../types/repwise.ts';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, WorkoutPlanModel, toPlain } from '../models/index.ts';
import { EXPERIENCE_LEVELS, FITNESS_GOALS, LOCATIONS, SPLITS } from '../models/shared.ts';
import { listUserPlans } from '../repository.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { sampleExpiry } from './helpers.ts';

// ---------- WORKOUT PLANS ----------
const FREE_PLAN_LIMIT = 3;

/** Validates client-submitted plan fields and takes exercise names from the catalogue. */
async function planFields(body: any, user: User): Promise<Partial<WorkoutPlan>> {
  const title = text(body?.title, 120);
  const items = Array.isArray(body?.exercises) ? body.exercises : [];
  if (!title || items.length === 0 || items.length > 30) {
    throw new HttpError(400, 'Plan title and at least one exercise are required.');
  }
  const kind: WorkoutKind = body?.kind === 'circuit' ? 'circuit' : 'strength';
  let circuit: CircuitConfig | undefined;
  if (kind === 'circuit') {
    if (items.length < 2 || items.length > 12) throw new HttpError(400, 'A circuit needs between 2 and 12 exercises.');
    const c = body?.circuit ?? {};
    circuit = {
      rounds: Math.round(numberInRange(c.rounds, 1, 20, 'Rounds')),
      restBetweenExercisesSec: Math.round(numberInRange(c.restBetweenExercisesSec ?? 15, 0, 300, 'Rest between exercises (seconds)')),
      restBetweenRoundsSec: Math.round(numberInRange(c.restBetweenRoundsSec ?? 60, 0, 600, 'Rest between rounds (seconds)')),
      intensity: (['easy', 'moderate', 'hard', 'max'] as const).includes(c.intensity) ? c.intensity : 'moderate',
    };
  }
  const catalog = await ExerciseModel.find({ _id: { $in: items.map((e: any) => text(e?.exerciseId, 120)) } })
    .select('name muscleGroup secondaryMuscles')
    .lean();
  const byId = new Map(catalog.map((e) => [String(e._id), e]));

  return {
    title,
    split: SPLITS.includes(body.split) ? body.split : 'Full Body',
    goal: FITNESS_GOALS.includes(body.goal) ? body.goal : user.profile.goal,
    experience: EXPERIENCE_LEVELS.includes(body.experience) ? body.experience : user.profile.experience,
    location: LOCATIONS.includes(body.location) ? body.location : user.profile.location,
    durationMin: Math.min(240, Math.max(5, Number(body.durationMin) || 45)),
    scheduledDays: Array.isArray(body.scheduledDays)
      ? body.scheduledDays.slice(0, 7).map((d: unknown) => text(d, 12))
      : ['Mon', 'Wed', 'Fri'],
    kind,
    ...(circuit ? { circuit } : {}),
    exercises: items.map((item: any) => {
      const found = byId.get(text(item?.exerciseId, 120));
      if (!found) throw new HttpError(400, 'One of the exercises is no longer in the library.');
      const timed = kind === 'circuit' && Number(item.durationSec) > 0 ? Math.round(numberInRange(item.durationSec, 1, 3600, 'Station time (seconds)')) : undefined;
      const distance = kind === 'circuit' && !timed && Number(item.distanceM) > 0 ? Math.round(numberInRange(item.distanceM, 1, 50_000, 'Station distance (m)')) : undefined;
      return {
        ...(timed ? { durationSec: timed } : {}),
        ...(distance ? { distanceM: distance } : {}),
        ...(Number.isInteger(item?.supersetGroup) && item.supersetGroup >= 1 && item.supersetGroup <= 20
          ? { supersetGroup: item.supersetGroup }
          : {}),
        exerciseId: String(found._id),
        exerciseName: found.name,
        targetMuscles: [found.muscleGroup, ...found.secondaryMuscles.slice(0, 1)],
        sets: circuit ? circuit.rounds : numberInRange(item.sets, 1, 20, 'Sets'),
        reps: timed ? `${timed}s` : distance ? `${distance}m` : text(item.reps, 30) || '10',
        restSec: numberInRange(item.restSec, 0, 900, 'Rest (seconds)'),
        suggestedWeightKg:
          Number(item.suggestedWeightKg) > 0 ? Math.min(1000, Number(item.suggestedWeightKg)) : undefined,
        notes: text(item.notes, 500) || undefined,
      };
    }),
    source: ['ai', 'custom', 'template'].includes(body.source) ? body.source : 'custom',
  };
}

export const getPlans = route(async (req: AuthedRequest, res) => {
  res.json({ plans: await listUserPlans(req.authUser!.id) });
});

export const createPlan = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const fields = await planFields(req.body, user);
  const count = await WorkoutPlanModel.countDocuments({ userId: user.id });
  if (user.planTier === 'free' && count >= FREE_PLAN_LIMIT) {
    throw new HttpError(
      403,
      'Free plan is limited to 3 saved workout plans. Upgrade to REPWISE Pro for unlimited plans.',
      {
        upgradeRequired: true,
      },
    );
  }
  const plan = await WorkoutPlanModel.create({ ...fields, userId: user.id, expiresAt: await sampleExpiry(user) });
  res.status(201).json({ plan: toPlain(plan) });
});

export const updatePlan = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const existing = await WorkoutPlanModel.findOne({ _id: String(req.params.id), userId: user.id });
  if (!existing) throw new HttpError(404, 'Workout plan not found.');
  existing.set(await planFields({ ...toPlain<object>(existing), ...req.body }, user));
  await existing.save();
  res.json({ plan: toPlain(existing) });
});

export const deletePlan = route(async (req: AuthedRequest, res) => {
  const result = await WorkoutPlanModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Workout plan not found.');
  res.json({ ok: true });
});
