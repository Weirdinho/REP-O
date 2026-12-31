/** Timezone-aware day helpers. Dates are YYYY-MM-DD strings in the person's own timezone. */

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    cache.set(tz, f);
  }
  return f;
}

/** Building a formatter is slow and this runs for every date, so names that worked once are remembered. There are only a few hundred. */
const valid = new Set<string>();
export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  if (valid.has(tz)) return true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    if (valid.size < 2000) valid.add(tz);
    return true;
  } catch {
    return false;
  }
}

export interface LocalParts {
  date: string;
  hour: number;
  minute: number;
}

export function localParts(at: Date | string | number, tz = 'UTC'): LocalParts {
  const parts = fmt(isValidTimezone(tz) ? tz : 'UTC').formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24, minute: Number(get('minute')) };
}

export const localDate = (at: Date | string | number, tz = 'UTC'): string => localParts(at, tz).date;

const DAY = 86_400_000;
const toUtc = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);

/** A date that exists, as YYYY-MM-DD. The round trip rejects 2026-02-31, which Date.parse would quietly roll into March. */
export function isYmd(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = toUtc(v);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export function addDays(ymd: string, n: number): string {
  return new Date(toUtc(ymd) + n * DAY).toISOString().slice(0, 10);
}
export function dayDiff(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY);
}
/** Monday of the week containing the date. */
export function weekStartYmd(ymd: string): string {
  const dow = (new Date(toUtc(ymd)).getUTCDay() + 6) % 7;
  return addDays(ymd, -dow);
}
export function monthStartYmd(ymd: string): string {
  return `${ymd.slice(0, 7)}-01`;
}
export function monthEndYmd(ymd: string): string {
  const [y, m] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export const WEEKDAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekdayAbbr = (ymd: string): string => WEEKDAY_ABBR[new Date(toUtc(ymd)).getUTCDay()];
export const inRange = (ymd: string, start: string, end: string): boolean => ymd >= start && ymd <= end;
