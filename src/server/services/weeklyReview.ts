/** Gathers one week of a person's real logs and runs the deterministic review. */
import type { User } from '../../types/repwise.ts';
import { summariseFeedback } from '../../utils/feedback.ts';
import { addDays, localParts, weekStartYmd } from '../../utils/tz.ts';
import { buildWeeklyReview, reviewToText } from '../../utils/weeklyReview.ts';
import type { ReviewSession, WeeklyReview } from '../../utils/weeklyReview.ts';
import { weeklyHardSets } from '../../utils/progressionEngine.ts';
import { CardioSessionModel, RecoveryLogModel, WorkoutFeedbackModel } from '../models/index.ts';
import { getPreferences } from './notifications.ts';
import { computeProgression, loadTrainingContext } from './adaptiveTraining.ts';

export const MAX_REVIEW_WEEKS_BACK = 52;

export interface WeeklyReviewResult {
  review: WeeklyReview;
  /** Plain text of the review, used for the optional AI wording and the AI Coach. */
  text: string;
  previousWeekStart: string;
  nextWeekStart: string | null;
}

/** Monday of the week containing `anyDate` (YYYY-MM-DD), limited to the last year and never in the future. */
export function resolveWeekStart(anyDate: unknown, today: string): string | null {
  const thisMonday = weekStartYmd(today);
  if (anyDate === undefined || anyDate === '' || anyDate === 'current') return thisMonday;
  if (anyDate === 'last') return addDays(thisMonday, -7);
  // The round trip rejects dates that do not exist (2026-02-31), which Date.parse would quietly roll into March.
  if (typeof anyDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(anyDate) || new Date(`${anyDate}T00:00:00Z`).toISOString().slice(0, 10) !== anyDate) return null;
  const monday = weekStartYmd(anyDate);
  if (monday > thisMonday || monday < addDays(thisMonday, -7 * MAX_REVIEW_WEEKS_BACK)) return null;
  return monday;
}

export async function computeWeeklyReview(user: User, weekStart: string, now = new Date()): Promise<WeeklyReviewResult> {
  const prefs = await getPreferences(user.id);
  const tz = prefs.timezone;
  const today = localParts(now, tz).date;
  const weekEnd = addDays(weekStart, 6);
  const prevStart = addDays(weekStart, -7);
  const ctx = await loadTrainingContext(user.id);

  const local = (iso: string) => localParts(iso, tz).date;
  const toReview = (s: (typeof ctx.sessions)[number]): ReviewSession => ({ date: local(s.completedAt), totalSets: s.totalSets, totalVolumeKg: s.totalVolumeKg, prNames: (s.newPRs ?? []).map((p) => p.exerciseName) });
  const inWeek = ctx.sessions.filter((s) => { const d = local(s.completedAt); return d >= weekStart && d <= weekEnd; });
  const inPrev = ctx.sessions.filter((s) => { const d = local(s.completedAt); return d >= prevStart && d < weekStart; });

  const [cardio, feedbackRows, checkIns] = await Promise.all([
    CardioSessionModel.find({ userId: user.id, date: { $gte: weekStart, $lte: weekEnd } }).select('date durationSec distanceKm').lean(),
    WorkoutFeedbackModel.find({ userId: user.id, sessionId: { $in: inWeek.map((s) => s.id) } }).select('effort painAreas').lean(),
    RecoveryLogModel.find({ userId: user.id, date: { $gte: weekStart, $lte: weekEnd } }).select('fatigue soreness').lean(),
  ]);

  // Hard sets use the person's local day, so a late-evening session is never counted on the wrong side of a week boundary.
  const hard = weeklyHardSets(inWeek.map((s) => ({ ...s, completedAt: `${local(s.completedAt)}T12:00:00.000Z` })), ctx.exercises, { today: weekEnd, windowDays: 7 });

  // Recommendations describe "now", so they only inform the current or just-finished week.
  let progression = { ready: 0, stalled: 0, deload: 0 };
  if (weekEnd >= addDays(today, -7)) {
    const plan = computeProgression(user, ctx, today);
    progression = {
      ready: plan.recommendations.filter((r) => r.action === 'increase_weight' || r.action === 'increase_reps').length,
      deload: plan.recommendations.filter((r) => r.action === 'deload').length,
      stalled: plan.stalledLifts.length,
    };
  }

  const review = buildWeeklyReview({
    weekStart, weekEnd, today,
    targetDays: user.profile.daysPerWeek,
    targetMuscles: user.profile.targetMuscles ?? [],
    sessions: inWeek.map(toReview),
    previousSessions: inPrev.map(toReview),
    cardio: cardio.map((c) => ({ date: c.date, durationSec: c.durationSec, distanceKm: c.distanceKm ?? undefined })),
    hardSets: hard.byMuscle.map((m) => ({ muscle: m.muscle, hardSets: m.hardSets })),
    feedback: summariseFeedback(feedbackRows.map((f) => ({ effort: f.effort, painAreas: (f.painAreas ?? []) as any }))),
    checkIns: checkIns.map((c: any) => ({ fatigue: c.fatigue, severeSoreness: Object.values(c.soreness ?? {}).filter((v) => v === 3).length })),
    progression,
  });
  const thisMonday = weekStartYmd(today);
  return { review, text: reviewToText(review), previousWeekStart: prevStart, nextWeekStart: weekStart < thisMonday ? addDays(weekStart, 7) : null };
}
