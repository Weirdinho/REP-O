import type { CircuitConfig, SetTarget, User, WorkoutKind, WorkoutPlan } from '../../types/repwise.ts';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, WorkoutPlanModel, toPlain } from '../models/index.ts';
import { EXPERIENCE_LEVELS, FITNESS_GOALS, LOCATIONS, SPLITS } from '../models/shared.ts';
import { listExercises, listUserPlans } from '../repository.ts';
import { planLimits, proRequired } from '../services/entitlements.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { estimateSession, ROLE_ORDER } from '../../utils/workoutGen/index.ts';
import { repsText, repsUnit } from '../../utils/setPlan.ts';
import { checkGeneratedPlan } from '../services/workoutGenerator.ts';
import { sampleExpiry } from './helpers.ts';

// ---------- WORKOUT PLANS ----------
const FREE_PLAN_LIMIT = planLimits.savedPlans;

const lines = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.map((x) => text(x, 500)).filter(Boolean).slice(0, max) : []);
/** Re-checks a generated plan against its settings and keeps only the explanation text; the length is calculated here, not trusted. */
async function cleanGeneration(body: any, user: User, ids: string[], isNew: boolean): Promise<WorkoutPlan['generation']> {
  const g = body.generation, p = await checkGeneratedPlan(user, g.input, ids, isNew);
  const byId = new Map((await listExercises()).map((e) => [e.id, e]));
  const estimate = estimateSession({ split: body.split, kind: body.kind, circuit: body.circuit, exercises: body.exercises.map((e: any) => ({ ...e, sets: Number(e.sets) || 1, reps: String(e.reps ?? '10'), restSec: Number(e.restSec) || 0 })) }, byId, { durationMin: p.durationMin, level: p.level, gym: p.environment === 'gym' });
  return {
    version: 1, input: { environment: p.environment, equipment: p.equipment, surfaces: p.surfaces, level: p.level, goal: p.goal, focus: p.focus, targetMuscles: p.targetMuscles, durationMin: p.durationMin, daysPerWeek: p.daysPerWeek, lowImpact: p.lowImpact },
    summary: text(g.summary, 500), highlights: lines(g.highlights, 12), limitations: lines(g.limitations, 8), warmup: lines(g.warmup, 8), cooldown: lines(g.cooldown, 8), progression: text(g.progression, 500), estimate, checks: [],
  };
}

/** Repetitions and weight of each set. Left-out values stay left out; anything else must be a real number, so nothing is silently changed. */
function setTargets(item: any, name: string): SetTarget[] | undefined {
  if (!Array.isArray(item?.setTargets) || item.setTargets.length === 0) return undefined;
  if (item.setTargets.length > 20) throw new HttpError(400, 'An exercise can have up to 20 sets.');
  const given = (v: unknown) => v !== undefined && v !== null && v !== '';
  const rows: SetTarget[] = item.setTargets.map((t: any, i: number) => ({
    ...(given(t?.reps) ? { reps: Math.round(numberInRange(t.reps, 1, 999, `${name}, set ${i + 1}: reps`)) } : {}),
    ...(given(t?.weightKg) ? { weightKg: Math.round(numberInRange(t.weightKg, 0, 1000, `${name}, set ${i + 1}: weight (kg)`) * 100) / 100 } : {}),
  }));
  // An older version of the app changes only `sets` and `reps` and sends the rest back as it came. Its change wins over the old targets.
  const text = repsText(rows, repsUnit(item.reps));
  const edited = (given(item.sets) && Number(item.sets) !== rows.length) || (text !== undefined && given(item.reps) && String(item.reps).trim() !== text);
  return edited ? undefined : rows;
}

