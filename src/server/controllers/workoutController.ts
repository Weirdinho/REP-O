import type { LoggedExercise } from '../../types/repwise.ts';
import { calculateSessionMetrics, detectNewPersonalRecords } from '../../utils/fitnessMath.ts';
import type { AuthedRequest } from '../auth.ts';
import { WorkoutSessionModel, toPlain } from '../models/index.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
import { listUserSessions, personalRecordsFrom } from '../repository.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { afterActivity } from '../services/engagement.ts';
import { seedTimezone } from '../services/notifications.ts';
import { sampleExpiry } from './helpers.ts';

export const getWorkouts = route(async (req: AuthedRequest, res) => {
  const sessions = await listUserSessions(req.authUser!.id);
  res.json({ sessions, personalRecords: personalRecordsFrom(sessions) });
});

export const logWorkout = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const title = text(req.body?.title, 140);
  const items = Array.isArray(req.body?.exercises) ? req.body.exercises.slice(0, 40) : [];
  if (!title || items.length === 0) throw new HttpError(400, 'Workout title and exercises are required.');

  const SET_TYPES = ['normal', 'warmup', 'drop', 'failure'] as const;
  const exercises: LoggedExercise[] = items.map((ex: any) => ({
    ...(Number.isInteger(ex?.supersetGroup) && ex.supersetGroup >= 1 && ex.supersetGroup <= 20
      ? { supersetGroup: ex.supersetGroup }
      : {}),
    exerciseId: text(ex?.exerciseId, 120),
    exerciseName: text(ex?.exerciseName, 120),
    muscleGroup: MUSCLE_GROUPS.includes(ex?.muscleGroup) ? ex.muscleGroup : 'Full Body',
    sets: (Array.isArray(ex?.sets) ? ex.sets.slice(0, 50) : []).map((s: any, i: number) => ({
      setNumber: i + 1,
      reps: numberInRange(s?.reps, 0, 1000, 'Reps'),
      weightKg: numberInRange(s?.weightKg, 0, 1000, 'Weight (kg)'),
      completed: Boolean(s?.completed),
      ...(Number.isInteger(s?.round) && s.round >= 1 && s.round <= 20 ? { round: s.round } : {}),
      ...(Number(s?.durationSec) > 0 ? { durationSec: Math.min(3600, Math.round(Number(s.durationSec))) } : {}),
      ...(Number(s?.distanceM) > 0 ? { distanceM: Math.min(50_000, Math.round(Number(s.distanceM))) } : {}),
      type: (SET_TYPES as readonly string[]).includes(s?.type) ? s.type : 'normal',
      ...(s?.rpe !== undefined && s?.rpe !== null && s?.rpe !== '' ? { rpe: numberInRange(s.rpe, 1, 10, 'RPE') } : {}),
    })),
  }));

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
  const completedAt = new Date();
  const previous = personalRecordsFrom(await listUserSessions(user.id));
  const session = await WorkoutSessionModel.create({
    userId: user.id,
    planId: text(req.body?.planId, 140) || undefined,
    title,
    kind,
    ...(circuit ? { circuit } : {}),
    durationSec: Math.min(86_400, Math.max(60, Number(req.body?.durationSec) || 60)),
    ...metrics,
    exercises,
    notes: text(req.body?.notes, 2000),
    newPRs: detectNewPersonalRecords(exercises, previous, completedAt.toISOString()),
    completedAt,
    expiresAt: await sampleExpiry(user),
  });

  await seedTimezone(user.id, req.get('x-timezone'));
  const newBadges = await afterActivity(user.id, 'workout', {
    sessionId: String(session._id),
    title,
    prs: session.newPRs.length,
    summary: `${title}: ${metrics.totalSets} sets, ${Math.round(session.durationSec / 60)} min.`,
    weeklyTarget: user.profile.daysPerWeek,
  });
  res.status(201).json({
    session: toPlain(session),
    personalRecords: personalRecordsFrom(await listUserSessions(user.id)),
    newBadges,
  });
});
