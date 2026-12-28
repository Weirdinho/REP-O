/**
 * Pure step-data logic shared by the phone app and the server: which days to ask the health platform for, how to cut a
 * calendar day, how to merge synced totals, and how to summarise them. Nothing here touches a platform API.
 */
import { addDays, dayDiff } from './tz.ts';

export const FIRST_SYNC_DAYS = 30; // Health Connect lets an app read 30 days before the grant unless the history permission is given
export const OVERLAP_DAYS = 3; // re-read recent days: platforms revise totals when another device syncs late
export const MAX_DAYS_PER_REQUEST = 31;
export const MAX_HISTORY_DAYS = 90;
export const STALE_AFTER_MIN = 10;

export interface StepDayTotal { date: string; steps: number }
export interface StepCache { days: Record<string, number>; lastSyncedDate: string | null; lastSyncedAt: number | null; source: 'healthkit' | 'health_connect' | null; tz: string | null }
export const EMPTY_CACHE: StepCache = { days: {}, lastSyncedDate: null, lastSyncedAt: null, source: null, tz: null };

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The oldest-to-newest days to read now. First sync reaches back `historyDays`; later ones re-read the last few days only. */
export function planSync(today: string, cache: StepCache, historyDays = FIRST_SYNC_DAYS): string[] {
  const reach = Math.min(Math.max(1, historyDays), MAX_HISTORY_DAYS);
  const first = !cache.lastSyncedDate;
  let from = first ? addDays(today, -(reach - 1)) : addDays(cache.lastSyncedDate!, -(OVERLAP_DAYS - 1));
  const floor = addDays(today, -(MAX_HISTORY_DAYS - 1));
  if (from < floor) from = floor;
  if (from > today) from = today;
  return eachDay(from, today);
}

/** Splits days into requests the server accepts. */
export function chunkDays<T>(days: T[], size = MAX_DAYS_PER_REQUEST): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < days.length; i += size) out.push(days.slice(i, i + size));
  return out;
}

export const cleanSteps = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(v, 100_000) : 0;
};

/** Newest platform total wins for a date. Dates are never added together: a re-read replaces the earlier value. */
export function mergeCache(cache: StepCache, totals: StepDayTotal[], meta: { today: string; now: number; source: StepCache['source']; tz: string }): StepCache {
  const days = { ...cache.days };
  for (const t of totals) days[t.date] = cleanSteps(t.steps);
  const keep = addDays(meta.today, -MAX_HISTORY_DAYS);
  for (const d of Object.keys(days)) if (d < keep) delete days[d];
  return { days, lastSyncedDate: meta.today, lastSyncedAt: meta.now, source: meta.source, tz: meta.tz };
}

export const isStale = (cache: StepCache, now: number): boolean => cache.lastSyncedAt === null || now - cache.lastSyncedAt > STALE_AFTER_MIN * 60_000;

export interface StepSummary {
  today: { date: string; steps: number | null };
  goal: number;
  remaining: number;
  fraction: number;
  week: Array<{ date: string; steps: number | null; met: boolean }>;
  avg7: number | null;
  avg30: number | null;
  bestDay: { date: string; steps: number } | null;
  bestWeek: { start: string; steps: number } | null;
}

/**
 * Today, the last seven days, averages and records from stored totals. An average needs at least three days of data and a
 * record needs two weeks behind it, so a fresh install never shows a "record" or an average built from one day.
 */
export function summariseSteps(days: Record<string, number>, goal: number, today: string): StepSummary {
  const has = (d: string) => Object.prototype.hasOwnProperty.call(days, d);
  const todaySteps = has(today) ? days[today] : null;
  const week = eachDay(addDays(today, -6), today).map((date) => ({ date, steps: has(date) ? days[date] : null, met: (days[date] ?? 0) >= goal }));
  const avg = (n: number) => {
    const vals = eachDay(addDays(today, -(n - 1)), today).filter(has).map((d) => days[d]);
    return vals.length >= Math.min(3, n) ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  };
  const dates = Object.keys(days).sort();
  const reliable = dates.length >= 14;
  let bestDay: StepSummary['bestDay'] = null;
  let bestWeek: StepSummary['bestWeek'] = null;
  if (reliable) {
    for (const d of dates) if (!bestDay || days[d] > bestDay.steps) bestDay = { date: d, steps: days[d] };
    for (const start of dates) {
      const span = eachDay(start, addDays(start, 6));
      if (span[6] > today || !span.every(has)) continue;
      const total = span.reduce((n, d) => n + days[d], 0);
      if (!bestWeek || total > bestWeek.steps) bestWeek = { start, steps: total };
    }
  }
  const steps = todaySteps ?? 0;
  return { today: { date: today, steps: todaySteps }, goal, remaining: Math.max(0, goal - steps), fraction: Math.min(1, steps / Math.max(1, goal)), week, avg7: avg(7), avg30: avg(30), bestDay, bestWeek };
}

/** True when the device's zone now puts "today" on a different date than the cache was last synced for. */
export const zoneChanged = (cache: StepCache, tz: string): boolean => cache.tz !== null && cache.tz !== tz;
export const daysBetween = dayDiff;
