/** Gathers the data for the AI Coach's training context (see utils/coachContext.ts for what is and is not included). */
import type { User } from '../../types/repwise.ts';
import { summariseFeedback } from '../../utils/feedback.ts';
import { buildCoachContext } from '../../utils/coachContext.ts';
import type { CoachExerciseHistory } from '../../utils/coachContext.ts';
import { readinessFromSessions } from '../../utils/recoveryEngine.ts';
import { buildProgressionPlan, isWorkingSet, weeklyHardSets, historyFor } from '../../utils/progressionEngine.ts';
import { addDays, localParts, weekStartYmd } from '../../utils/tz.ts';
import { CardioSessionModel, RecoveryLogModel, WorkoutFeedbackModel } from '../models/index.ts';
import { listExercises, listRecentSessions, listUserPlans } from '../repository.ts';
import { pickActivePlan, plannedMusclesForDay, toCheckIn } from './adaptiveTraining.ts';
import { computeTrainingInsights } from './trainingInsights.ts';
import { withoutPlateau } from '../../utils/strengthTrends.ts';
import { getPreferences } from './notifications.ts';
import { computeWeeklyReview } from './weeklyReview.ts';

const HISTORY_DAYS = 120;
const FEEDBACK_DAYS = 14;
const CARDIO_DAYS = 14;

export async function buildCoachTrainingContext(user: User, isPro: boolean, now = new Date()): Promise<string> {
  const tz = (await getPreferences(user.id)).timezone;
  const today = localParts(now, tz).date;
  const [sessions, exercises, plans] = await Promise.all([listRecentSessions(user.id, HISTORY_DAYS, 200, now), listExercises(), listUserPlans(user.id)]);
  const active = pickActivePlan(plans, sessions);
  const plan = buildProgressionPlan(sessions, exercises, user.profile, { today, plan: active });

  // Best working set per exercise in its last three sessions, for the exercises trained most recently.
  const recentIds: string[] = [];
  const names = new Map<string, string>();
  for (const s of sessions) {
    if (s.kind === 'circuit') continue;
    for (const le of s.exercises) {
      if (!names.has(le.exerciseId)) { names.set(le.exerciseId, le.exerciseName); recentIds.push(le.exerciseId); }
    }
  }
  const history: CoachExerciseHistory[] = recentIds.slice(0, 6).map((id) => ({
    name: names.get(id)!,
    sessions: historyFor(sessions, id).slice(0, 3).map((h) => {
      const working = h.sets.filter((x) => isWorkingSet(x) && x.reps > 0);
      const top = [...working].sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0) || b.reps - a.reps)[0];
      return { date: String((h as any).date ?? '').slice(0, 10), topSetKg: top && (top.weightKg ?? 0) > 0 ? top.weightKg! : null, topSetReps: top?.reps ?? 0, workingSets: working.length };
    }).filter((s) => s.workingSets > 0),
  })).filter((h) => h.sessions.length);

  const since = addDays(today, -(CARDIO_DAYS - 1));
  const feedbackSince = new Date(now.getTime() - FEEDBACK_DAYS * 86_400_000);
  const [cardio, feedbackRows, log] = await Promise.all([
    CardioSessionModel.find({ userId: user.id, date: { $gte: since, $lte: today } }).sort({ date: -1 }).select('date durationSec distanceKm').lean(),
    WorkoutFeedbackModel.find({ userId: user.id, sessionAt: { $gte: feedbackSince } }).select('effort painAreas').lean(),
    RecoveryLogModel.findOne({ userId: user.id, date: today }).lean(),
  ]);

  const readiness = readinessFromSessions({ today, sessions, exercises, checkIn: log ? toCheckIn(log) : null, plannedMuscles: plannedMusclesForDay(plans, exercises, today) });

  // The most recent completed week's review (deterministic text), Pro only.
  let weeklyReviewText: string | null = null;
  if (isPro) {
    const last = await computeWeeklyReview(user, addDays(weekStartYmd(today), -7), now);
    weeklyReviewText = last.review.hasData ? last.text : null;
  }

  const ti = await computeTrainingInsights(user, isPro, { ctx: { sessions, exercises, plans, activePlan: active }, today, tz });

  return buildCoachContext({
    lifts: (isPro ? ti.lifts : ti.lifts.map(withoutPlateau)).filter((l) => l.status !== 'new').slice(0, isPro ? 6 : 3)
      .map((l) => ({ name: l.name, note: l.note, best: `${l.best} ${l.unit === 'kg' ? 'kg estimated 1RM' : 'reps'} on ${l.bestDate}`, options: l.options.map((o) => o.title) })),
    muscleNotes: isPro ? ti.muscles.muscles.filter((m) => m.flag).slice(0, 5).map((m) => `${m.muscle}: ${m.note}`) : [],
    scheduleNote: ti.schedule?.suggestion?.reason ?? null,
    isPro,
    programme: active ? { title: active.title, scheduledDays: active.scheduledDays, exercises: active.exercises.map((e) => ({ name: e.exerciseName, sets: e.sets, reps: e.reps })) } : null,
    history,
    recommendations: plan.recommendations.map((r) => ({ name: r.exerciseName ?? r.exerciseId, action: r.action, nextWeightKg: r.nextWeightKg, targetReps: r.targetReps, confidence: r.confidence, stalled: r.stalled })),
    weeklyHardSets: weeklyHardSets(sessions, exercises, { today, windowDays: 7 }).byMuscle.map((m) => ({ muscle: m.muscle, hardSets: m.hardSets })),
    readiness: { status: readiness.status, guidance: readiness.guidance, reasons: readiness.reasons, perMuscle: readiness.perMuscle },
    cardio: { days: CARDIO_DAYS, sessions: cardio.length, minutes: Math.round(cardio.reduce((a, c) => a + c.durationSec, 0) / 60), km: Math.round(cardio.reduce((a, c) => a + (c.distanceKm ?? 0), 0) * 10) / 10, lastDate: cardio[0]?.date ?? null },
    feedback: { days: FEEDBACK_DAYS, summary: summariseFeedback(feedbackRows.map((f) => ({ effort: f.effort, painAreas: (f.painAreas ?? []) as any }))) },
    weeklyReviewText,
  });
}
