/** Shapes and wording for GET /api/progress/activity, shared by the web app and the native app. */
import type { CalendarDay, Consistency, Milestone } from './consistency.ts';

export interface ActivityResponse { today: string; consistency: Consistency; calendar: CalendarDay[]; milestones: Milestone[] }
export const KIND_LABEL = { workout: 'Workout', cardio: 'Cardio', mobility: 'Mobility' } as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Column (week) at which each month label starts. Labels closer than three weeks to the next one are left out. */
export function monthLabels(days: CalendarDay[]): Array<{ week: number; label: string }> {
  const out: Array<{ week: number; label: string }> = [];
  for (let w = 0; w * 7 < days.length; w++) {
    const m = MONTHS[Number(days[w * 7].date.slice(5, 7)) - 1];
    if (out.at(-1)?.label !== m || (out.length > 0 && w - out.at(-1)!.week > 5)) out.push({ week: w, label: m });
  }
  return out.filter((x, i) => i === out.length - 1 || out[i + 1].week - x.week >= 3);
}
export const dayText = (ymd: string): string => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}`;
export const dayLine = (d: CalendarDay): string => `${dayText(d.date)}: ${d.kind ? `${KIND_LABEL[d.kind]}${d.minutes > 0 ? `, ${d.minutes} min in total` : ''}` : 'nothing logged'}`;
export function yearLine(days: CalendarDay[]): string {
  const n = days.filter((d) => d.kind).length;
  return n === 0 ? 'No activity in the last year yet.' : `${n} active ${n === 1 ? 'day' : 'days'} in the last year.`;
}
export const changeLine = (c: Consistency): string | null => (c.change === null ? null : c.change === 0 ? 'Same as the four weeks before.' : `${Math.abs(c.change)} points ${c.change > 0 ? 'higher' : 'lower'} than the four weeks before.`);
/** How far the current value is between the last milestone and the next. */
export const milestoneFraction = (m: Milestone): number => { const from = m.reached ?? 0; return m.next <= from ? 1 : Math.min(1, Math.max(0, (m.value - from) / (m.next - from))); };
export const milestoneText = (n: number, unit: string): string => `${n.toLocaleString('en-US')}${unit ? ` ${unit}` : ''}`;
