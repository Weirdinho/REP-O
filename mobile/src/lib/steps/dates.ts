/** Local-calendar helpers for the phone. Days are always cut at the device's own midnight. */
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const localToday = (now = new Date()): string => ymd(now);
/** Local midnight at the start of `date` (YYYY-MM-DD) in the device's current zone. */
export function startOfLocalDay(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}
/** Start of the day after `date`. Built from the calendar, not by adding 24h, so daylight-saving days stay correct. */
export function startOfNextLocalDay(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + 1, 0, 0, 0, 0);
}
export const deviceZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};
