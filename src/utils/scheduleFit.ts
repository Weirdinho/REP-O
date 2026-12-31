/** Compares the days a plan asks for with the days the person really trains, and proposes days that fit. Suggest only; never changes a plan. */
import { WEEKDAY_ABBR, addDays, dayDiff, weekdayAbbr } from './tz.ts';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export interface ScheduleFit {
  weeks: number;
  /** Share of weeks with a workout on each day, Monday first. */
  perDay: Array<{ day: string; rate: number; planned: boolean }>;
  plannedDays: string[];
  /** Planned days on which a workout was logged, of all planned days in the period. */
  keptPlanned: number;
  plannedTotal: number;
  suggestion: { days: string[]; reason: string } | null;
}

export function buildScheduleFit(input: { trainingDays: string[]; plannedDays: string[]; planCreated?: string; today: string; weeks?: number }): ScheduleFit | null {
  const { today } = input;
  const maxWeeks = input.weeks ?? 8;
  const days = [...new Set(input.trainingDays)].filter((d) => d < today).sort();
  const planned = WEEK.filter((d) => input.plannedDays.includes(d));
  if (!planned.length || !days.length) return null;
  // Whole weeks ending yesterday, never reaching back before the plan or the first workout existed.
  const start = [addDays(today, -7 * maxWeeks), days[0], ...(input.planCreated ? [input.planCreated] : [])].sort().at(-1)!;
  const weeks = Math.floor(dayDiff(start, today) / 7);
  if (weeks < 3) return null;
  const from = addDays(today, -7 * weeks);
  const trained = new Set(days.filter((d) => d >= from));
  if (trained.size < 4) return null;
  const hits = new Map<string, number>(WEEKDAY_ABBR.map((d) => [d, 0]));
  for (const d of trained) hits.set(weekdayAbbr(d), (hits.get(weekdayAbbr(d)) ?? 0) + 1);
  const rate = (d: string) => Math.round(((hits.get(d) ?? 0) / weeks) * 100) / 100;
  const keptPlanned = planned.reduce((a, d) => a + (hits.get(d) ?? 0), 0);
  const plannedTotal = planned.length * weeks;
  const kept = keptPlanned / plannedTotal;

  const usual = WEEK.filter((d) => rate(d) >= 0.4).sort((a, b) => rate(b) - rate(a) || WEEK.indexOf(a) - WEEK.indexOf(b)).slice(0, planned.length);
  const proposal = WEEK.filter((d) => usual.includes(d));
  const proposalRate = proposal.length ? proposal.reduce((a, d) => a + rate(d), 0) / proposal.length : 0;
  const differs = proposal.join() !== planned.join();
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
  const suggestion = kept < 0.6 && proposal.length > 0 && differs && proposalRate >= kept + 0.2
    ? { days: proposal, reason: `You trained on ${keptPlanned} of ${plannedTotal} planned days. ${list(proposal)} ${proposal.length === 1 ? 'is the day' : 'are the days'} you actually train most.` }
    : null;
  return { weeks, perDay: WEEK.map((day) => ({ day, rate: Math.min(1, rate(day)), planned: planned.includes(day) })), plannedDays: planned, keptPlanned, plannedTotal, suggestion };
}
