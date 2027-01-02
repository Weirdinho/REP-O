import type { Response } from 'express';
import type { LoggedExercise } from '../../types/repwise.ts';
import { calculateSessionMetrics, detectNewPersonalRecords } from '../../utils/fitnessMath.ts';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, WorkoutFeedbackModel, WorkoutSessionModel, toPlain } from '../models/index.ts';
import { resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';
import { buildWorkoutSummary } from '../../utils/workoutSummary.ts';
import { parseFeedback } from '../../utils/feedback.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
import { DEFAULT_SESSION_PAGE, MAX_SESSIONS, listUserPersonalRecords, listUserSessions } from '../repository.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { ensureBackfilled } from '../services/gamification.ts';
import { rewardWorkout } from '../services/rewards.ts';
import { seedTimezone, userTimezone } from '../services/notifications.ts';
import { supersedePending } from '../services/adaptiveTraining.ts';
import { previousPerformance } from '../../utils/progressionEngine.ts';
import type { WorkoutSession } from '../../types/repwise.ts';
import { sampleExpiry } from './helpers.ts';

/** A session as the apps see it. Its rewards travel next to it, not inside. */
const sessionOut = (doc: unknown) => { const { rewards: _r, rewardsPending: _p, ...s } = toPlain<Record<string, unknown>>(doc); return s; };

/**
 * The answer to a workout that is already stored (a retry, or a reply that got lost). The first attempt may have stopped between saving
 * the workout and rewarding it, so this works out anything still owed; what was already earned is only repeated.
 */
async function sendAgain(res: Response, userId: string, stored: { _id: unknown }): Promise<void> {
  const { rewards, fresh } = await rewardWorkout(userId, String(stored._id));
  res.status(200).json({
    session: sessionOut(stored),
    personalRecords: await listUserPersonalRecords(userId),
    newBadges: fresh ? (rewards?.badges ?? []).map(({ badgeId, name }) => ({ badgeId, name })) : [],
    ...(rewards ? { rewards } : {}),
    duplicate: true,
  });
}

const MAX_SETS = 600, MAX_SAVED_A_DAY = 60;
const isGiven = (v: unknown) => v !== undefined && v !== null && v !== '';

/** Tempo is four parts (eccentric-pause-concentric-pause), each a digit 0-9 or X for explosive: "3-1-1-0". */
function parseTempo(value: unknown): string {
  const t = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!/^[0-9X]-[0-9X]-[0-9X]-[0-9X]$/.test(t)) throw new HttpError(400, 'Tempo must look like 3-1-1-0 (four parts, each 0-9 or X).');
  return t;
}

/**
 * Workout history, newest first, one page at a time: ?limit=1..1000 (default 500) and ?before=<ISO time of the
 * oldest session already loaded> for the next page. personalRecords always covers the whole history.
 */
export const getWorkouts = route(async (req: AuthedRequest, res) => {
  const limit = Math.min(MAX_SESSIONS, Math.max(1, Math.floor(Number(req.query.limit)) || DEFAULT_SESSION_PAGE));
  const beforeRaw = typeof req.query.before === 'string' ? new Date(req.query.before) : null;
  if (beforeRaw && Number.isNaN(beforeRaw.getTime())) throw new HttpError(400, 'before must be an ISO date.');
  // One extra row tells us whether an older page exists without a second query.
  const rows = await listUserSessions(req.authUser!.id, { limit: limit + 1, before: beforeRaw ?? undefined });
  const hasMore = rows.length > limit;
  const sessions = hasMore ? rows.slice(0, limit) : rows;
  res.json({
    sessions,
    hasMore,
    nextBefore: hasMore ? sessions[sessions.length - 1].completedAt : null,
    personalRecords: await listUserPersonalRecords(req.authUser!.id),
  });
});

