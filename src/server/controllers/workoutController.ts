import type { LoggedExercise } from '../../types/repwise.ts';
import { calculateSessionMetrics, detectNewPersonalRecords } from '../../utils/fitnessMath.ts';
import type { AuthedRequest } from '../auth.ts';
import { WorkoutSessionModel, toPlain } from '../models/index.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
import { listUserSessions, personalRecordsFrom } from '../repository.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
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
      type: (SET_TYPES as readonly string[]).includes(s?.type) ? s.type : 'normal',
      ...(s?.rpe !== undefined && s?.rpe !== null && s?.rpe !== '' ? { rpe: numberInRange(s.rpe, 1, 10, 'RPE') } : {}),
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
});
