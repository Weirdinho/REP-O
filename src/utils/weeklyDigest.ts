/** Builds the weekly summary email from real numbers. Pure, so the wording can be tested. Plain text, no tracking. */

export interface WeekStats {
  /** First name or empty. */
  name: string;
  weekStart: string; // Monday, YYYY-MM-DD
  weekEnd: string; // Sunday
  workouts: number;
  totalSets: number;
  volumeKg: number;
  cardioSessions: number;
  cardioKm: number;
  activeDays: number;
  prNames: string[];
  /** Weekdays planned for the coming week, e.g. ['Mon','Wed']. */
  plannedDays: string[];
}

const fmtDay = (ymd: string): string => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Someone with no logged training last week gets no digest: that is the win-back's job, and a zero-filled report adds nothing. */
export const hasDigestContent = (s: WeekStats): boolean => s.workouts + s.cardioSessions > 0;

export function buildWeeklyDigest(s: WeekStats, links: { unsubscribeUrl: string; appUrl: string }): { subject: string; body: string } {
  const trained = s.workouts + s.cardioSessions;
  const lines: string[] = [];
  lines.push(`${s.name ? `Hi ${s.name}` : 'Hi'},`, '', `Your week, ${fmtDay(s.weekStart)} to ${fmtDay(s.weekEnd)}:`, '');
  if (s.workouts) lines.push(`- Strength workouts: ${s.workouts} (${plural(s.totalSets, 'set')}, ${Math.round(s.volumeKg).toLocaleString('en-US')} kg total volume)`);
  if (s.cardioSessions) lines.push(`- Cardio sessions: ${s.cardioSessions}${s.cardioKm > 0 ? ` (${s.cardioKm.toFixed(1)} km)` : ''}`);
  lines.push(`- Active days: ${s.activeDays} of 7`);
  if (s.prNames.length) {
    const shown = s.prNames.slice(0, 3).join(', ');
    lines.push(`- New personal ${s.prNames.length === 1 ? 'record' : 'records'}: ${shown}${s.prNames.length > 3 ? ` and ${s.prNames.length - 3} more` : ''}`);
  }
  if (s.plannedDays.length) lines.push('', `On your schedule this week: ${s.plannedDays.join(', ')}.`);
  lines.push('', `Open REPWISE: ${links.appUrl}`, '', '--', 'You get this because you turned on the weekly summary.', `Stop these emails: ${links.unsubscribeUrl}`);
  return { subject: `Your REPWISE week: ${plural(trained, 'session')} logged`, body: lines.join('\n') };
}
