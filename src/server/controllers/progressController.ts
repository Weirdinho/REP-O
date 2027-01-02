import { isYmd } from '../../utils/tz.ts';
import type { BodyMeasurement } from '../../types/repwise.ts';
import type { AuthedRequest } from '../auth.ts';
import { BodyMeasurementModel, CardioSessionModel, UserModel, toPlain } from '../models/index.ts';
import { lastSessionAt, listRecentSessions, listSessionsForExercise, listUserMeasurements, listUserPersonalRecords, listUserSessions } from '../repository.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { advancedInsights, basicInsights, exerciseProgression } from '../../utils/insights.ts';
import { sampleExpiry, today } from './helpers.ts';

/** Days of sessions the dashboard analytics read (see getInsights). */
export const INSIGHT_WINDOW_DAYS = 100;

export const getProgress = route(async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  // Clients that already hold the history ask with ?sessions=0 and get the measurements only.
  if (req.query.sessions === '0') return void res.json({ measurements: await listUserMeasurements(userId) });
  // Sessions are the most recent 100 here; the full, paged history is GET /api/workouts.
  const [measurements, sessions, personalRecords] = await Promise.all([listUserMeasurements(userId), listUserSessions(userId, { limit: 100 }), listUserPersonalRecords(userId)]);
  res.json({ measurements, sessions, personalRecords });
});

export const saveMeasurement = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const optional = (key: string, min: number, max: number, label: string) =>
    body[key] === undefined || body[key] === '' || body[key] === null
      ? undefined
      : numberInRange(body[key], min, max, label);

  const date = text(body.date, 10) || today();
  if (!isYmd(date) || date > today() || date < '1950-01-01') {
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
    }).filter(([, v]) => v !== undefined),
  ) as { weightKg: number };

  const saved = await BodyMeasurementModel.findOneAndUpdate(
    { userId: user.id, date },
    { $set: { ...fields, expiresAt: await sampleExpiry(user) } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );

  const measurements = await listUserMeasurements(user.id);
  // Keep the profile in step with the most recent entry.
  const latest = measurements.at(-1) as BodyMeasurement;
  await UserModel.updateOne({ _id: user.id }, { $set: { 'profile.weightKg': latest.weightKg } });

  res.status(201).json({ measurement: toPlain(saved), measurements });
});

/**
 * Analytics computed from the member's real logs. The basic block is free; the advanced block (muscle
 * distribution, trained-exercise list, monthly report) is only computed for active Pro members.
 */
export const getInsights = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  // 12 weekly buckets plus the previous calendar month fit in 100 days; "days since last workout" is fetched separately.
  const [measurements, sessions, lastAt] = await Promise.all([listUserMeasurements(user.id), listRecentSessions(user.id, INSIGHT_WINDOW_DAYS), lastSessionAt(user.id)]);
  const since = Date.now() - 30 * 86_400_000;
  const recent = sessions.filter((s) => Date.parse(s.completedAt) >= since);
  const cardioCount = await CardioSessionModel.countDocuments({ userId: user.id, startedAt: { $gte: new Date(since) } });
  const circuit = recent.filter((s) => s.kind === 'circuit').length;
  const superset = recent.filter((s) => s.kind !== 'circuit' && s.exercises.some((e) => e.supersetGroup)).length;
  res.json({
    plan: isPro ? 'pro' : 'free',
    /** Last 30 days by workout type (a superset session is a strength session that used supersets). */
    workoutMix: { strength: recent.length - circuit, circuit, superset, cardio: cardioCount },
    ...basicInsights(sessions, measurements, user.profile, new Date(), lastAt),
    advanced: isPro ? advancedInsights(sessions, user.profile) : null,
  });
});

/** Per-exercise strength progression over time (Pro). */
export const getExerciseProgress = route(async (req: AuthedRequest, res) => {
  const exerciseId = text(req.params.exerciseId, 120);
  const sessions = await listSessionsForExercise(req.authUser!.id, exerciseId);
  res.json({ exerciseId, points: exerciseProgression(sessions, exerciseId) });
});
