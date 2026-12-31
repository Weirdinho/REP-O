/** GET /recovery/overview: joins saved workouts and check-ins, then applies the plan rules. */
import { planLimits } from './entitlements.ts';
import type { User } from '../../types/repwise.ts';
import { effectiveRpe, hardSetStatus, isCountableSet } from '../../utils/progressionEngine.ts';
import { muscleLoadFromSessions, readinessFromSessions } from '../../utils/recoveryEngine.ts';
import { dayRows, fatigueSigns, muscleRecovery, restAdvice, weekRows } from '../../utils/recoveryOverview.ts';
import { addDays, localDate, weekdayAbbr } from '../../utils/tz.ts';
import { RecoveryLogModel } from '../models/index.ts';
import { loadTrainingContext, localToday, plannedMusclesForDay, toCheckIn } from './adaptiveTraining.ts';
import { userTimezone } from './notifications.ts';

export const PRO_LOCKED_RECOVERY = ['muscle_recovery', 'history', 'weekly_trends'] as const;
export const RECOVERY_METHOD =
  'Sets, training days and effort are counted from your saved workouts. Tiredness, soreness and sleep are what you entered. ' +
  'Muscle recovery is an estimate: it assumes about 1 day after a few hard sets, 2 days after a normal session and 3 days after a big or very hard one, in line with the common advice to leave 48 to 72 hours between hard sessions for a muscle. ' +
  'People recover at different speeds, so trust how you feel over this page. It is not a medical assessment.';
const HISTORY_DAYS = 84;
const FREE_DAYS = planLimits.recoveryDays;

export async function recoveryOverview(user: User, isPro: boolean) {
  const [ctx, today, tz] = await Promise.all([loadTrainingContext(user.id), localToday(user.id), userTimezone(user.id)]);
  const from = addDays(today, -(HISTORY_DAYS - 1));
  const checkIns = (await RecoveryLogModel.find({ userId: user.id, date: { $gte: from, $lte: today } }).sort({ date: 1 }).limit(200).lean()).map(toCheckIn);
  const byDay = new Map(checkIns.map((c) => [c.date, c]));
  const todayCheckIn = byDay.get(today) ?? null;

  const sessions = ctx.sessions.map((s) => ({ s, date: localDate(s.completedAt, tz) })).filter((x) => x.date >= from && x.date <= today);
  const sets = sessions.flatMap(({ s, date }) => (s.kind === 'circuit' ? [] : s.exercises.flatMap((e) => e.sets
    .map((x) => ({ weightKg: x.weightKg, reps: x.reps, rpe: x.rpe, rir: x.rir, setType: x.type, completed: x.completed }))
    .filter(isCountableSet)
    .map((h) => ({ date, hard: hardSetStatus(h) !== 'easy', rpe: effectiveRpe(h) })))));
  const rows = dayRows({ from, to: today, sets, trainedDays: sessions.map((x) => x.date), checkIns });

  const planned = plannedMusclesForDay(ctx.plans, ctx.exercises, today);
  const readiness = readinessFromSessions({ today, sessions: ctx.sessions, exercises: ctx.exercises, checkIn: todayCheckIn, plannedMuscles: planned });
  const signs = fatigueSigns(rows, today);
  const scheduledToday = ctx.plans.some((p) => p.scheduledDays?.includes(weekdayAbbr(today)));
  // Soreness from yesterday still counts until today's check-in replaces it.
  const soreness = (todayCheckIn ?? byDay.get(addDays(today, -1)))?.soreness ?? null;
  return {
    plan: isPro ? 'pro' : 'free',
    date: today,
    checkedIn: Boolean(todayCheckIn),
    advice: restAdvice(signs, readiness, scheduledToday),
    signs,
    muscles: isPro ? muscleRecovery(muscleLoadFromSessions(ctx.sessions, ctx.exercises, today), soreness) : [],
    days: rows.slice(isPro ? -28 : -FREE_DAYS),
    weeks: isPro ? weekRows(rows, today, 12) : [],
    totals: { checkIns: checkIns.length, trainingDays: rows.filter((r) => r.trained).length, historyDays: isPro ? HISTORY_DAYS : FREE_DAYS },
    method: RECOVERY_METHOD,
    proLocked: isPro ? [] : [...PRO_LOCKED_RECOVERY],
  };
}
export type RecoveryOverview = Awaited<ReturnType<typeof recoveryOverview>>;
