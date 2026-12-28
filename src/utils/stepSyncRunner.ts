import { EMPTY_CACHE, chunkDays, isStale, mergeCache, planSync, type StepCache, type StepDayTotal } from './stepSync.ts';

/** Everything the sync needs from the outside world, so the same logic runs in the app and in tests. */
export interface SyncDeps {
  platformId: 'healthkit' | 'health_connect';
  ready: () => Promise<boolean>;
  read: (dates: string[]) => Promise<StepDayTotal[]>;
  upload: (part: StepDayTotal[], meta: { source: string; tz: string }) => Promise<{ xp?: number }>;
  loadCache: () => Promise<StepCache>;
  saveCache: (c: StepCache) => Promise<void>;
  today: () => string;
  tz: () => string;
  now: () => number;
}
export interface SyncResult { ok: boolean; xp: number; error?: string; uploaded: boolean; readAllZero: boolean; read: number }

/**
 * Reads recent daily totals and uploads them. Reading works offline so the screen always shows fresh numbers; the upload point
 * (`lastSyncedDate`) only advances after the server accepted the data, so a failed upload is retried in full next time.
 */
export async function runSync(d: SyncDeps, opts: { force?: boolean; historyDays?: number } = {}): Promise<SyncResult> {
  const fail = (error: string): SyncResult => ({ ok: false, xp: 0, error, uploaded: false, readAllZero: false, read: 0 });
  const cache = await d.loadCache();
  if (!opts.force && !isStale(cache, d.now())) return { ok: true, xp: 0, uploaded: true, readAllZero: false, read: 0 };
  if (!(await d.ready())) return fail('Step access is not available.');
  const tz = d.tz();
  const today = d.today();
  // A new time zone moves day boundaries, so re-read the whole recent window rather than only the last few days.
  const base = cache.tz && cache.tz !== tz ? { ...cache, lastSyncedDate: null } : cache;
  const dates = planSync(today, base, opts.historyDays);
  let totals: StepDayTotal[];
  try {
    totals = await d.read(dates);
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not read your steps.');
  }
  const merged = mergeCache(cache ?? EMPTY_CACHE, totals, { today, now: d.now(), source: d.platformId, tz });
  let xp = 0;
  let uploaded = true;
  let error: string | undefined;
  try {
    for (const part of chunkDays(totals)) xp += (await d.upload(part, { source: d.platformId, tz })).xp ?? 0;
  } catch (e) {
    uploaded = false;
    error = e instanceof Error ? e.message : 'Could not reach REPWISE.';
  }
  await d.saveCache(uploaded ? merged : { ...merged, lastSyncedDate: cache.lastSyncedDate, lastSyncedAt: cache.lastSyncedAt });
  return { ok: uploaded, xp, error, uploaded, readAllZero: totals.length > 0 && totals.every((t) => t.steps === 0), read: totals.length };
}
