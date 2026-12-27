/**
 * Offline sync queue for finished workouts.
 *
 * A finished workout that could not be saved (network error, 5xx, timeout, auth hiccup) is persisted here with a
 * stable `clientId` generated when the workout was finished. The server treats a repeated clientId as a duplicate
 * (200 { duplicate: true }), so retries - even two at once - can never create two sessions.
 *
 *  - 2xx (incl. duplicate)           -> removed from the queue, reported as synced
 *  - network / 5xx / 408 / 425 / 429 / 401 / 403 -> kept, retried with exponential backoff
 *  - any other 4xx (e.g. 400)        -> definitive rejection: kept as 'rejected' with a message, never retried
 *
 * Pure logic: storage, clock and transport are injected.
 */
import type { StorageLike } from './workoutDraft.ts';

export type { StorageLike };

export const QUEUE_VERSION = 1;
export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 5 * 60_000;
export const POLL_INTERVAL_MS = 30_000;

export interface QueuedWorkout {
  clientId: string;
  /** The exact JSON body for POST /api/workouts (already contains clientId and completedAt). */
  payload: Record<string, unknown>;
  title: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  status: 'pending' | 'rejected';
  error?: string;
}

export const queueKey = (userId: string) => `repwise:sync-queue:v${QUEUE_VERSION}:${userId}`;

