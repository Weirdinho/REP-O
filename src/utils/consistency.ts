/**
 * Training consistency, the year calendar and milestones. All counted from saved workouts, cardio and mobility; nothing is estimated.
 *
 * The score is the share of the weekly target that was actually trained, averaged over the last 8 full weeks. Extra days in one week never make
 * up for a missed one, and a week above target still counts as 100%, so the score cannot be pushed up by skipping rest.
 */
import { KG_PER_LB } from './units.ts';
import { addDays, dayDiff, weekStartYmd } from './tz.ts';

export interface ActivityRow { date: string; workouts: number; cardio: number; mobility: number; minutes: number; volumeKg: number; records: number }
export interface WeekScore { start: string; days: number; pct: number }
export interface Consistency {
  status: 'ok' | 'insufficient_data';
  score: number | null;
  label: string;
  note: string;
  target: number;
  weeks: WeekScore[];
  /** Points against the 4 weeks before the last 4; null until there are 8 weeks. */
  change: number | null;
}
export interface Milestone { id: string; label: string; reached: number | null; reachedOn: string | null; next: number; value: number; unit: string }

export const SCORE_WEEKS = 8;
export const CALENDAR_WEEKS = 53;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const isActive = (r: ActivityRow): boolean => r.workouts > 0 || r.cardio > 0;

export function buildConsistency(rows: ActivityRow[], today: string, daysPerWeek: number): Consistency {
  const target = Math.min(7, Math.max(1, Math.round(daysPerWeek || 3)));
  const active = rows.filter((r) => isActive(r) && r.date <= today).map((r) => r.date).sort();
  const thisWeek = weekStartYmd(today);
  const empty = (note: string): Consistency => ({ status: 'insufficient_data', score: null, label: 'Not enough weeks yet', note, target, weeks: [], change: null });
  if (!active.length) return empty('Your score starts after three full weeks with this app.');
  // The week someone starts in is not a full week, unless it began on Monday.
  const first = weekStartYmd(active[0]) === active[0] ? active[0] : addDays(weekStartYmd(active[0]), 7);
  const have = Math.min(SCORE_WEEKS, Math.max(0, Math.floor(dayDiff(first, thisWeek) / 7)));
  if (have < 3) return empty(`${have === 0 ? 'Your first full week is still running' : `${have} full ${have === 1 ? 'week' : 'weeks'} so far`}. Your score starts after three.`);
  const set = new Set(active);
  const weeks = Array.from({ length: have }, (_, i): WeekScore => {
    const start = addDays(thisWeek, -7 * (have - i));
    let days = 0;
    for (let d = 0; d < 7; d++) if (set.has(addDays(start, d))) days += 1;
    return { start, days, pct: Math.min(100, Math.round((days / target) * 100)) };
  });
  const score = Math.round(avg(weeks.map((w) => w.pct)));
  const hit = weeks.filter((w) => w.days >= target).length;
  const change = have === SCORE_WEEKS ? Math.round(avg(weeks.slice(4).map((w) => w.pct)) - avg(weeks.slice(0, 4).map((w) => w.pct))) : null;
  const label = score >= 90 ? 'Very steady' : score >= 70 ? 'Steady' : score >= 45 ? 'On and off' : 'Finding a rhythm';
  const low = score < 45 && target > 2 ? ` A target of ${Math.max(1, Math.round(avg(weeks.map((w) => w.days))) || 1)} or ${Math.max(2, Math.round(avg(weeks.map((w) => w.days))) + 1)} days may fit your life better.` : '';
  return { status: 'ok', score, label, note: `You reached ${target} ${target === 1 ? 'day' : 'days'} in ${hit} of the last ${have} full weeks.${low}`, target, weeks, change };
}

export interface CalendarDay { date: string; minutes: number; kind: 'workout' | 'cardio' | 'mobility' | null; future: boolean }
/** Whole weeks, Monday first, ending with the current week. */
export function buildCalendar(rows: ActivityRow[], today: string, weeks = CALENDAR_WEEKS): CalendarDay[] {
  const by = new Map(rows.map((r) => [r.date, r]));
  const from = addDays(weekStartYmd(today), -7 * (weeks - 1));
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = addDays(from, i), r = by.get(date);
    return { date, minutes: r ? Math.round(r.minutes) : 0, kind: r ? (r.workouts ? 'workout' : r.cardio ? 'cardio' : r.mobility ? 'mobility' : null) : null, future: date > today };
  });
}

const STEPS: Record<string, number[]> = {
  workouts: [1, 5, 10, 25, 50, 75, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000],
  hours: [1, 5, 10, 25, 50, 100, 150, 200, 300, 500, 750, 1000],
  volume: [1000, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000],
  records: [1, 5, 10, 25, 50, 100, 200],
};
export function buildMilestones(rows: ActivityRow[], unit: 'kg' | 'lb' = 'kg'): Milestone[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const track = (id: keyof typeof STEPS & string, label: string, unit: string, of: (r: ActivityRow) => number): Milestone => {
    let sum = 0, reached: number | null = null, reachedOn: string | null = null, i = 0;
    for (const r of sorted) {
      sum += of(r);
      while (i < STEPS[id].length && sum >= STEPS[id][i]) { reached = STEPS[id][i]; reachedOn = r.date; i += 1; }
    }
    return { id, label, unit, value: Math.floor(sum), reached, reachedOn, next: STEPS[id][i] ?? STEPS[id][STEPS[id].length - 1] };
  };
  return [
    track('workouts', 'Workouts', '', (r) => r.workouts), track('hours', 'Hours trained', 'h', (r) => r.minutes / 60),
    track('volume', 'Total lifted', unit, (r) => (unit === 'lb' ? r.volumeKg / KG_PER_LB : r.volumeKg)), track('records', 'Personal records', '', (r) => r.records),
  ];
}
