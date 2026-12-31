/** Supporting facts for the Home dashboard. Pure: everything is computed from logged data passed in. */
import type { TodayCoachNote, TodayRecord, TodayWeekDay } from '../types/today.ts';
import type { WorkoutSession } from '../types/repwise.ts';
import type { ProgressionRecommendation } from './progressionEngine.ts';
import type { TodayPlan } from './todayEngine.ts';
import { addDays, dayDiff, localDate, weekStartYmd, weekdayAbbr } from './tz.ts';

export interface MinutesRow { date: string; durationSec: number }

export function weekDays(input: { today: string; tz: string; sessions: Array<Pick<WorkoutSession, 'completedAt' | 'durationSec'>>; cardio: MinutesRow[]; mobility: MinutesRow[]; plans: TodayPlan[] }): TodayWeekDay[] {
  const start = weekStartYmd(input.today);
  const mins = (rows: MinutesRow[], d: string) => Math.round(rows.filter((r) => r.date === d).reduce((a, r) => a + r.durationSec, 0) / 60);
  const lifts = input.sessions.map((s) => ({ date: localDate(s.completedAt, input.tz), durationSec: s.durationSec }));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const weekday = weekdayAbbr(date);
    const planned = input.plans.find((p) => p.exerciseCount > 0 && p.scheduledDays.includes(weekday) && (!p.createdDate || date >= p.createdDate));
    return {
      date, weekday, isToday: date === input.today, workouts: lifts.filter((l) => l.date === date).length,
      trainingMin: mins(lifts, date), cardioMin: mins(input.cardio, date), mobilityMin: mins(input.mobility, date), planned: planned?.title ?? null,
    };
  });
}

export function upcomingPlans(plans: TodayPlan[], today: string, limit = 3) {
  const out: Array<{ date: string; weekday: string; planId: string; title: string; durationMin: number; exerciseCount: number }> = [];
  for (let i = 1; i <= 7 && out.length < limit; i++) {
    const date = addDays(today, i);
    const weekday = weekdayAbbr(date);
    for (const p of plans) {
      if (out.length < limit && p.exerciseCount > 0 && p.scheduledDays.includes(weekday)) out.push({ date, weekday, planId: p.id, title: p.title, durationMin: p.durationMin, exerciseCount: p.exerciseCount });
    }
  }
  return out;
}

/** Newest first. The first time an exercise is logged sets a baseline, it is not a record. */
export function recentRecords(sessions: Array<Pick<WorkoutSession, 'completedAt' | 'newPRs'>>, today: string, tz: string, days = 30, limit = 4): TodayRecord[] {
  const best = new Map<string, number>();
  const out: TodayRecord[] = [];
  for (const s of [...sessions].sort((a, b) => a.completedAt.localeCompare(b.completedAt))) {
    for (const pr of s.newPRs ?? []) {
      const before = best.get(pr.exerciseId);
      if (before !== undefined && pr.estimated1RM > before && dayDiff(localDate(s.completedAt, tz), today) < days) {
        out.push({ exerciseId: pr.exerciseId, exerciseName: pr.exerciseName, weightKg: pr.weightKg, reps: pr.reps, estimated1RM: pr.estimated1RM, previousE1RM: before, achievedAt: s.completedAt });
      }
      best.set(pr.exerciseId, Math.max(before ?? 0, pr.estimated1RM));
    }
  }
  // One row per exercise: its latest record.
  const seen = new Set<string>();
  return out.reverse().filter((r) => !seen.has(r.exerciseId) && seen.add(r.exerciseId)).slice(0, limit);
}

/**
 * One insight, chosen from the progression engine's own output (never invented): a stalled lift first (Pro, as elsewhere),
 * then a lift ready to go up, then reps to build, then one to ease off. Lifts in today's workout win ties.
 */
export function coachNote(recs: ProgressionRecommendation[], opts: { todayExerciseIds: string[]; isPro: boolean }): TodayCoachNote | null {
  const today = new Set(opts.todayExerciseIds);
  const usable = recs.filter((r) => r.exerciseName && r.reasons.length > 0 && r.action !== 'insufficient_data' && r.confidence !== 'low');
  const pick = (f: (r: ProgressionRecommendation) => boolean) => usable.filter(f).sort((a, b) => Number(today.has(b.exerciseId)) - Number(today.has(a.exerciseId)))[0];
  const make = (kind: TodayCoachNote['kind'], r: ProgressionRecommendation, title: string, ask: string): TodayCoachNote => ({ kind, title, body: r.reasons[0], exerciseId: r.exerciseId, ask });

  const stalled = opts.isPro ? pick((r) => r.stalled) : undefined;
  if (stalled) return make('stalled', stalled, `${stalled.exerciseName} has stalled`, `My ${stalled.exerciseName} has stalled. Looking at my recent sessions, what should I change?`);
  const up = pick((r) => r.action === 'increase_weight' && r.nextWeightKg !== null);
  if (up) return make('increase', up, `Ready for ${up.nextWeightKg} kg on ${up.exerciseName}`, `You suggest ${up.nextWeightKg} kg for ${up.exerciseName} next time. Why, and what if it feels too heavy?`);
  const reps = pick((r) => r.action === 'increase_reps' && r.targetReps !== null);
  if (reps) return make('reps', reps, `Aim for ${reps.targetReps} reps on ${reps.exerciseName}`, `How do I get to ${reps.targetReps} reps on ${reps.exerciseName}?`);
  const ease = pick((r) => r.action === 'reduce');
  if (ease) return make('ease', ease, `Ease off ${ease.exerciseName} a little`, `Why should I reduce the weight on ${ease.exerciseName}?`);
  // Nothing to change yet: say so, with the engine's reason, instead of implying there is no data.
  const hold = recs.filter((r) => r.exerciseName && r.reasons.length > 0 && (r.action === 'hold' || r.action === 'repeat' || r.action === 'increase_reps'))
    .sort((a, b) => Number(today.has(b.exerciseId)) - Number(today.has(a.exerciseId)))[0];
  if (hold) return make('hold', hold, hold.nextWeightKg ? `Stay at ${hold.nextWeightKg} kg on ${hold.exerciseName}` : `Keep ${hold.exerciseName} as it is`, `When should I move up on ${hold.exerciseName}?`);
  return null;
}