/** 8-64 chars of [A-Za-z0-9_-] (the server's rule). */
export function newClientId(random: () => number = Math.random, now: () => number = Date.now): string {
  let tail = '';
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoObj?.getRandomValues) {
    const a = new Uint32Array(3);
    cryptoObj.getRandomValues(a);
    tail = Array.from(a, (n) => n.toString(36)).join('');
  } else {
    tail = Array.from({ length: 3 }, () => Math.floor(random() * 0xffffffff).toString(36)).join('');
  }
  return `w${now().toString(36)}-${tail}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64).padEnd(8, '0');
}

export const backoffMs = (attempts: number): number =>
  Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1));

export type FailureKind = 'retry' | 'reject';

/** Decide from an error (ApiError-like: `status` present when the server answered). */
export function classifyFailure(err: unknown): FailureKind {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') return 'retry'; // fetch failed: offline, DNS, CORS, timeout, abort
  if (status >= 500 || status === 408 || status === 425 || status === 429 || status === 401 || status === 403) return 'retry';
  if (status >= 400) return 'reject';
  return 'retry'; // unexpected 3xx etc.: never drop data
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function loadQueue(storage: StorageLike | null | undefined, userId: string | null | undefined): QueuedWorkout[] {
  if (!storage || !userId) return [];
  try {
    const text = storage.getItem(queueKey(userId));
    if (!text) return [];
    const raw = JSON.parse(text) as unknown;
    if (!isObj(raw) || raw.version !== QUEUE_VERSION || !Array.isArray(raw.items)) return [];
    return raw.items
      .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.clientId === 'string' && isObj(e.payload))
      .map((e): QueuedWorkout => ({
        clientId: e.clientId as string,
        payload: e.payload as Record<string, unknown>,
        title: typeof e.title === 'string' ? e.title : 'Workout',
        createdAt: typeof e.createdAt === 'number' ? e.createdAt : 0,
        attempts: typeof e.attempts === 'number' ? e.attempts : 0,
        nextAttemptAt: typeof e.nextAttemptAt === 'number' ? e.nextAttemptAt : 0,
        status: e.status === 'rejected' ? 'rejected' : 'pending',
        ...(typeof e.error === 'string' ? { error: e.error } : {}),
      }))
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export function saveQueue(storage: StorageLike | null | undefined, userId: string, items: QueuedWorkout[]): boolean {
  if (!storage || !userId) return false;
  try {
    if (items.length === 0) storage.removeItem(queueKey(userId));
    else storage.setItem(queueKey(userId), JSON.stringify({ version: QUEUE_VERSION, items }));
    return true;
  } catch {
    return false;
  }
}

/** Adds (or keeps the existing entry for the same clientId). Returns false when it could not be persisted. */
export function enqueue(storage: StorageLike | null | undefined, userId: string, entry: QueuedWorkout): boolean {
  const items = loadQueue(storage, userId);
  if (items.some((i) => i.clientId === entry.clientId)) return true;
  return saveQueue(storage, userId, [...items, entry]);
}

function update(storage: StorageLike | null | undefined, userId: string, clientId: string, fn: (e: QueuedWorkout) => QueuedWorkout | null): void {
  const items = loadQueue(storage, userId);
  const next: QueuedWorkout[] = [];
  for (const e of items) {
    if (e.clientId !== clientId) next.push(e);
    else {
      const r = fn(e);
      if (r) next.push(r);
    }
  }
  saveQueue(storage, userId, next);
}

export const removeEntry = (storage: StorageLike | null | undefined, userId: string, clientId: string) =>
  update(storage, userId, clientId, () => null);

export const pendingEntries = (items: QueuedWorkout[]) => items.filter((i) => i.status === 'pending');
export const rejectedEntries = (items: QueuedWorkout[]) => items.filter((i) => i.status === 'rejected');
export const dueEntries = (items: QueuedWorkout[], now: number, force = false) =>
  pendingEntries(items).filter((i) => force || i.nextAttemptAt <= now);

export type AttemptOutcome =
  | { kind: 'synced'; clientId: string; result: unknown }
  | { kind: 'retry'; clientId: string; message: string }
  | { kind: 'rejected'; clientId: string; message: string };

export interface RunnerOptions {
  storage: StorageLike | null | undefined;
  userId: string;
  send: (payload: Record<string, unknown>) => Promise<unknown>;
  now?: () => number;
}

/** Try one queued entry. Persists the outcome (remove / backoff / rejected). Never throws. */
export async function attemptEntry(opts: RunnerOptions, entry: QueuedWorkout): Promise<AttemptOutcome> {
  const now = opts.now ?? Date.now;
  try {
    const result = await opts.send(entry.payload);
    removeEntry(opts.storage, opts.userId, entry.clientId);
    return { kind: 'synced', clientId: entry.clientId, result };
  } catch (err) {
    const message = err instanceof Error && err.message ? err.message : 'Could not reach the server.';
    if (classifyFailure(err) === 'reject') {
      update(opts.storage, opts.userId, entry.clientId, (e) => ({
        ...e, status: 'rejected', attempts: e.attempts + 1, error: message,
      }));
      return { kind: 'rejected', clientId: entry.clientId, message };
    }
    update(opts.storage, opts.userId, entry.clientId, (e) => ({
      ...e, attempts: e.attempts + 1, nextAttemptAt: now() + backoffMs(e.attempts + 1), error: message,
    }));
    return { kind: 'retry', clientId: entry.clientId, message };
  }
}

/** Process every due entry oldest first; stops at the first network-level failure (the rest would fail too). */
export async function processQueue(
  opts: RunnerOptions & { force?: boolean; skip?: (clientId: string) => boolean },
): Promise<AttemptOutcome[]> {
  const now = opts.now ?? Date.now;
  const outcomes: AttemptOutcome[] = [];
  for (const entry of dueEntries(loadQueue(opts.storage, opts.userId), now(), opts.force)) {
    if (opts.skip?.(entry.clientId)) continue;
    const o = await attemptEntry(opts, entry);
    outcomes.push(o);
    if (o.kind === 'retry') break;
  }
  return outcomes;
}

// ---------- runner (stateful wrapper with subscriptions) ----------
export type SyncPhase = 'idle' | 'queued' | 'syncing' | 'synced';
export interface SyncState {
  pending: number;
  rejected: QueuedWorkout[];
  syncing: boolean;
  /** Epoch ms of the last successful sync (for the brief 'Synced' chip). */
  lastSyncedAt: number | null;
}

export type SubmitOutcome =
  | { status: 'synced'; clientId: string; result: unknown }
  | { status: 'queued'; clientId: string; message: string }
  | { status: 'rejected'; clientId: string; message: string }
  | { status: 'storage_failed'; clientId: string; message: string };

export class SyncRunner {
  private opts: RunnerOptions | null = null;
  private inFlight = new Set<string>();
  private flushing: Promise<AttemptOutcome[]> | null = null;
  private listeners = new Set<() => void>();
  private syncedListeners = new Set<(o: { clientId: string; result: unknown }) => void>();
  private state: SyncState = { pending: 0, rejected: [], syncing: false, lastSyncedAt: null };
  private timer: ReturnType<typeof setInterval> | null = null;

  /** (Re)bind to a user. Pass null to stop. */
  configure(opts: RunnerOptions | null): void {
    this.opts = opts;
    this.refresh();
    this.syncTimer();
  }

  getState = (): SyncState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  onSynced(fn: (o: { clientId: string; result: unknown }) => void): () => void {
    this.syncedListeners.add(fn);
    return () => this.syncedListeners.delete(fn);
  }

  private set(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Re-read the persisted queue into state. */
  refresh(): void {
    const items = this.opts ? loadQueue(this.opts.storage, this.opts.userId) : [];
    this.set({ pending: pendingEntries(items).length, rejected: rejectedEntries(items) });
    this.syncTimer();
  }

  private syncTimer() {
    const need = !!this.opts && this.state.pending > 0;
    if (need && !this.timer) {
      this.timer = setInterval(() => void this.flush(), POLL_INTERVAL_MS);
    } else if (!need && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private handle(o: AttemptOutcome) {
    if (o.kind === 'synced') {
      this.set({ lastSyncedAt: (this.opts?.now ?? Date.now)() });
      this.syncedListeners.forEach((l) => l({ clientId: o.clientId, result: o.result }));
    }
  }

  /** Retry due entries (all of them with force: used by the 'online' event). Concurrent calls share one pass. */
  flush(force = false): Promise<AttemptOutcome[]> {
    const opts = this.opts;
    if (!opts) return Promise.resolve([]);
    if (this.flushing) return this.flushing;
    if (dueEntries(loadQueue(opts.storage, opts.userId), (opts.now ?? Date.now)(), force).length === 0) return Promise.resolve([]);
    this.set({ syncing: true });
    this.flushing = processQueue({
      ...opts,
      force,
      skip: (id) => this.inFlight.has(id),
    })
      .then((outcomes) => {
        outcomes.forEach((o) => this.handle(o));
        return outcomes;
      })
      .finally(() => {
        this.flushing = null;
        this.set({ syncing: this.inFlight.size > 0 });
        this.refresh();
      });
    return this.flushing;
  }

  /**
   * Save a freshly finished workout: persist it first (so nothing can be lost), then try once immediately.
   * A definitive rejection is returned to the caller (and not kept in the queue: the draft is still theirs to fix).
   */
  async submit(payload: Record<string, unknown> & { clientId: string }, title: string): Promise<SubmitOutcome> {
    const opts = this.opts;
    const clientId = payload.clientId;
    if (!opts) return { status: 'storage_failed', clientId, message: 'Not signed in.' };
    const now = (opts.now ?? Date.now)();
    const persisted = enqueue(opts.storage, opts.userId, {
      clientId, payload, title, createdAt: now, attempts: 0, nextAttemptAt: now, status: 'pending',
    });
    this.refresh();
    this.inFlight.add(clientId);
    this.set({ syncing: true });
    let outcome: AttemptOutcome;
    try {
      outcome = persisted
        ? await attemptEntry(opts, { clientId, payload, title, createdAt: now, attempts: 0, nextAttemptAt: now, status: 'pending' })
        : await this.sendWithoutStorage(opts, payload, clientId);
    } finally {
      this.inFlight.delete(clientId);
      this.set({ syncing: this.inFlight.size > 0 || this.flushing !== null });
    }
    if (outcome.kind === 'rejected') removeEntry(opts.storage, opts.userId, clientId);
    this.refresh();
    this.handle(outcome);
    if (outcome.kind === 'synced') return { status: 'synced', clientId, result: outcome.result };
    if (outcome.kind === 'rejected') return { status: 'rejected', clientId, message: outcome.message };
    if (!persisted) return { status: 'storage_failed', clientId, message: outcome.message };
    return { status: 'queued', clientId, message: outcome.message };
  }

  private async sendWithoutStorage(opts: RunnerOptions, payload: Record<string, unknown>, clientId: string): Promise<AttemptOutcome> {
    try {
      return { kind: 'synced', clientId, result: await opts.send(payload) };
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : 'Could not reach the server.';
      return { kind: classifyFailure(err) === 'reject' ? 'rejected' : 'retry', clientId, message };
    }
  }

  /** Remove a rejected entry the athlete has read. */
  dismiss(clientId: string): void {
    if (!this.opts) return;
    removeEntry(this.opts.storage, this.opts.userId, clientId);
    this.refresh();
  }

  dispose(): void {
    this.opts = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.listeners.clear();
    this.syncedListeners.clear();
  }
}

export const syncRunner = new SyncRunner();

/** Wire the browser triggers (online, focus/visible). The 30 s interval is managed by the runner while non-empty. */
export function attachBrowserTriggers(runner: SyncRunner, win: Window = window): () => void {
  const onOnline = () => void runner.flush(true);
  const onFocus = () => void runner.flush(false);
  const onVisible = () => {
    if (win.document.visibilityState === 'visible') void runner.flush(false);
  };
  win.addEventListener('online', onOnline);
  win.addEventListener('focus', onFocus);
  win.document.addEventListener('visibilitychange', onVisible);
  return () => {
    win.removeEventListener('online', onOnline);
    win.removeEventListener('focus', onFocus);
    win.document.removeEventListener('visibilitychange', onVisible);
  };
}
