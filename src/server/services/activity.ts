import { nutritionDays, realRecordCounts, type CardioLite, type NutritionDayRow, type NutritionIndex, type NutritionTargets, type SessionLite } from '../../utils/engagement.ts';
import { CardioSessionModel, FoodEntryModel, NutritionGoalModel, WorkoutSessionModel } from '../models/index.ts';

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
      .select('completedAt durationSec totalSets totalReps totalVolumeKg newPRs.exerciseId exercises.exerciseId exercises.muscleGroup exercises.sets.completed exercises.sets.type exercises.sets.reps exercises.sets.weightKg')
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

export async function loadNutritionIndex(userId: string): Promise<NutritionIndex> {
  const [rows, goal] = await Promise.all([loadNutritionRows(userId), loadNutritionGoal(userId)]);
  return nutritionDays(rows, goal);
}
