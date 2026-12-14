/** Profile, exercise catalogue, workout plans, sessions and body measurements. */
import { Router, type Response } from 'express';
import { requireUser, type AuthedRequest } from '../auth.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../http.ts';
import {
  BodyMeasurementModel,
  EXPERIENCE_LEVELS,
  ExerciseModel,
  FITNESS_GOALS,
  LOCATIONS,
  MUSCLE_GROUPS,
  SPLITS,
  UserModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
  toPlain,
} from '../models/index.ts';
import {
  listExercises,
  listUserMeasurements,
  listUserPlans,
  listUserSessions,
  personalRecordsFrom,
  serializeUser,
} from '../repository.ts';
import { buildStructuredPlan, calculateSessionMetrics, detectNewPersonalRecords } from '../../utils/fitnessMath.ts';
import type { BodyMeasurement, LoggedExercise, User, WorkoutPlan } from '../../types/repwise.ts';

export const trainingRouter = Router();

const today = () => new Date().toISOString().slice(0, 10);
const sampleExpiry = async (user: User) =>
  user.isSample ? (await UserModel.findById(user.id).lean())?.expiresAt : undefined;

trainingRouter.get(
  '/exercises',
  route(async (_req, res: Response) => {
    res.json({ exercises: await listExercises() });
  })
);

// ---------- PROFILE & ONBOARDING ----------
trainingRouter.put(
  '/profile',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const profile = { ...user.profile };
    const has = (key: string) => body[key] !== undefined;

    if (has('name')) {
      const name = text(body.name, 80);
      if (name.length < 2) throw new HttpError(400, 'Please enter your name (at least 2 characters).');
      profile.name = name;
    }
    if (has('age')) profile.age = numberInRange(body.age, 13, 100, 'Age');
    if (has('heightCm')) profile.heightCm = numberInRange(body.heightCm, 90, 250, 'Height (cm)');
    if (has('weightKg')) profile.weightKg = numberInRange(body.weightKg, 25, 350, 'Weight (kg)');
    if (has('daysPerWeek')) profile.daysPerWeek = numberInRange(body.daysPerWeek, 1, 7, 'Training days');
    if (has('sessionDurationMin')) {
      profile.sessionDurationMin = numberInRange(body.sessionDurationMin, 15, 150, 'Session duration');
    }
    if (has('experience')) profile.experience = oneOf(body.experience, EXPERIENCE_LEVELS, 'experience level');
    if (has('goal')) profile.goal = oneOf(body.goal, FITNESS_GOALS, 'goal');
    if (has('location')) profile.location = oneOf(body.location, LOCATIONS, 'location');
    if (Array.isArray(body.availableEquipment)) {
      profile.availableEquipment = body.availableEquipment.map((e: unknown) => text(e, 50)).filter(Boolean).slice(0, 20);
    }
    if (Array.isArray(body.targetMuscles) && body.targetMuscles.length > 0) {
      profile.targetMuscles = body.targetMuscles.map((m: unknown) => oneOf(m, MUSCLE_GROUPS, 'muscle group'));
    }
    if (typeof body.limitations === 'string') profile.limitations = text(body.limitations, 1000);
    if (has('onboardingCompleted')) profile.onboardingCompleted = Boolean(body.onboardingCompleted);

    const updated = await UserModel.findByIdAndUpdate(
      user.id,
      { $set: { name: profile.name, profile } },
      { returnDocument: 'after', runValidators: true }
    );

    // First completion of onboarding: build a starter plan and record the starting weight.
    if (profile.onboardingCompleted && !(await WorkoutPlanModel.exists({ userId: user.id }))) {
      const starter = buildStructuredPlan(
        {
          goal: profile.goal,
          experience: profile.experience,
          location: profile.location,
          availableEquipment: profile.availableEquipment,
          targetMuscles: profile.targetMuscles,
          durationMin: profile.sessionDurationMin,
          split: profile.location === 'Home' ? 'Home Bodyweight' : 'Upper/Lower',
          daysPerWeek: profile.daysPerWeek,
        },
        await listExercises()
      );
      const expiresAt = await sampleExpiry(user);
      await WorkoutPlanModel.create({ ...starter, userId: user.id, expiresAt });
      await BodyMeasurementModel.updateOne(
        { userId: user.id, date: today() },
        { $setOnInsert: { _id: `m-${user.id}-start`, weightKg: profile.weightKg, expiresAt } },
        { upsert: true }
      );
    }

    res.json({ user: serializeUser(updated) });
  })
);

// ---------- WORKOUT PLANS ----------
const FREE_PLAN_LIMIT = 3;

/** Validates client-submitted plan fields and takes exercise names from the catalogue. */
async function planFields(body: any, user: User): Promise<Partial<WorkoutPlan>> {
  const title = text(body?.title, 120);
  const items = Array.isArray(body?.exercises) ? body.exercises : [];
  if (!title || items.length === 0 || items.length > 30) {
    throw new HttpError(400, 'Plan title and at least one exercise are required.');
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
    exercises: items.map((item: any) => {
      const found = byId.get(text(item?.exerciseId, 120));
      if (!found) throw new HttpError(400, 'One of the exercises is no longer in the library.');
      return {
        exerciseId: String(found._id),
        exerciseName: found.name,
        targetMuscles: [found.muscleGroup, ...found.secondaryMuscles.slice(0, 1)],
        sets: numberInRange(item.sets, 1, 20, 'Sets'),
        reps: text(item.reps, 30) || '10',
        restSec: numberInRange(item.restSec, 0, 900, 'Rest (seconds)'),
        suggestedWeightKg: Number(item.suggestedWeightKg) > 0 ? Math.min(1000, Number(item.suggestedWeightKg)) : undefined,
        notes: text(item.notes, 500) || undefined,
      };
    }),
    source: ['ai', 'custom', 'template'].includes(body.source) ? body.source : 'custom',
  };
}

