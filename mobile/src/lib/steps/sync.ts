import { api } from '@/lib/api';
import { loadRaw, removeRaw, saveRawStrict } from '@/lib/storage';
import { EMPTY_CACHE, chunkDays, isStale, mergeCache, planSync, type StepCache } from '@shared/utils/stepSync';
import { deviceZone, localToday } from './dates';
import { stepPlatform } from './index';
import { StepPlatformError } from './types';

const CACHE_KEY = 'steps_cache_v1';

export interface ServerStepStatus {
  consent: boolean;
  consentAt: string | null;
  goal: number;
  goalIsDefault: boolean;
  daysStored: number;
  lastSyncedAt: string | null;
  source: 'healthkit' | 'health_connect' | null;
}
export interface SyncResult { ok: boolean; xp: number; error?: string; uploaded: boolean; readAllZero: boolean }

export async function loadStepCache(): Promise<StepCache> {
  try {
    const raw = await loadRaw(CACHE_KEY);
    if (!raw) return EMPTY_CACHE;
    const j = JSON.parse(raw);
    return { ...EMPTY_CACHE, ...j, days: typeof j?.days === 'object' && j.days ? j.days : {} };
  } catch {
    return EMPTY_CACHE;
  }
}
async function saveStepCache(c: StepCache): Promise<void> {
  try {
    await saveRawStrict(CACHE_KEY, JSON.stringify(c));
  } catch {
    // The cache only speeds up display; a failed write is not an error for the person.
  }
}
/** Called on sign-out and account deletion so one person's health data is never shown to the next. */
export async function clearStepCache(): Promise<void> {
  await removeRaw(CACHE_KEY);
}

let inFlight: Promise<SyncResult> | null = null;

/**
 * Reads recent daily totals from the health platform and uploads them. Reading works offline, so the card always shows fresh
 * numbers; the upload is retried on the next run because `lastSyncedDate` only advances after the server accepted the data.
 * Re-reading overlapping days is deliberate and harmless: each date is replaced, never added to.
 */
export function syncSteps(opts: { force?: boolean; historyDays?: number } = {}): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = run(opts).finally(() => { inFlight = null; });
  return inFlight;
}

async function run(opts: { force?: boolean; historyDays?: number }): Promise<SyncResult> {
  const platform = stepPlatform();
  if (!platform) return { ok: false, xp: 0, error: 'This device has no health data store.', uploaded: false, readAllZero: false };
  const cache = await loadStepCache();
  if (!opts.force && !isStale(cache, Date.now())) return { ok: true, xp: 0, uploaded: true, readAllZero: false };
  if ((await platform.state()) !== 'ready') return { ok: false, xp: 0, error: 'Step access is not available.', uploaded: false, readAllZero: false };

  const tz = deviceZone();
  const today = localToday();
  // A new time zone moves day boundaries, so re-read the whole recent window rather than only the last few days.
  const planFrom = cache.tz && cache.tz !== tz ? { ...cache, lastSyncedDate: null } : cache;
  const dates = planSync(today, planFrom, opts.historyDays);
  let totals;
  try {
    totals = await platform.readDailyTotals(dates);
  } catch (e) {
    return { ok: false, xp: 0, error: e instanceof StepPlatformError ? e.message : 'Could not read your steps.', uploaded: false, readAllZero: false };
  }
  const merged = mergeCache(cache, totals, { today, now: Date.now(), source: platform.id, tz });
  let xp = 0;
  let uploaded = true;
  let error: string | undefined;
  try {
    for (const part of chunkDays(totals)) {
      const out = await api<{ xp?: number }>('/api/steps/sync', { method: 'POST', body: { source: platform.id, tz, days: part } });
      xp += out.xp ?? 0;
    }
  } catch (e) {
    uploaded = false;
    error = e instanceof Error ? e.message : 'Could not reach REPWISE.';
  }
  // Show the new numbers either way; only mark the sync done once the server has them.
  await saveStepCache(uploaded ? merged : { ...merged, lastSyncedDate: cache.lastSyncedDate, lastSyncedAt: cache.lastSyncedAt });
  return { ok: uploaded, xp, error, uploaded, readAllZero: totals.length > 0 && totals.every((t) => t.steps === 0) };
}

export async function fetchStepStatus(): Promise<ServerStepStatus> {
  return api<ServerStepStatus>('/api/steps');
}
export async function saveStepGoal(goal: number): Promise<ServerStepStatus> {
  return api<ServerStepStatus>('/api/steps/goal', { method: 'PUT', body: { goal } });
}

/** Turns syncing on. The server records consent first (it refuses data without it); a refused platform prompt rolls it back. */
export async function connectSteps(): Promise<{ ok: boolean; error?: string; result?: SyncResult }> {
  const platform = stepPlatform();
  if (!platform) return { ok: false, error: 'This device has no health data store.' };
  const state = await platform.state();
  if (state === 'unavailable') return { ok: false, error: platform.id === 'healthkit' ? 'Apple Health is not available on this device or in this build of the app.' : 'Health Connect is not available on this device or in this build of the app.' };
  if (state === 'update_required') return { ok: false, error: 'Update the Health Connect app from Google Play, then try again.' };
  await api('/api/steps/consent', { method: 'POST', body: { allow: true } });
  try {
    const granted = state === 'ready' ? true : await platform.requestPermission();
    if (!granted) {
      await api('/api/steps/consent', { method: 'POST', body: { allow: false } }).catch(() => undefined);
      return { ok: false, error: 'Step access was not allowed. You can allow it later from the Steps card.' };
    }
  } catch (e) {
    await api('/api/steps/consent', { method: 'POST', body: { allow: false } }).catch(() => undefined);
    return { ok: false, error: e instanceof Error ? e.message : 'Could not ask for step access.' };
  }
  const result = await syncSteps({ force: true, historyDays: 30 });
  return { ok: true, result };
}

/** Stops syncing and deletes the step data REPWISE stored. Access in Apple Health / Health Connect itself is revoked there. */
export async function disconnectSteps(): Promise<void> {
  await api('/api/steps/consent', { method: 'POST', body: { allow: false } });
  await clearStepCache();
}
