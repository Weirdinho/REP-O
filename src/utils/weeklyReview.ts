/**
 * Weekly training review. Pure and deterministic: the same logs always give the same review. Every statement is
 * a rule applied to the person's own numbers; an AI model may later reword it (Pro) but never changes it.
 */
import type { FeedbackSummary } from './feedback.ts';

export const REVIEW_METHOD =
  'Compares this week with your plan and with last week, using only what you logged. Hard sets are counted per muscle (primary muscle 1, secondary 0.5; warm-ups excluded). Under 5 hard sets in a week for a muscle you chose to target is flagged as low, more than 20 as high. These are rules of thumb for general training, not a prescription.';

export const LOW_HARD_SETS = 5;
export const HIGH_HARD_SETS = 21;
export const BIG_JUMP_PCT = 30;

export interface ReviewSession { date: string; totalSets: number; totalVolumeKg: number; prNames: string[] }
export interface ReviewCardio { date: string; durationSec: number; distanceKm?: number }

export interface ReviewInput {
  weekStart: string; // Monday
  weekEnd: string; // Sunday
  /** The person's local date today; the week is complete once it is after weekEnd. */
  today: string;
  targetDays: number;
  targetMuscles: string[];
  sessions: ReviewSession[];
  previousSessions: ReviewSession[];
  cardio: ReviewCardio[];
  hardSets: Array<{ muscle: string; hardSets: number }>;
  feedback: FeedbackSummary;
  /** Daily recovery check-ins this week. */
  checkIns: Array<{ fatigue: number; severeSoreness: number }>;
  progression: { ready: number; stalled: number; deload: number };
}

