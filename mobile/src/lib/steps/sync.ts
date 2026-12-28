import { api } from '@/lib/api';
import { loadRaw, removeRaw, saveRawStrict } from '@/lib/storage';
import { EMPTY_CACHE, type StepCache } from '@shared/utils/stepSync';
import { runSync } from '@shared/utils/stepSyncRunner';
import { deviceZone, localToday } from './dates';
import { stepPlatform } from './index';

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

/** Runs the shared, unit-tested sync (src/utils/stepSyncRunner.ts) against this phone's health platform and the REPWISE API. */
export function syncSteps(opts: { force?: boolean; historyDays?: number } = {}): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = run(opts).finally(() => { inFlight = null; });
  return inFlight;
}

async function run(opts: { force?: boolean; historyDays?: number }): Promise<SyncResult> {
  const platform = stepPlatform();
  if (!platform) return { ok: false, xp: 0, error: 'This device has no health data store.', uploaded: false, readAllZero: false };
  const r = await runSync(
    {
      platformId: platform.id,
      ready: async () => (await platform.state()) === 'ready',
      read: (dates) => platform.readDailyTotals(dates),
      upload: (part, meta) => api<{ xp?: number }>('/api/steps/sync', { method: 'POST', body: { source: meta.source, tz: meta.tz, days: part } }),
      loadCache: loadStepCache,
      saveCache: saveStepCache,
      today: () => localToday(),
      tz: deviceZone,
      now: () => Date.now(),
    },
    opts,
  );
  return r;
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
