import type { ActivityRow } from '../../utils/consistency.ts';
import { countWorkSets, nutritionDays, realRecordCounts, type CardioLite, type NutritionDayRow, type NutritionIndex, type NutritionTargets, type SessionLite } from '../../utils/engagement.ts';
import { CardioSessionModel, FoodEntryModel, MobilitySessionModel, NutritionGoalModel, WorkoutSessionModel } from '../models/index.ts';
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
      .select('completedAt savedAt durationSec totalSets totalReps totalVolumeKg newPRs.exerciseId exercises.exerciseId exercises.muscleGroup exercises.sets.completed exercises.sets.type exercises.sets.reps exercises.sets.weightKg exercises.sets.durationSec exercises.sets.distanceM')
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
      id: String(s._id),
      completedAt: s.completedAt,
      savedAt: s.savedAt,
      durationSec: s.durationSec,
      totalSets: s.totalSets,
      workSets: countWorkSets(s.exercises),
      totalReps: s.totalReps,
      totalVolumeKg: s.totalVolumeKg,
      prCount: records[i],
      exercises: (s.exercises ?? []).map((e: any) => ({
        exerciseId: e.exerciseId,
        muscleGroup: e.muscleGroup,
        sets: (e.sets ?? []).map((x: any) => ({ completed: x.completed, type: x.type, reps: x.reps, weightKg: x.weightKg })),
      })),
    })),
    cardio: cs.map((c: any) => ({ id: String(c._id), startedAt: c.startedAt, date: c.date, durationSec: c.durationSec, distanceKm: c.distanceKm, verified: c.verified })),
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

export async function loadNutritionIndex(userId: string): Promise<NutritionIndex> {
  const [rows, goal, mobility] = await Promise.all([loadNutritionRows(userId), loadNutritionGoal(userId), loadMobilityDays(userId)]);
  return { ...nutritionDays(rows, goal), mobility };
}

/** One row per local day with everything the person saved, including cardio and mobility entered by hand. For their own eyes, so nothing is capped or ranked. */
export async function activityRows(userId: string, tz: string): Promise<ActivityRow[]> {
  const [{ sessions }, cardio, mobility] = await Promise.all([
    loadActivity(userId),
    CardioSessionModel.find({ userId }).select('date durationSec').lean(),
    MobilitySessionModel.find({ userId, status: 'done' }).select('date durationSec').lean(),
  ]);
  const by = new Map<string, ActivityRow>();
  const day = (date: string) => { const r = by.get(date) ?? { date, workouts: 0, cardio: 0, mobility: 0, minutes: 0, volumeKg: 0, records: 0 }; by.set(date, r); return r; };
  for (const s of sessions) { const r = day(localDate(s.completedAt, tz)); r.workouts += 1; r.minutes += (s.durationSec || 0) / 60; r.volumeKg += s.totalVolumeKg || 0; r.records += s.prCount || 0; }
  for (const c of cardio as any[]) { const r = day(c.date); r.cardio += 1; r.minutes += (c.durationSec || 0) / 60; }
  for (const m of mobility as any[]) { const r = day(m.date); r.mobility += 1; r.minutes += (m.durationSec || 0) / 60; }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}