export const logWorkout = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = text(req.body?.title, 140);
  const items = Array.isArray(req.body?.exercises) ? req.body.exercises.slice(0, 40) : [];
  if (!title || items.length === 0) throw new HttpError(400, 'Workout title and exercises are required.');

  // Idempotency: a retried offline save returns the stored session instead of creating a duplicate.
  const clientId = typeof req.body?.clientId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(req.body.clientId) ? req.body.clientId : undefined;
  if (clientId) {
    const existing = await WorkoutSessionModel.findOne({ userId: user.id, clientId });
    if (existing) return sendAgain(res, user.id, existing);
  }

  const SET_TYPES = ['normal', 'warmup', 'drop', 'backoff', 'failure', 'restpause'] as const;
  const exercises: LoggedExercise[] = items.map((ex: any) => ({
    ...(Number.isInteger(ex?.supersetGroup) && ex.supersetGroup >= 1 && ex.supersetGroup <= 20
      ? { supersetGroup: ex.supersetGroup }
      : {}),
    exerciseId: text(ex?.exerciseId, 120),
    exerciseName: text(ex?.exerciseName, 120),
    muscleGroup: MUSCLE_GROUPS.includes(ex?.muscleGroup) ? ex.muscleGroup : 'Full Body',
    ...(text(ex?.note, 300) ? { note: text(ex.note, 300) } : {}),
    sets: (Array.isArray(ex?.sets) ? ex.sets.slice(0, 50) : []).map((s: any, i: number) => ({
      setNumber: i + 1,
      reps: numberInRange(s?.reps, 0, 1000, 'Reps'),
      weightKg: numberInRange(s?.weightKg, 0, 1000, 'Weight (kg)'),
      completed: Boolean(s?.completed),
      ...(Number.isInteger(s?.round) && s.round >= 1 && s.round <= 20 ? { round: s.round } : {}),
      ...(Number(s?.durationSec) > 0 ? { durationSec: Math.min(3600, Math.round(Number(s.durationSec))) } : {}),
      ...(Number(s?.distanceM) > 0 ? { distanceM: Math.min(50_000, Math.round(Number(s.distanceM))) } : {}),
      type: (SET_TYPES as readonly string[]).includes(s?.type) ? s.type : 'normal',
      ...(isGiven(s?.rpe) ? { rpe: numberInRange(s.rpe, 1, 10, 'RPE') } : {}),
      ...(isGiven(s?.rir) ? { rir: numberInRange(s.rir, 0, 10, 'RIR') } : {}),
      ...(isGiven(s?.tempo) ? { tempo: parseTempo(s.tempo) } : {}),
      ...(isGiven(s?.actualRestSec) ? { actualRestSec: Math.round(numberInRange(s.actualRestSec, 0, 1800, 'Rest (seconds)')) } : {}),
    })),
  }));

  // Far beyond any real workout or day. Without an end, one person could fill the database.
  if (exercises.reduce((n, e) => n + e.sets.length, 0) > MAX_SETS) throw new HttpError(400, `One workout holds up to ${MAX_SETS} sets. Save it as two workouts.`);
  if ((await WorkoutSessionModel.countDocuments({ userId: user.id, savedAt: { $gte: new Date(Date.now() - 86_400_000) } }).limit(MAX_SAVED_A_DAY)) >= MAX_SAVED_A_DAY) throw new HttpError(429, 'You have saved a lot of workouts today. Please continue tomorrow.');

  const metrics = calculateSessionMetrics(exercises);
  if (metrics.totalSets === 0) {
    throw new HttpError(400, 'Mark at least one set as done before finishing the workout.');
  }

  const kind = req.body?.kind === 'circuit' ? 'circuit' : 'strength';
  const circuit =
    kind === 'circuit'
      ? (() => {
          const plannedRounds = Math.round(numberInRange(req.body?.circuit?.plannedRounds ?? 1, 1, 20, 'Planned rounds'));
          return {
            plannedRounds,
            completedRounds: Math.min(plannedRounds, Math.round(numberInRange(req.body?.circuit?.completedRounds ?? 0, 0, 20, 'Completed rounds'))),
            ...((['easy', 'moderate', 'hard', 'max'] as const).includes(req.body?.circuit?.intensity) ? { intensity: req.body.circuit.intensity } : {}),
          };
        })()
      : undefined;
  // A workout finished offline is saved with the time it actually ended (never in the future, at most 30 days back).
  const claimed = req.body?.completedAt ? new Date(req.body.completedAt) : null;
  const nowMs = Date.now();
  const completedAt =
    claimed && !Number.isNaN(claimed.getTime()) && claimed.getTime() <= nowMs + 60_000 && claimed.getTime() >= nowMs - 30 * 86_400_000
      ? claimed
      : new Date();
  const previous = await listUserPersonalRecords(user.id);
  // Both decide on which day a workout falls and what was already paid, so they come before it is stored. Neither may stop a workout from being saved.
  await seedTimezone(user.id, req.get('x-timezone'));
  await userTimezone(user.id).then((tz) => ensureBackfilled(user.id, tz)).catch((err) => console.error('backfill failed:', String((err as Error)?.message ?? err)));
  // A time that is missing or not a number is the shortest there is, so it can never pass the minimum for rewards.
  const sent = Number(req.body?.durationSec), duration = Number.isFinite(sent) ? sent : 0;
  let session;
  try {
  session = await WorkoutSessionModel.create({
    userId: user.id,
    planId: text(req.body?.planId, 140) || undefined,
    ...(clientId ? { clientId } : {}),
    title,
    kind,
    ...(circuit ? { circuit } : {}),
    durationSec: Math.min(86_400, Math.max(60, duration)),
    ...metrics,
    exercises,
    notes: text(req.body?.notes, 2000),
    newPRs: detectNewPersonalRecords(exercises, previous, completedAt.toISOString()),
    completedAt,
    rewardsPending: true,
    expiresAt: await sampleExpiry(user),
  });
  } catch (err) {
    // Two concurrent retries of the same offline save: the unique (userId, clientId) index let one win.
    if ((err as { code?: number }).code === 11000 && clientId) {
      const winner = await WorkoutSessionModel.findOne({ userId: user.id, clientId });
      if (winner) return sendAgain(res, user.id, winner);
    }
    throw err;
  }


  // Pending next-session recommendations for the exercises just trained are now out of date.
  await supersedePending(user.id, [...new Set(exercises.map((e) => e.exerciseId))], String(session._id));
  const { rewards } = await rewardWorkout(user.id, String(session._id));
  res.status(201).json({
    session: sessionOut(session),
    personalRecords: await listUserPersonalRecords(user.id),
    newBadges: (rewards?.badges ?? []).map(({ badgeId, name }) => ({ badgeId, name })),
    rewards,
  });
});