export interface FocusItem { id: string; text: string }
export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  complete: boolean;
  hasData: boolean;
  consistency: { workouts: number; target: number; activeDays: number; metTarget: boolean };
  volume: { sets: number; volumeKg: number; previousSets: number; previousVolumeKg: number; setsChangePct: number | null };
  cardio: { sessions: number; minutes: number; km: number };
  muscles: Array<{ muscle: string; hardSets: number; status: 'low' | 'on_track' | 'high' }>;
  personalRecords: string[];
  feedback: FeedbackSummary;
  recovery: { checkIns: number; avgFatigue: number | null; severeSorenessDays: number };
  highlights: string[];
  focus: FocusItem[];
  dataNotes: string[];
  method: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildWeeklyReview(i: ReviewInput): WeeklyReview {
  const workouts = i.sessions.length;
  const days = new Set([...i.sessions.map((s) => s.date), ...i.cardio.map((c) => c.date)]);
  const sets = i.sessions.reduce((a, s) => a + s.totalSets, 0);
  const volumeKg = Math.round(i.sessions.reduce((a, s) => a + s.totalVolumeKg, 0));
  const prevSets = i.previousSessions.reduce((a, s) => a + s.totalSets, 0);
  const prevVol = Math.round(i.previousSessions.reduce((a, s) => a + s.totalVolumeKg, 0));
  const setsChangePct = prevSets > 0 ? Math.round(((sets - prevSets) / prevSets) * 100) : null;
  const cardioMin = Math.round(i.cardio.reduce((a, c) => a + c.durationSec, 0) / 60);
  const cardioKm = r1(i.cardio.reduce((a, c) => a + (c.distanceKm ?? 0), 0));
  const target = Math.max(1, i.targetDays || 3);
  const targeted = new Set(i.targetMuscles);
  const hardByMuscle = new Map(i.hardSets.map((h) => [h.muscle, h.hardSets]));

  const muscleNames = new Set<string>([...hardByMuscle.keys(), ...targeted]);
  const muscles = [...muscleNames]
    .map((muscle) => {
      const hs = r1(hardByMuscle.get(muscle) ?? 0);
      const status: 'low' | 'on_track' | 'high' = hs >= HIGH_HARD_SETS ? 'high' : targeted.has(muscle) && hs < LOW_HARD_SETS ? 'low' : 'on_track';
      return { muscle, hardSets: hs, status };
    })
    .filter((m) => m.hardSets > 0 || m.status === 'low')
    .sort((a, b) => b.hardSets - a.hardSets || a.muscle.localeCompare(b.muscle));

  const prs = [...new Set(i.sessions.flatMap((s) => s.prNames))];
  const fatigueVals = i.checkIns.map((c) => c.fatigue);
  const recovery = {
    checkIns: i.checkIns.length,
    avgFatigue: fatigueVals.length ? r1(fatigueVals.reduce((a, b) => a + b, 0) / fatigueVals.length) : null,
    severeSorenessDays: i.checkIns.filter((c) => c.severeSoreness > 0).length,
  };
  const complete = i.today > i.weekEnd;
  const hasData = workouts + i.cardio.length > 0;
  const metTarget = workouts >= target;

  const highlights: string[] = [];
  if (metTarget) highlights.push(`You trained ${plural(workouts, 'day')} against a plan of ${target}.`);
  else if (workouts > 0) highlights.push(`You logged ${plural(workouts, 'workout')} and ${plural(days.size, 'active day')}.`);
  if (prs.length) highlights.push(`${prs.length === 1 ? 'New personal record' : `${prs.length} new personal records`}: ${prs.slice(0, 3).join(', ')}${prs.length > 3 ? ` and ${prs.length - 3} more` : ''}.`);
  if (setsChangePct !== null && setsChangePct > 0 && setsChangePct <= BIG_JUMP_PCT) highlights.push(`Training volume rose ${setsChangePct}% in sets on last week (${sets} vs ${prevSets}).`);
  if (i.cardio.length) highlights.push(`${plural(i.cardio.length, 'cardio session')} for ${cardioMin} minutes.`);

  const focus: FocusItem[] = [];
  if (hasData && !metTarget) focus.push({ id: 'consistency', text: `You trained ${workouts} of ${target} planned days. Choose the days that realistically fit next week and put them in your schedule; a shorter session still counts.` });
  const pain = i.feedback.painAreas;
  if (pain.length) focus.push({ id: 'pain', text: `You flagged discomfort in ${pain.slice(0, 3).map((p) => p.area.toLowerCase()).join(', ')}. Pick variations that do not aggravate it, and if it is sharp or does not settle, see a qualified professional.` });
  if (i.feedback.responses >= 2 && ((i.feedback.avgEffort ?? 0) >= 4.5 || i.feedback.maximalSessions >= 2)) {
    focus.push({ id: 'effort_high', text: `${plural(i.feedback.hardSessions, 'session')} felt hard or maximal (average ${i.feedback.avgEffort} out of 5). Keep loads steady next week, or drop a set from your hardest exercises.` });
  } else if (i.feedback.responses >= 2 && (i.feedback.avgEffort ?? 5) <= 2 && i.progression.ready > 0) {
    focus.push({ id: 'effort_low', text: `Sessions felt easy (average ${i.feedback.avgEffort} out of 5) and ${plural(i.progression.ready, 'lift')} ${i.progression.ready === 1 ? 'is' : 'are'} ready to progress. Check your recommendations and add load or reps.` });
  }
  if ((recovery.avgFatigue !== null && recovery.avgFatigue >= 4) || recovery.severeSorenessDays >= 2) {
    focus.push({ id: 'recovery', text: `Recovery check-ins looked tight (average fatigue ${recovery.avgFatigue ?? 'n/a'} out of 5, ${plural(recovery.severeSorenessDays, 'day')} with severe soreness). Plan a lighter session or a rest day.` });
  }
  const lows = muscles.filter((m) => m.status === 'low');
  if (workouts >= 2 && lows.length) focus.push({ id: 'low_volume', text: `${lows.slice(0, 3).map((m) => `${m.muscle} (${m.hardSets})`).join(', ')} got under ${LOW_HARD_SETS} hard sets. If these are priorities, add a couple of sets for them.` });
  const highs = muscles.filter((m) => m.status === 'high');
  if (highs.length) focus.push({ id: 'high_volume', text: `${highs.slice(0, 2).map((m) => `${m.muscle} (${m.hardSets})`).join(', ')} reached ${HIGH_HARD_SETS}+ hard sets. That is a lot for one week; check that recovery keeps up.` });
  if (setsChangePct !== null && setsChangePct > BIG_JUMP_PCT) focus.push({ id: 'jump', text: `Sets rose ${setsChangePct}% on last week (${sets} vs ${prevSets}). Big jumps tend to bring more soreness; hold steady before adding more.` });
  if (i.progression.deload > 0) focus.push({ id: 'deload', text: `${plural(i.progression.deload, 'lift')} ${i.progression.deload === 1 ? 'has' : 'have'} a lighter-week suggestion in your recommendations.` });
  else if (i.progression.ready > 0 && !focus.some((f) => f.id === 'effort_low')) focus.push({ id: 'progress', text: `${plural(i.progression.ready, 'lift')} ${i.progression.ready === 1 ? 'is' : 'are'} ready to progress. See your recommendations for the exact weight or reps.` });
  if (i.progression.stalled > 0) focus.push({ id: 'stalled', text: `${plural(i.progression.stalled, 'lift')} ${i.progression.stalled === 1 ? 'has' : 'have'} stalled over recent sessions. The recommendations list options.` });

  const dataNotes: string[] = [];
  if (!hasData) dataNotes.push('Nothing was logged this week, so there is nothing to compare. A review appears after your next logged session.');
  if (hasData && i.feedback.responses === 0) dataNotes.push('No post-workout feedback this week. Rating a session after you finish helps this review and your recommendations.');
  if (hasData && recovery.checkIns === 0) dataNotes.push('No recovery check-ins this week.');
  if (!complete) dataNotes.push('This week is still in progress; the review updates as you log.');

  return {
    weekStart: i.weekStart, weekEnd: i.weekEnd, complete, hasData,
    consistency: { workouts, target, activeDays: days.size, metTarget },
    volume: { sets, volumeKg, previousSets: prevSets, previousVolumeKg: prevVol, setsChangePct },
    cardio: { sessions: i.cardio.length, minutes: cardioMin, km: cardioKm },
    muscles, personalRecords: prs, feedback: i.feedback, recovery, highlights, focus: focus.slice(0, 4), dataNotes, method: REVIEW_METHOD,
  };
}

