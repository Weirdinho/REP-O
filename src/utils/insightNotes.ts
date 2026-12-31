/**
 * Which training note is worth sending this week, if any. At most one a week across all three kinds, and only when there is something the person
 * can act on. Pure rules; the texts never contain urgency, guilt or invented numbers.
 */
import type { LiftTrend } from './strengthTrends.ts';
import type { ScheduleFit } from './scheduleFit.ts';
import { addDays, dayDiff, weekStartYmd } from './tz.ts';

export interface InsightNote { category: 'coach_tip' | 'schedule_update' | 'consistency'; title: string; body: string; section?: string; tab: 'progress' | 'workouts'; key: string }
export interface InsightNoteInput {
  today: string;
  isPro: boolean;
  off: string[];
  lifts: LiftTrend[];
  schedule: ScheduleFit | null;
  /** Local dates with a workout or cardio session. */
  activeDays: string[];
  target: number;
}

export function pickInsightNote(i: InsightNoteInput): InsightNote | null {
  const week = weekStartYmd(i.today), dow = dayDiff(week, i.today); // 0 = Monday
  const on = (c: InsightNote['category']) => !i.off.includes(c);
  const active = new Set(i.activeDays), recent = i.activeDays.filter((d) => d > addDays(i.today, -28) && d <= i.today);
  // Someone who has stopped training gets the gentle check-in instead, never tips.
  if (recent.length < 3 || !recent.some((d) => d > addDays(i.today, -10))) return null;

  // Thursday to Saturday: behind the weekly target, and it can still be reached with a normal number of days.
  const done = [...active].filter((d) => d >= week && d <= i.today).length, left = i.target - done, daysLeft = 6 - dow + (active.has(i.today) ? 0 : 1);
  if (on('consistency') && dow >= 3 && dow <= 5 && left >= 1 && left <= 2 && done >= 1 && daysLeft > left) {
    return { category: 'consistency', title: left === 1 ? 'One more session reaches your week' : `${left} sessions left for your week`, body: `You have trained ${done} of ${i.target} days, and there are ${daysLeft} days left. If you need the rest, that is fine too.`, tab: 'workouts', key: `week-note:${week}` };
  }
  if (dow > 4) return null; // no tips at the weekend
  const stuck = i.isPro ? i.lifts.find((l) => l.status === 'plateau' && l.options.length > 0 && dayDiff(l.points[l.points.length - 1].date, i.today) <= 14) : undefined;
  if (on('coach_tip') && stuck) return { category: 'coach_tip', title: `${stuck.name} has stopped moving`, body: `One option from your own numbers: ${stuck.options[0].title.replace(/^./, (c) => c.toLowerCase())}. See the others in Strength.`, tab: 'progress', section: 'strength', key: `week-note:${week}` };
  if (on('schedule_update') && i.schedule?.suggestion) return { category: 'schedule_update', title: 'Your plan and your week do not match', body: `${i.schedule.suggestion.reason} You can move the plan in one tap.`, tab: 'progress', key: `week-note:${week}` };
  return null;
}
