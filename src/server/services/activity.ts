import { nutritionDays, realRecordCounts, type CardioLite, type NutritionDayRow, type NutritionIndex, type NutritionTargets, type SessionLite } from '../../utils/engagement.ts';
import { CardioSessionModel, FoodEntryModel, MobilitySessionModel, NutritionGoalModel, StepDayModel, UserProgressModel, WorkoutSessionModel } from '../models/index.ts';
import { localDate } from '../../utils/tz.ts';
import { userTimezone } from './notifications.ts';
import { MOBILITY_MAX_DAILY_MIN, MOBILITY_MAX_DAILY_SESSIONS, MOBILITY_MIN_CREDIT_SEC } from '../../data/mobility.ts';

/** Everything the engine measures comes from these loaders: the person's own saved sessions, tracked cardio and food log. */
export async function loadActivity(userId: string, sinceDate?: Date): Promise<{ sessions: SessionLite[]; cardio: CardioLite[] }> {
  const wq: Record<string, unknown> = { userId };
  const cq: Record<string, unknown> = { userId, verified: true };
  if (sinceDate) {
    wq.completedAt = { $gte: sinceDate };
    cq.startedAt = { $gte: sinceDate };
  }
  const [ws, cs] = await Promise.all([
    WorkoutSessionModel.find(wq)
      .sort({ completedAt: 1 })
      .select('completedAt savedAt durationSec totalSets totalReps totalVolumeKg newPRs.exerciseId exercises.exerciseId exercises.muscleGroup exercises.sets.completed exercises.sets.type exercises.sets.reps exercises.sets.weightKg')
      .lean(),
    CardioSessionModel.find(cq).select('startedAt date durationSec distanceKm verified').lean(),
  ]);
  // With a time window, exercises logged before it still count as "seen" so a repeat lift is not mistaken for a first log.
  const seenBefore: string[] = sinceDate ? ((await WorkoutSessionModel.distinct('exercises.exerciseId', { userId, completedAt: { $lt: sinceDate } })) as string[]) : [];
  const records = realRecordCounts(
    ws.map((s: any) => ({ exerciseIds: (s.exercises ?? []).map((e: any) => e.exerciseId), prExerciseIds: (s.newPRs ?? []).map((p: any) => p.exerciseId) })),
    seenBefore,
  );
  return {
    sessions: ws.map((s: any, i: number) => ({
      completedAt: s.completedAt,
      savedAt: s.savedAt,
      durationSec: s.durationSec,
      totalSets: s.totalSets,
      totalReps: s.totalReps,
      totalVolumeKg: s.totalVolumeKg,
      prCount: records[i],
      exercises: (s.exercises ?? []).map((e: any) => ({
        exerciseId: e.exerciseId,
        muscleGroup: e.muscleGroup,
        sets: (e.sets ?? []).map((x: any) => ({ completed: x.completed, type: x.type, reps: x.reps, weightKg: x.weightKg })),
      })),
    })),
    cardio: cs.map((c: any) => ({ startedAt: c.startedAt, date: c.date, durationSec: c.durationSec, distanceKm: c.distanceKm, verified: c.verified })),
  };
}

/** One row per logged day: how many meal slots were used and the macro totals. */
export async function loadNutritionRows(userId: string): Promise<NutritionDayRow[]> {
  const rows = await FoodEntryModel.aggregate([
    { $match: { userId } },
    { $group: { _id: '$date', meals: { $addToSet: '$meal' }, kcal: { $sum: '$kcal' }, proteinG: { $sum: '$proteinG' }, carbsG: { $sum: '$carbsG' }, fatG: { $sum: '$fatG' } } },
    { $sort: { _id: -1 } },
    { $limit: 800 },
  ]);
  return rows.map((r: any) => ({ date: String(r._id), meals: (r.meals ?? []).length, kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG }));
}

export async function loadNutritionGoal(userId: string): Promise<NutritionTargets | null> {
  const g: any = await NutritionGoalModel.findById(userId).select('calorieTarget proteinG carbsG fatG').lean();
  return g ? { calorieTarget: g.calorieTarget, proteinG: g.proteinG, carbsG: g.carbsG, fatG: g.fatG } : null;
}

/** Timed, server-verified mobility only, with the daily caps applied. Manual entries never appear. */
export async function loadMobilityDays(userId: string): Promise<Array<{ date: string; sessions: number; minutes: number }>> {
  const rows: any[] = await MobilitySessionModel.find({ userId, source: 'timed', verified: true, status: 'done', durationSec: { $gte: MOBILITY_MIN_CREDIT_SEC } })
    .sort({ finishedAt: 1 })
    .select('date durationSec')
    .lean();
  const byDay = new Map<string, { sessions: number; minutes: number }>();
  for (const r of rows) {
    const d = byDay.get(r.date) ?? { sessions: 0, minutes: 0 };
    if (d.sessions >= MOBILITY_MAX_DAILY_SESSIONS) continue;
    d.sessions += 1;
    d.minutes = Math.min(MOBILITY_MAX_DAILY_MIN, d.minutes + r.durationSec / 60);
    byDay.set(r.date, d);
  }
  return [...byDay].map(([date, v]) => ({ date, ...v })).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Platform-reported steps that may earn rewards: only while the person's permission stands, and only for days from the day they
 * connected. Older days that were synced for history stay visible in the Steps card but never earn XP, badges or challenge progress.
 */
export async function loadStepDays(userId: string): Promise<{ days: Array<{ date: string; steps: number }>; goal?: number }> {
  const prog: any = await UserProgressModel.findById(userId).select('stepsConsentAt stepGoal').lean();
  if (!prog?.stepsConsentAt) return { days: [] };
  const tz = await userTimezone(userId);
  const from = localDate(prog.stepsConsentAt, tz);
  const rows: any[] = await StepDayModel.find({ userId, date: { $gte: from } }).select('date steps').lean();
  return { days: rows.map((r) => ({ date: r.date, steps: r.steps })), goal: prog.stepGoal ?? undefined };
}

export async function loadNutritionIndex(userId: string): Promise<NutritionIndex> {
  const [rows, goal, mobility, steps] = await Promise.all([loadNutritionRows(userId), loadNutritionGoal(userId), loadMobilityDays(userId), loadStepDays(userId)]);
  return { ...nutritionDays(rows, goal), mobility, steps: steps.days, stepGoal: steps.goal };
}
