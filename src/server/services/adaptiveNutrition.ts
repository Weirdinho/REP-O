/** Loads the goal, weigh-ins and food logs, runs the adaptive-calorie analysis and applies a change only when the person accepts it. */
import type { NutritionGoals } from '../../types/nutrition.ts';
import { analyzeAdaptive, type AdaptiveResult } from '../../utils/adaptiveCalories.ts';
import { macrosForCalories } from '../../utils/nutritionMath.ts';
import { addDays } from '../../utils/tz.ts';
import { BodyMeasurementModel, FoodEntryModel, NutritionGoalModel } from '../models/index.ts';
import { localToday } from './adaptiveTraining.ts';
import { HttpError, numberInRange } from '../utils/http.ts';

const SNOOZE_DAYS = 7;
const HISTORY_CAP = 20;

interface GoalDoc { _id: string; sex: 'male' | 'female'; age: number; heightCm: number; weightKg: number; activity: any; objective: any; calorieTarget: number; proteinG: number; carbsG: number; fatG: number; manual: boolean; adaptive?: { lastAdjustedDate?: string; snoozeUntil?: string; history?: Array<{ date: string; from: number; to: number; kind: string; note?: string }> } }

async function load(userId: string, today: string) {
  const goal = (await NutritionGoalModel.findById(userId).lean()) as GoalDoc | null;
  if (!goal) return null;
  const from = addDays(today, -27);
  const [weights, days] = await Promise.all([
    BodyMeasurementModel.find({ userId, date: { $gte: from, $lte: today } }).sort({ date: 1 }).limit(60).select('date weightKg').lean<Array<{ date: string; weightKg: number }>>(),
    FoodEntryModel.aggregate<{ _id: string; kcal: number; entries: number }>([
      { $match: { userId, date: { $gte: from, $lte: today } } },
      { $group: { _id: '$date', kcal: { $sum: '$kcal' }, entries: { $sum: 1 } } },
    ]),
  ]);
  return { goal, weights, intake: days.map((d) => ({ date: d._id, kcal: Math.round(d.kcal), entries: d.entries })) };
}

export function analyze(goal: GoalDoc, weights: Array<{ date: string; weightKg: number }>, intake: Array<{ date: string; kcal: number; entries: number }>, today: string): AdaptiveResult {
  return analyzeAdaptive({
    today, sex: goal.sex, age: goal.age, heightCm: goal.heightCm, activity: goal.activity, objective: goal.objective,
    baselineWeightKg: goal.weightKg, currentTarget: goal.calorieTarget, manual: !!goal.manual,
    weighIns: weights.map((w) => ({ date: w.date, weightKg: w.weightKg })), intake,
    lastAdjustedDate: goal.adaptive?.lastAdjustedDate ?? null, snoozeUntil: goal.adaptive?.snoozeUntil ?? null,
  });
}

export async function getAdaptive(userId: string, targetWeightKg?: number) {
  const today = await localToday(userId);
  const data = await load(userId, today);
  if (!data) return { hasGoals: false as const };
  const { goal, weights, intake } = data;
  const analysis = analyze(goal, weights, intake, today);
  const todayRow = intake.find((d) => d.date === today);
  const consumed = todayRow?.kcal ?? 0;
  const latest = analysis.trend.weightKg;
  return {
    hasGoals: true as const,
    date: today,
    target: { calories: goal.calorieTarget, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG, manual: !!goal.manual, objective: goal.objective },
    today: { consumedKcal: consumed, remainingKcal: goal.calorieTarget - consumed, loggedToday: !!todayRow },
    weight: {
      trendKg: latest, slopeKgPerWeek: analysis.trend.slopeKgPerWeek, uncertaintyKgPerWeek: analysis.trend.slopeUncertaintyKgPerWeek, weighIns: analysis.trend.weighIns,
      targetKg: targetWeightKg ?? null,
      remainingKg: targetWeightKg && latest !== null ? Math.round((latest - targetWeightKg) * 10) / 10 : null,
      series: analysis.trend.series,
    },
    analysis,
    history: [...(goal.adaptive?.history ?? [])].reverse().slice(0, 10),
  };
}

