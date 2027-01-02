/**
 * Native binding of the shared offline sync queue (`@shared/utils/syncQueue`: backoff, classification, idempotent
 * `clientId` retries, rejected handling). The shared module takes a synchronous storage, so AsyncStorage is wrapped in a
 * write-through memory cache that is hydrated before the runner is bound. `settled()` resolves only once every write has
 * reached disk (and throws if one failed), which is what lets the workout screen keep its draft until the data is safe.
 */
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { loadRaw, removeRaw, saveRawStrict } from './storage';
import {
  enqueue, loadQueue, pendingEntries, queueKey, syncRunner, type QueuedWorkout, type StorageLike, type SyncState,
} from '@shared/utils/syncQueue';
import type { PersonalRecord, WorkoutSession } from '@shared/types/repwise';
import type { RewardSummary } from '@shared/types/engagement';

export interface SavedWorkoutResult {
  session: WorkoutSession;
  personalRecords: PersonalRecord[];
  rewards?: RewardSummary | null;
  duplicate?: boolean;
}

/** POST /api/workouts as a single attempt; the same body (same clientId) is safe to send again. */
export function postWorkout(body: Record<string, unknown>): Promise<SavedWorkoutResult> {
  return api<SavedWorkoutResult>('/api/workouts', { method: 'POST', body, timeoutMs: 20_000, retry: false });
}

class AsyncBackedStorage implements StorageLike {
  private cache = new Map<string, string>();
  private chain: Promise<void> = Promise.resolve();
  private failure: unknown = null;

  async hydrate(key: string): Promise<void> {
    const raw = await loadRaw(key);
    if (raw !== null) this.cache.set(key, raw);
    else this.cache.delete(key);
  }
  getItem(key: string): string | null {
    return this.cache.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.cache.set(key, value);
    this.chain = this.chain.then(() => saveRawStrict(key, value)).catch((e) => { this.failure = e; });
  }
  removeItem(key: string): void {
    this.cache.delete(key);
    this.chain = this.chain.then(() => removeRaw(key).then(() => undefined)).catch((e) => { this.failure = e; });
  }
  /** Resolves when all writes are on disk; throws if any failed since the last call. */
  async settled(): Promise<void> {
    await this.chain;
    const f = this.failure;
    this.failure = null;
    if (f) throw f;
  }
}
export const queueStorage = new AsyncBackedStorage();

let boundUser: string | null = null;
/** Hydrate this user's queue from disk and (re)bind the shared runner. Null unbinds (signed out). */
export async function bindSyncRunner(userId: string | null): Promise<void> {
  if (!userId) {
    boundUser = null;
    syncRunner.configure(null);
    return;
  }
  await queueStorage.hydrate(queueKey(userId));
  boundUser = userId;
  syncRunner.configure({ storage: queueStorage, userId, send: (payload) => postWorkout(payload) });
}
export const boundSyncUser = (): string | null => boundUser;

/** Client ids the workout screen is submitting itself: the runner's "Synced" toast is skipped for them. */
export const submittingNow = new Set<string>();

export interface SyncView extends SyncState {
  userId: string | null;
  /** Everything still in the queue (pending + rejected), oldest first. */
  items: QueuedWorkout[];
  pendingItems: QueuedWorkout[];
}
let cached: { state: SyncState; view: SyncView } | null = null;
function snapshot(): SyncView {
  const state = syncRunner.getState();
  if (cached && cached.state === state) return cached.view;
  const items = boundUser ? loadQueue(queueStorage, boundUser) : [];
  const view: SyncView = { ...state, userId: boundUser, items, pendingItems: pendingEntries(items) };
  cached = { state, view };
  return view;
}
export function useSyncStatus(): SyncView {
  return useSyncExternalStore(syncRunner.subscribe, snapshot, snapshot);
}

/** Put a rejected workout back in the queue and try it now. */
export async function retryRejected(entry: QueuedWorkout): Promise<void> {
  if (!boundUser) return;
  syncRunner.dismiss(entry.clientId);
  enqueue(queueStorage, boundUser, { ...entry, status: 'pending', attempts: 0, nextAttemptAt: 0, error: undefined });
  syncRunner.refresh();
  await syncRunner.flush(true);
}
