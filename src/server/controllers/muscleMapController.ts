import type { Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, WorkoutSessionModel } from '../models/index.ts';
import { userTimezone } from '../services/notifications.ts';
import { HttpError, route } from '../utils/http.ts';
import { FINE_MUSCLES, FINE_MUSCLE_BY_ID, type FineMuscleId } from '../../data/anatomy/muscles.ts';
import { resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';
import { METHOD_TEXT, computeMuscleVolume, type MuscleVolumeResult, type ResolveMuscles, type VolumeSession } from '../../utils/muscleVolume.ts';
import { addDays, dayDiff, isValidTimezone, localDate } from '../../utils/tz.ts';

const MAX_RANGE_DAYS = 366;
const PRO_ONLY_FEATURES = ['custom_range', 'muscle_detail', 'weekly_trend', 'top_exercises', 'recent_sessions', 'frequency'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

type Period = 'week' | 'month' | 'custom';

/** Day boundaries: the device's X-Timezone header, else the timezone saved in notification preferences, else UTC. */
async function timezoneFor(req: AuthedRequest): Promise<string> {
  const header = req.get('x-timezone');
  if (isValidTimezone(header)) return header;
  return (await userTimezone(req.authUser!.id).catch(() => 'UTC')) || 'UTC';
}

function requireProFor(req: AuthedRequest, feature: string): void {
  if (req.authUser?.planTier === 'pro') return;
  throw new HttpError(403, `${feature} is part of REPWISE Pro. Upgrade to unlock it.`, { upgradeRequired: true, code: 'PRO_REQUIRED', feature });
}

function parseRange(req: AuthedRequest, tz: string): { from: string; to: string; period: Period } {
  const raw = req.query.period;
  const period = (raw === undefined || raw === '' ? 'week' : raw) as string;
  if (period !== 'week' && period !== 'month' && period !== 'custom') {
    throw new HttpError(400, 'period must be week, month or custom.');
  }
  const today = localDate(Date.now(), tz);
  if (period === 'week') return { from: addDays(today, -6), to: today, period };
  if (period === 'month') return { from: addDays(today, -29), to: today, period };
  requireProFor(req, 'Custom date ranges for the muscle map');
  const from = typeof req.query.from === 'string' ? req.query.from : '';
  const to = typeof req.query.to === 'string' ? req.query.to : '';
  if (!YMD.test(from) || !YMD.test(to) || addDays(from, 0) !== from || addDays(to, 0) !== to) {
    throw new HttpError(400, 'Custom ranges need from and to as valid YYYY-MM-DD dates.');
  }
  if (from > to) throw new HttpError(400, 'from must not be after to.');
  if (dayDiff(from, to) + 1 > MAX_RANGE_DAYS) throw new HttpError(400, `Custom ranges can cover at most ${MAX_RANGE_DAYS} days.`);
  return { from, to, period };
}

/** One lean, projected query for the range (padded by a day each side for timezone offsets), then exact filtering in the engine. */
async function loadVolume(userId: string, range: { from: string; to: string }, tz: string): Promise<MuscleVolumeResult> {
  const start = new Date(Date.parse(`${addDays(range.from, -1)}T00:00:00Z`));
  const end = new Date(Date.parse(`${addDays(range.to, 2)}T00:00:00Z`));
  const docs = await WorkoutSessionModel.find({ userId, completedAt: { $gte: start, $lt: end } })
    .select({
      title: 1,
      kind: 1,
      completedAt: 1,
      'exercises.exerciseId': 1,
      'exercises.exerciseName': 1,
      'exercises.muscleGroup': 1,
      'exercises.sets.type': 1,
      'exercises.sets.completed': 1,
      'exercises.sets.reps': 1,
      'exercises.sets.weightKg': 1,
      'exercises.sets.durationSec': 1,
    })
    .sort({ completedAt: -1 })
    .lean();
  const sessions: VolumeSession[] = docs.map((d: any) => ({
    id: String(d._id),
    title: d.title,
    kind: d.kind,
    completedAt: d.completedAt,
    exercises: d.exercises ?? [],
  }));
  const ids = [...new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)))];
  const library = ids.length
    ? await ExerciseModel.find({ _id: { $in: ids } }).select({ muscleGroup: 1, secondaryMuscles: 1, muscles: 1 }).lean()
    : [];
  const byId = new Map(library.map((e: any) => [String(e._id), e]));
  const resolveMuscles: ResolveMuscles = (id, hint) => {
    const ex: any = byId.get(id);
    // Exercises that are no longer in the library are resolved from what the session itself recorded (flagged derived).
    return resolveExerciseMuscles({
      id,
      muscleGroup: ex?.muscleGroup ?? hint.muscleGroup,
      secondaryMuscles: ex?.secondaryMuscles ?? [],
      muscles: ex?.muscles,
    });
  };
  return computeMuscleVolume({ sessions, resolveMuscles, from: range.from, to: range.to, timezone: tz });
}

function noStore(res: Response) {
  // Always live from the database: a completed or edited workout must show up in the very next response.
  res.setHeader('Cache-Control', 'private, no-store');
}

/** FREE overview (week | month); custom ranges are Pro. */
export const getMuscleMap = route(async (req: AuthedRequest, res: Response) => {
  const tz = await timezoneFor(req);
  const range = parseRange(req, tz);
  const isPro = req.authUser!.planTier === 'pro';
  const v = await loadVolume(req.authUser!.id, range, tz);
  const muscles = Object.fromEntries(
    FINE_MUSCLES.map((m) => {
      const x = v.muscles[m.id];
      return [
        m.id,
        {
          effectiveSets: x.effectiveSets,
          directSets: x.directSets,
          secondarySets: x.secondarySets,
          stabiliserSets: x.stabiliserSets,
          exerciseCount: x.exerciseCount,
          sessionCount: x.sessionCount,
          relativeIntensity: x.relativeIntensity,
          lastTrainedAt: x.lastTrainedAt,
          topExercise: x.topExercises[0]?.name ?? null,
        },
      ];
    }),
  );
  noStore(res);
  res.json({
    plan: isPro ? 'pro' : 'free',
    range: { from: range.from, to: range.to, period: range.period, timezone: tz },
    method: METHOD_TEXT,
    weights: v.weights,
    muscles,
    byMuscleGroup: v.byMuscleGroup,
    coverage: v.coverage,
    derivedExercises: v.derivedExercises,
    totals: { sessions: v.totals.sessions, completedSets: v.totals.completedSets },
    proLocked: isPro ? [] : PRO_ONLY_FEATURES,
  });
});

/** PRO detail for one fine muscle: trend, top exercises, recent sessions, frequency, role contributions. */
export const getMuscleDetail = route(async (req: AuthedRequest, res: Response) => {
  const id = String(req.params.muscle ?? '');
  if (!Object.prototype.hasOwnProperty.call(FINE_MUSCLE_BY_ID, id)) throw new HttpError(404, 'Unknown muscle.');
  const tz = await timezoneFor(req);
  const range = parseRange(req, tz);
  const v = await loadVolume(req.authUser!.id, range, tz);
  const m = FINE_MUSCLE_BY_ID[id as FineMuscleId];
  noStore(res);
  res.json({
    plan: 'pro',
    range: { from: range.from, to: range.to, period: range.period, timezone: tz, weeks: v.range.weeks },
    method: METHOD_TEXT,
    weights: v.weights,
    muscle: { id: m.id, label: m.label, group: m.group, blurb: m.blurb, ...(m.note ? { note: m.note } : {}) },
    analytics: v.muscles[m.id],
    totals: { sessions: v.totals.sessions, completedSets: v.totals.completedSets },
  });
});