async function writeTarget(userId: string, goal: GoalDoc, newTarget: number, kind: 'accepted' | 'undo', note: string, today: string, weightKg: number) {
  const m = macrosForCalories(newTarget, weightKg, goal.objective);
  const history = [...(goal.adaptive?.history ?? []), { date: today, from: goal.calorieTarget, to: newTarget, kind, note: note.slice(0, 400) }].slice(-HISTORY_CAP);
  await NutritionGoalModel.updateOne(
    { _id: userId },
    { $set: { calorieTarget: newTarget, ...m, updatedAt: new Date(), 'adaptive.lastAdjustedDate': today, 'adaptive.history': history }, $unset: { 'adaptive.snoozeUntil': 1 } },
  );
}

/** Applies the CURRENT suggestion if, and only if, it is still the one the person was shown. */
export async function applySuggestion(userId: string, expectedTargetRaw: unknown) {
  const expectedTarget = typeof expectedTargetRaw === 'number' && Number.isInteger(expectedTargetRaw) ? numberInRange(expectedTargetRaw, 500, 10000, 'newTarget') : (() => { throw new HttpError(400, 'newTarget must be a whole number of calories.'); })();
  const today = await localToday(userId);
  const data = await load(userId, today);
  if (!data) throw new HttpError(404, 'Set your nutrition goals first.');
  const analysis = analyze(data.goal, data.weights, data.intake, today);
  if (analysis.status !== 'suggest' || !analysis.suggestion) throw new HttpError(409, 'There is no suggested change right now.');
  if (Number(expectedTarget) !== analysis.suggestion.newTarget) throw new HttpError(409, 'The suggestion changed since you opened it. Please review the new one.');
  await writeTarget(userId, data.goal, analysis.suggestion.newTarget, 'accepted', analysis.explanation.slice(0, 2).join(' '), today, analysis.trend.weightKg ?? data.goal.weightKg);
}

export async function snoozeSuggestion(userId: string) {
  const today = await localToday(userId);
  const r = await NutritionGoalModel.updateOne({ _id: userId }, { $set: { 'adaptive.snoozeUntil': addDays(today, SNOOZE_DAYS) } });
  if (!r.matchedCount) throw new HttpError(404, 'Set your nutrition goals first.');
}

/** Puts the target back to what it was before the last accepted change. */
export async function undoLastChange(userId: string) {
  const today = await localToday(userId);
  const goal = (await NutritionGoalModel.findById(userId).lean()) as GoalDoc | null;
  if (!goal) throw new HttpError(404, 'Set your nutrition goals first.');
  // Only the most recent event can be undone, and only if it was an accepted suggestion.
  const last = (goal.adaptive?.history ?? []).at(-1);
  if (!last || last.kind !== 'accepted') throw new HttpError(409, 'There is no change to undo.');
  const latest = (await BodyMeasurementModel.findOne({ userId }).sort({ date: -1 }).select('weightKg').lean<{ weightKg: number }>())?.weightKg ?? goal.weightKg;
  await writeTarget(userId, goal, last.from, 'undo', `Went back to ${last.from} kcal.`, today, latest);
}

/** Called when the person saves targets themselves: counts as a change (starts the pause) and is logged. */
export async function noteManualChange(userId: string, from: number | null, to: number) {
  const today = await localToday(userId);
  const doc = (await NutritionGoalModel.findById(userId).select('adaptive').lean()) as Pick<GoalDoc, 'adaptive'> | null;
  const history = [...(doc?.adaptive?.history ?? []), { date: today, from: from ?? to, to, kind: 'manual', note: 'You changed your targets.' }].slice(-HISTORY_CAP);
  await NutritionGoalModel.updateOne({ _id: userId }, { $set: { 'adaptive.lastAdjustedDate': today, 'adaptive.history': history }, $unset: { 'adaptive.snoozeUntil': 1 } });
}

export type { NutritionGoals };