trainingRouter.get(
  '/plans',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    res.json({ plans: await listUserPlans(req.authUser!.id) });
  })
);

trainingRouter.post(
  '/plans',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const fields = await planFields(req.body, user);
    const count = await WorkoutPlanModel.countDocuments({ userId: user.id });
    if (user.planTier === 'free' && count >= FREE_PLAN_LIMIT) {
      throw new HttpError(403, 'Free plan is limited to 3 saved workout plans. Upgrade to REPWISE Pro for unlimited plans.', {
        upgradeRequired: true,
      });
    }
    const plan = await WorkoutPlanModel.create({ ...fields, userId: user.id, expiresAt: await sampleExpiry(user) });
    res.status(201).json({ plan: toPlain(plan) });
  })
);

trainingRouter.put(
  '/plans/:id',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = await WorkoutPlanModel.findOne({ _id: String(req.params.id), userId: user.id });
    if (!existing) throw new HttpError(404, 'Workout plan not found.');
    existing.set(await planFields({ ...toPlain<object>(existing), ...req.body }, user));
    await existing.save();
    res.json({ plan: toPlain(existing) });
  })
);

trainingRouter.delete(
  '/plans/:id',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const result = await WorkoutPlanModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
    if (result.deletedCount === 0) throw new HttpError(404, 'Workout plan not found.');
    res.json({ ok: true });
  })
);

// ---------- WORKOUT SESSIONS ----------
trainingRouter.get(
  '/workouts',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const sessions = await listUserSessions(req.authUser!.id);
    res.json({ sessions, personalRecords: personalRecordsFrom(sessions) });
  })
);

trainingRouter.post(
  '/workouts',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const title = text(req.body?.title, 140);
    const items = Array.isArray(req.body?.exercises) ? req.body.exercises.slice(0, 40) : [];
    if (!title || items.length === 0) throw new HttpError(400, 'Workout title and exercises are required.');

    const exercises: LoggedExercise[] = items.map((ex: any) => ({
      exerciseId: text(ex?.exerciseId, 120),
      exerciseName: text(ex?.exerciseName, 120),
      muscleGroup: MUSCLE_GROUPS.includes(ex?.muscleGroup) ? ex.muscleGroup : 'Full Body',
      sets: (Array.isArray(ex?.sets) ? ex.sets.slice(0, 50) : []).map((s: any, i: number) => ({
        setNumber: i + 1,
        reps: numberInRange(s?.reps, 0, 1000, 'Reps'),
        weightKg: numberInRange(s?.weightKg, 0, 1000, 'Weight (kg)'),
        completed: Boolean(s?.completed),
      })),
    }));

    const metrics = calculateSessionMetrics(exercises);
    if (metrics.totalSets === 0) {
      throw new HttpError(400, 'Mark at least one set as done before finishing the workout.');
    }

    const completedAt = new Date();
    const previous = personalRecordsFrom(await listUserSessions(user.id));
    const session = await WorkoutSessionModel.create({
      userId: user.id,
      planId: text(req.body?.planId, 140) || undefined,
      title,
      durationSec: Math.min(86_400, Math.max(60, Number(req.body?.durationSec) || 60)),
      ...metrics,
      exercises,
      notes: text(req.body?.notes, 2000),
      newPRs: detectNewPersonalRecords(exercises, previous, completedAt.toISOString()),
      completedAt,
      expiresAt: await sampleExpiry(user),
    });

    res.status(201).json({
      session: toPlain(session),
      personalRecords: personalRecordsFrom(await listUserSessions(user.id)),
    });
  })
);

// ---------- PROGRESS & BODY MEASUREMENTS ----------
trainingRouter.get(
  '/progress',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const userId = req.authUser!.id;
    const [measurements, sessions] = await Promise.all([listUserMeasurements(userId), listUserSessions(userId)]);
    res.json({ measurements, sessions, personalRecords: personalRecordsFrom(sessions) });
  })
);

trainingRouter.post(
  '/progress/measurement',
  requireUser,
  route(async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};
    const optional = (key: string, min: number, max: number, label: string) =>
      body[key] === undefined || body[key] === '' || body[key] === null
        ? undefined
        : numberInRange(body[key], min, max, label);

    const date = text(body.date, 10) || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > today()) {
      throw new HttpError(400, 'Please choose a valid date that is not in the future.');
    }
    const fields = Object.fromEntries(
      Object.entries({
        weightKg: numberInRange(body.weightKg, 25, 350, 'Body weight (kg)'),
        chestCm: optional('chestCm', 30, 300, 'Chest (cm)'),
        waistCm: optional('waistCm', 30, 300, 'Waist (cm)'),
        armCm: optional('armCm', 10, 100, 'Arm (cm)'),
        thighCm: optional('thighCm', 20, 150, 'Thigh (cm)'),
        bodyFatPct: optional('bodyFatPct', 2, 75, 'Body fat (%)'),
      }).filter(([, v]) => v !== undefined)
    ) as { weightKg: number };

    const saved = await BodyMeasurementModel.findOneAndUpdate(
      { userId: user.id, date },
      { $set: { ...fields, expiresAt: await sampleExpiry(user) } },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }
    );

    const measurements = await listUserMeasurements(user.id);
    // Keep the profile in step with the most recent entry.
    const latest = measurements.at(-1) as BodyMeasurement;
    await UserModel.updateOne({ _id: user.id }, { $set: { 'profile.weightKg': latest.weightKg } });

    res.status(201).json({ measurement: toPlain(saved), measurements });
  })
);
