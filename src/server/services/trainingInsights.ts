/** Loads one person's logs, runs the Phase 2 engines and applies the plan rules. Everything here is calculated, nothing is generated. */
import { resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';
import type { Exercise, User } from '../../types/repwise.ts';
import { equipmentTags, userEquipmentTags } from '../../utils/exerciseFilters.ts';
import { buildMuscleInsights, exercisesForGroup, INSIGHT_WEEKS, type MuscleInsight, type MuscleInsightsResult } from '../../utils/muscleInsights.ts';
import type { ResolveMuscles, VolumeSession } from '../../utils/muscleVolume.ts';
import { classifyLoad, muscleLoadFromSessions } from '../../utils/recoveryEngine.ts';
import { buildScheduleFit, type ScheduleFit } from '../../utils/scheduleFit.ts';
import { buildLiftTrends, withoutPlateau, type LiftTrend } from '../../utils/strengthTrends.ts';
import { coachSuggestions, type CoachSuggestion } from '../../utils/coachSuggestions.ts';
import { dayDiff, localDate, weekdayAbbr } from '../../utils/tz.ts';
import { ExercisePrefsModel, NutritionGoalModel } from '../models/index.ts';
import { computeProgression, loadTrainingContext, localToday, substitutionsFor, type TrainingContext } from './adaptiveTraining.ts';
import { userTimezone } from './notifications.ts';

export const PRO_LOCKED_INSIGHTS = ['volume_flags', 'muscle_trends', 'exercise_ideas', 'strength_history', 'plateaus', 'milestones'] as const;
export const FREE_LIFTS = 3;
export const INSIGHT_METHOD =
  'Sets are counted the same way as on the muscle map: a completed working set counts fully for main muscles and half for assisting ones, averaged over up to four weeks. ' +
  'The levels (under 5, 5 to 9, 10 or more sets a week) are the ones compared in a 2016 review of volume and muscle growth by Schoenfeld and colleagues; above 20 is the high-volume group in a 2022 review by Baz-Valle and colleagues. ' +
  'They describe averages across studies, not a personal prescription, and your body may respond differently.';

interface Idea { exerciseId: string; name: string; equipment: string }
export type ShapedMuscle = Partial<MuscleInsight> & Pick<MuscleInsight, 'muscle' | 'weeklyAvg' | 'last7' | 'band'> & { load?: 'low' | 'moderate' | 'high'; ideas?: Idea[] };
export interface TrainingInsights {
  date: string;
  muscles: MuscleInsightsResult;
  loads: Map<string, 'low' | 'moderate' | 'high'>;
  ideas: Map<string, Idea[]>;
  lifts: LiftTrend[];
  schedule: (ScheduleFit & { planId: string | null; planTitle: string | null }) | null;
}

export async function computeTrainingInsights(user: User, isPro: boolean, given?: { ctx: TrainingContext; today: string; tz: string }): Promise<TrainingInsights> {
  const [ctx, today, tz, prefs] = await Promise.all([
    given?.ctx ?? loadTrainingContext(user.id),
    given?.today ?? localToday(user.id),
    given?.tz ?? userTimezone(user.id),
    ExercisePrefsModel.findById(user.id).select('favorites').lean<{ favorites?: string[] }>(),
  ]);
  const byId = new Map(ctx.exercises.map((e) => [e.id, e]));
  const resolveMuscles: ResolveMuscles = (id, hint) => {
    const ex = byId.get(id);
    return resolveExerciseMuscles({ id, muscleGroup: ex?.muscleGroup ?? hint.muscleGroup, secondaryMuscles: ex?.secondaryMuscles ?? [], muscles: ex?.muscles });
  };
  const muscles = buildMuscleInsights({ sessions: ctx.sessions as unknown as VolumeSession[], resolveMuscles, today, timezone: tz, focus: user.profile.targetMuscles });

  const owned = userEquipmentTags(user.profile.availableEquipment ?? []);
  const canDo = (e: Exercise) => user.profile.location !== 'Home' || equipmentTags(e.equipment).every((t) => owned.has(t));
  const ideas = new Map(muscles.muscles.filter((m) => m.flag === 'under').map((m) => [m.muscle as string, exercisesForGroup(m.muscle, ctx.exercises, { canDo, favorites: prefs?.favorites, isPro })]));
  const loads = new Map(muscleLoadFromSessions(ctx.sessions, ctx.exercises, today).map((m) => [String(m.muscle), classifyLoad(m.recentHardSets, m.avgRpe)]));

  const weekly = new Map(muscles.muscles.map((m) => [m.muscle as string, m.weeklyAvg]));
  const lifts = buildLiftTrends({
    sessions: ctx.sessions, recommendations: computeProgression(user, ctx, today).recommendations, today, unit: user.profile.units?.weight,
    context: (id) => {
      const ex = byId.get(id);
      const sub = substitutionsFor(ex, ctx.exercises, user)[0];
      return { muscle: ex?.muscleGroup, weeklySets: ex ? weekly.get(ex.muscleGroup) ?? null : null, swap: sub ? { exerciseId: sub.exerciseId, name: sub.name } : null };
    },
  });

  const scheduled = ctx.plans.filter((p) => p.scheduledDays?.length);
  const fit = buildScheduleFit({
    trainingDays: ctx.sessions.map((s) => localDate(s.completedAt, tz)),
    plannedDays: [...new Set(scheduled.flatMap((p) => p.scheduledDays))],
    planCreated: scheduled.map((p) => (p.createdAt ? localDate(p.createdAt, tz) : '')).filter(Boolean).sort().at(-1),
    today,
  });
  // The days can only be changed in one tap when a single plan owns them; several plans need the person to decide.
  const one = scheduled.length === 1 ? scheduled[0] : null;
  return { date: today, muscles, loads, ideas, lifts, schedule: fit ? { ...fit, planId: one?.id ?? null, planTitle: one?.title ?? null } : null };
}

/** Free: weekly sets and level per muscle, three lifts with their change, and the schedule check. Pro: flags, trends, ideas, history, plateaus. */
export function shapeInsights(i: TrainingInsights, isPro: boolean) {
  const muscles: ShapedMuscle[] = i.muscles.muscles.map((m) =>
    isPro ? { ...m, ...(i.loads.has(m.muscle) ? { load: i.loads.get(m.muscle) } : {}), ...(i.ideas.get(m.muscle)?.length ? { ideas: i.ideas.get(m.muscle) } : {}) } : { muscle: m.muscle, weeklyAvg: m.weeklyAvg, last7: m.last7, band: m.band });
  const lifts = isPro
    ? i.lifts
    : i.lifts.map(withoutPlateau).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name)).slice(0, FREE_LIFTS).map((t) => ({ ...t, points: [], milestone: null }));
  return {
    plan: isPro ? 'pro' : 'free',
    date: i.date,
    muscles: { status: i.muscles.status, reason: i.muscles.reason, weeks: i.muscles.weeks, historyWeeks: INSIGHT_WEEKS, items: muscles, attention: isPro ? i.muscles.attention : [] },
    strength: { lifts, total: i.lifts.length },
    schedule: i.schedule,
    method: INSIGHT_METHOD,
    proLocked: isPro ? [] : [...PRO_LOCKED_INSIGHTS],
  };
}

export async function suggestionsFor(user: User, isPro: boolean, screen?: string): Promise<CoachSuggestion[]> {
  const [ctx, today, tz, goal] = await Promise.all([loadTrainingContext(user.id), localToday(user.id), userTimezone(user.id), isPro ? NutritionGoalModel.exists({ _id: user.id }) : null]);
  const i = await computeTrainingInsights(user, isPro, { ctx, today, tz });
  const last = [...ctx.sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  const lastDay = last ? localDate(last.completedAt, tz) : null;
  return coachSuggestions({
    screen, isPro, schedule: i.schedule,
    lifts: isPro ? i.lifts : i.lifts.map(withoutPlateau),
    muscles: isPro ? i.muscles.attention.flatMap((g) => i.muscles.muscles.find((m) => m.muscle === g) ?? []) : [],
    lastWorkout: last && lastDay ? { title: last.title, weekday: weekdayAbbr(lastDay), daysAgo: Math.max(0, dayDiff(lastDay, today)) } : null,
    hasNutritionGoal: Boolean(goal),
  });
}