/** Plain-text version for the AI Coach and the optional AI wording. Contains only numbers and labels from the review. */
export function reviewToText(r: WeeklyReview): string {
  const lines = [
    `Week ${r.weekStart} to ${r.weekEnd}${r.complete ? '' : ' (in progress)'}.`,
    `Workouts ${r.consistency.workouts} of ${r.consistency.target} planned; active days ${r.consistency.activeDays}.`,
    `Sets ${r.volume.sets} (previous week ${r.volume.previousSets}); volume ${r.volume.volumeKg} kg (previous ${r.volume.previousVolumeKg} kg).`,
  ];
  if (r.cardio.sessions) lines.push(`Cardio ${r.cardio.sessions} sessions, ${r.cardio.minutes} minutes${r.cardio.km ? `, ${r.cardio.km} km` : ''}.`);
  if (r.muscles.length) lines.push(`Hard sets by muscle: ${r.muscles.slice(0, 8).map((m) => `${m.muscle} ${m.hardSets}${m.status === 'on_track' ? '' : ` (${m.status})`}`).join(', ')}.`);
  if (r.personalRecords.length) lines.push(`Personal records: ${r.personalRecords.slice(0, 5).join(', ')}.`);
  if (r.feedback.responses) lines.push(`Session feedback: ${r.feedback.responses} responses, average effort ${r.feedback.avgEffort} of 5${r.feedback.painAreas.length ? `; discomfort flagged: ${r.feedback.painAreas.map((p) => p.area).join(', ')}` : ''}.`);
  if (r.recovery.checkIns) lines.push(`Recovery: ${r.recovery.checkIns} check-ins, average fatigue ${r.recovery.avgFatigue} of 5, ${r.recovery.severeSorenessDays} days with severe soreness.`);
  for (const f of r.focus) lines.push(`Suggestion: ${f.text}`);
  return lines.join('\n');
}