/** GET /workouts/:id/rewards: what a saved workout earned. Works it out when that is still owed; null for workouts from before this was kept. */
export const getWorkoutRewards = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!(await WorkoutSessionModel.exists({ _id: id, userId: req.authUser!.id }))) throw new HttpError(404, 'Workout not found.');
  res.json({ rewards: (await rewardWorkout(req.authUser!.id, id)).rewards });
});

/**
 * Last working-set summary per exercise, for "previous performance" next to the set inputs.
 * GET /workouts/previous?exerciseIds=a,b  ->  { previous: { [exerciseId]: PreviousPerformance | null } }
 */
export const getPreviousPerformance = route(async (req: AuthedRequest, res) => {
  const raw = typeof req.query.exerciseIds === 'string' ? req.query.exerciseIds : '';
  const ids = [...new Set(raw.split(',').map((x) => x.trim().slice(0, 120)).filter(Boolean))].slice(0, 40);
  if (ids.length === 0) throw new HttpError(400, 'exerciseIds is required (comma separated, up to 40).');
  const docs = await WorkoutSessionModel.find({ userId: req.authUser!.id, kind: { $ne: 'circuit' }, 'exercises.exerciseId': { $in: ids } })
    .sort({ completedAt: -1 })
    .limit(100)
    .lean();
  const sessions = docs.map((d) => JSON.parse(JSON.stringify(toPlain<WorkoutSession>(d))) as WorkoutSession);
  res.json({ previous: previousPerformance(sessions, ids) });
});

/** GET /workouts/:id/summary: results against last time, muscles trained and consistency, for one saved workout. */
export const getWorkoutSummary = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const doc = await WorkoutSessionModel.findOne({ _id: String(req.params.id), userId: user.id }).lean();
  if (!doc) throw new HttpError(404, 'Workout not found.');
  const session = JSON.parse(JSON.stringify(toPlain<WorkoutSession>(doc))) as WorkoutSession;
  const ids = [...new Set(session.exercises.map((e) => e.exerciseId))];
  // A year before the workout itself, so opening an old workout compares it with what came before it.
  const [history, library, timezone] = await Promise.all([
    listUserSessions(user.id, { since: new Date(Date.parse(session.completedAt) - 365 * 86_400_000), before: new Date(session.completedAt), limit: 600 }),
    ExerciseModel.find({ _id: { $in: ids } }).select({ muscleGroup: 1, secondaryMuscles: 1, muscles: 1 }).lean(),
    userTimezone(user.id),
  ]);
  const byId = new Map(library.map((e: any) => [String(e._id), e]));
  res.json({
    summary: buildWorkoutSummary({
      session, history, timezone, weeklyTarget: user.profile.daysPerWeek ?? 3,
      resolveMuscles: (id, hint) => {
        const ex: any = byId.get(id);
        return resolveExerciseMuscles({ id, muscleGroup: ex?.muscleGroup ?? hint.muscleGroup, secondaryMuscles: ex?.secondaryMuscles ?? [], muscles: ex?.muscles });
      },
    }),
  });
});

// ---------- POST-WORKOUT FEEDBACK ----------
const toFeedback = (d: any) => ({ sessionId: d.sessionId, effort: d.effort, painAreas: d.painAreas ?? [], note: d.note ?? '', createdAt: new Date(d.createdAt).toISOString(), updatedAt: new Date(d.updatedAt ?? d.createdAt).toISOString() });

/** PUT /workouts/:id/feedback  { effort 1-5, painAreas?, note? }. One answer per session; sending again replaces it. */
export const saveWorkoutFeedback = route(async (req: AuthedRequest, res) => {
  const parsed = parseFeedback(req.body);
  if (!parsed.ok) throw new HttpError(400, parsed.error);
  const userId = req.authUser!.id;
  const session = await WorkoutSessionModel.findOne({ _id: String(req.params.id), userId }).select('completedAt expiresAt').lean();
  if (!session) throw new HttpError(404, 'Workout not found.');
  const doc = await WorkoutFeedbackModel.findOneAndUpdate(
    { userId, sessionId: String(req.params.id) },
    { $set: { ...parsed.value, sessionAt: (session as any).completedAt, ...((session as any).expiresAt ? { expiresAt: (session as any).expiresAt } : {}) } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  res.json({ feedback: toFeedback(doc) });
});

export const getWorkoutFeedback = route(async (req: AuthedRequest, res) => {
  const doc = await WorkoutFeedbackModel.findOne({ userId: req.authUser!.id, sessionId: String(req.params.id) }).lean();
  res.json({ feedback: doc ? toFeedback(doc) : null });
});