/** Validates client-submitted plan fields and takes exercise names from the catalogue. */
async function planFields(body: any, user: User, isNew = true): Promise<Partial<WorkoutPlan>> {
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
    .select('name muscleGroup secondaryMuscles recommendedReps')
    .lean();
  const byId = new Map(catalog.map((e) => [String(e._id), e]));

  const generation = body?.generation?.input ? await cleanGeneration(body, user, items.map((e: any) => text(e?.exerciseId, 120)), isNew) : undefined;

  return {
    title,
    ...(generation ? { generation } : {}),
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
      const own = kind === 'strength' ? setTargets(item, String(found.name)) : undefined;
      const weight = own ? own.find((t) => (t.weightKg ?? 0) > 0)?.weightKg : item.suggestedWeightKg;
      return {
        ...(own ? { setTargets: own } : {}),
        ...(timed ? { durationSec: timed } : {}),
        ...(distance ? { distanceM: distance } : {}),
        ...(Number.isInteger(item?.supersetGroup) && item.supersetGroup >= 1 && item.supersetGroup <= 20
          ? { supersetGroup: item.supersetGroup }
          : {}),
        exerciseId: String(found._id),
        exerciseName: found.name,
        targetMuscles: [found.muscleGroup, ...found.secondaryMuscles.slice(0, 1)],
        sets: circuit ? circuit.rounds : own ? own.length : Math.round(numberInRange(item.sets, 1, 20, 'Sets')),
        reps: timed ? `${timed}s` : distance ? `${distance}m` : (own && repsText(own, repsUnit(item.reps || found.recommendedReps))) || text(item.reps, 30) || String(found.recommendedReps ?? '').slice(0, 30) || '8-12',
        restSec: numberInRange(item.restSec, 0, 900, 'Rest (seconds)'),
        suggestedWeightKg: Number(weight) > 0 ? Math.min(1000, Number(weight)) : undefined,
        notes: text(item.notes, 500) || undefined,
        ...(generation ? {
          why: text(item.why, 500) || undefined, role: ROLE_ORDER.includes(item.role) ? item.role : undefined, surface: text(item.surface, 120) || undefined,
          tempo: /^\d-\d-\d$/.test(String(item.tempo)) ? String(item.tempo) : undefined, rir: Number.isInteger(item.rir) && item.rir >= 0 && item.rir <= 5 ? item.rir : undefined,
        } : {}),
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
    throw proRequired('saved_plans', `The free plan keeps up to ${FREE_PLAN_LIMIT} saved workouts. Delete one, or save as many as you like with REPWISE Pro.`);
  }
  const plan = await WorkoutPlanModel.create({ ...fields, userId: user.id, expiresAt: await sampleExpiry(user) });
  res.status(201).json({ plan: toPlain(plan) });
});

/** Saves the sessions of a split together, or none of them. */
export const createPlans = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!, list = Array.isArray(req.body?.plans) ? req.body.plans : [];
  if (list.length < 1 || list.length > 3) throw new HttpError(400, 'Send between 1 and 3 workouts to save.');
  const fields = await Promise.all(list.map((b: unknown) => planFields(b, user)));
  const count = await WorkoutPlanModel.countDocuments({ userId: user.id });
  if (user.planTier === 'free' && count + fields.length > FREE_PLAN_LIMIT) {
    throw proRequired('saved_plans', `The free plan keeps up to ${FREE_PLAN_LIMIT} saved workouts and you have ${count}. Save one workout, delete an old one, or save them all with REPWISE Pro.`);
  }
  const expiresAt = await sampleExpiry(user), now = Date.now();
  // Listed newest first, so the first session of the split gets the latest time and stays on top.
  const saved = await WorkoutPlanModel.insertMany(fields.map((f, i) => ({ ...f, userId: user.id, expiresAt, createdAt: new Date(now - i) })));
  res.status(201).json({ plans: saved.map((d) => toPlain(d)) });
});

export const updatePlan = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const existing = await WorkoutPlanModel.findOne({ _id: String(req.params.id), userId: user.id });
  if (!existing) throw new HttpError(404, 'Workout plan not found.');
  const body = { ...toPlain<any>(existing), ...req.body };
  const fields = await planFields(body, user, false).catch((err) => {
    // The person may add anything to their own plan; it just stops being described as generated for that setup.
    if (!(err instanceof HttpError) || err.status !== 422) throw err;
    return planFields({ ...body, generation: undefined }, user, false);
  });
  existing.set({ ...fields, generation: fields.generation });
  await existing.save();
  res.json({ plan: toPlain(existing) });
});

export const deletePlan = route(async (req: AuthedRequest, res) => {
  const result = await WorkoutPlanModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Workout plan not found.');
  res.json({ ok: true });
});
