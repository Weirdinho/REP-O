/** Builds the "Today" payload: one decision plus the supporting facts, all from the person's own data. */
import type { NutritionGoals } from '../../types/nutrition.ts';
import type { User, WorkoutPlan, WorkoutSession } from '../../types/repwise.ts';
import { sumMacros } from '../../utils/nutritionMath.ts';
import { weekRule, programmeStatus } from '../../utils/programme.ts';
import { decideToday, type TodayPlan, type TodayProgramme, type TodaySession } from '../../utils/todayEngine.ts';
import { localDate, addDays } from '../../utils/tz.ts';
import { entryOut } from '../controllers/nutritionController.ts';
import { FoodEntryModel, NutritionGoalModel, ProgrammeModel } from '../models/index.ts';
import { computeReadiness, loadTrainingContext, localToday, type TrainingContext } from './adaptiveTraining.ts';
import { buildSummary } from './gamification.ts';
import { userTimezone } from './notifications.ts';

export const RECENT_DAYS = 14;

export function planForToday(plan: WorkoutPlan, ctx: Pick<TrainingContext, 'exercises'>, tz = 'UTC'): TodayPlan {
  const byId = new Map(ctx.exercises.map((e) => [e.id, e]));
  const muscles = new Set<string>();
  for (const pe of plan.exercises) {
    const g = byId.get(pe.exerciseId)?.muscleGroup;
    if (g && g !== 'Full Body') muscles.add(g);
    else if (!g) for (const m of pe.targetMuscles ?? []) if (m !== 'Full Body') muscles.add(m);
  }
  return { id: plan.id, title: plan.title, scheduledDays: plan.scheduledDays ?? [], exerciseCount: plan.exercises.length, durationMin: plan.durationMin, muscles: [...muscles], kind: plan.kind, ...(plan.createdAt ? { createdDate: localDate(plan.createdAt, tz) } : {}) };
}

export function sessionsForToday(sessions: WorkoutSession[], tz: string, today: string): TodaySession[] {
  const since = addDays(today, -RECENT_DAYS);
  return sessions
    .map((s) => ({ planId: s.planId, title: s.title, localDate: localDate(s.completedAt, tz) }))
    .filter((s) => s.localDate >= since && s.localDate <= today);
}

async function programmeFor(userId: string, today: string): Promise<TodayProgramme | null> {
  const row: any = await ProgrammeModel.findOne({ userId, status: 'active' }).lean();
  if (!row) return null;
  const st = programmeStatus(row.startDate, today, row.weeks);
  if (st.state !== 'active' || !st.week) return null;
  const rule = weekRule(st.week);
  return { planId: String(row.planId), week: st.week, phase: rule.phase, label: rule.label, guidance: rule.guidance };
}

async function nutritionFor(userId: string, today: string) {
  const goal: any = await NutritionGoalModel.findById(userId).lean();
  if (!goal) return null;
  const docs = await FoodEntryModel.find({ userId, date: today }).limit(500);
  const entries = docs.map(entryOut);
  const t = sumMacros(entries);
  const g = goal as NutritionGoals;
  return {
    calorieTarget: g.calorieTarget, consumedKcal: Math.round(t.kcal), remainingKcal: Math.round(g.calorieTarget - t.kcal),
    proteinG: g.proteinG, consumedProteinG: Math.round(t.proteinG), entriesToday: entries.length,
  };
}

export async function buildToday(user: User) {
  const today = await localToday(user.id);
  const tz = await userTimezone(user.id);
  const ctx = await loadTrainingContext(user.id);
  const [readiness, programme] = await Promise.all([computeReadiness(user, today).catch(() => null), programmeFor(user.id, today)]);
  const plans = ctx.plans.map((p) => planForToday(p, ctx, tz));
  const sessions = sessionsForToday(ctx.sessions, tz, today);
  const decision = decideToday({
    today, profileComplete: !!user.profile?.onboardingCompleted, targetDaysPerWeek: user.profile?.daysPerWeek ?? 3,
    plans, sessions, programme,
    readiness: readiness ? { status: readiness.status, guidance: readiness.guidance, reasons: readiness.reasons, suggestedMuscles: readiness.suggestedMuscles } : null,
  });
  const recent = [...ctx.sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 3)
    .map((s) => ({ id: s.id, title: s.title, completedAt: s.completedAt, durationSec: s.durationSec, totalSets: s.totalSets, totalVolumeKg: s.totalVolumeKg }));
  const [nutrition, summary] = await Promise.all([
    nutritionFor(user.id, today).catch(() => null),
    buildSummary(user.id, tz).catch(() => null),
  ]);
  return {
    date: today,
    decision,
    readiness: readiness ? { status: readiness.status, guidance: readiness.guidance } : null,
    programme: programme ? { week: programme.week, phase: programme.phase, label: programme.label } : null,
    recent,
    nutrition,
    milestones: summary ? { level: summary.level, upcoming: summary.upcoming.slice(0, 2) } : null,
  };
}
