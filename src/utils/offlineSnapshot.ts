/**
 * What the app needs to open without a connection: the account, plans, recent workouts and the exercise library as they were at the last visit.
 * Kept only on the device, written after every successful load, removed at sign-out. Pure logic; each client brings its own storage.
 */
import type { BodyMeasurement, Exercise, PersonalRecord, User, WorkoutPlan, WorkoutSession } from '../types/repwise.ts';

export interface AccountSnapshot { user: User; plans: WorkoutPlan[]; sessions: WorkoutSession[]; personalRecords: PersonalRecord[]; measurements: BodyMeasurement[] }
export interface SnapshotStore { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void>; remove(key: string): Promise<void> }

export const ACCOUNT_KEY = 'offline-account', LIBRARY_KEY = 'offline-library';
const VERSION = 1;
export const MAX_AGE_MS = 60 * 86_400_000;
export const KEEP_SESSIONS = 120, KEEP_MEASUREMENTS = 120;

/** No answer at all, or a server that is down. An answer such as 401 is a real one and must not open old data. */
export const isUnreachable = (err: unknown): boolean => {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status !== 'number' || status === 0 || status >= 500;
};

export async function saveAccount(store: SnapshotStore, a: AccountSnapshot, now = Date.now()): Promise<void> {
  const data: AccountSnapshot = { ...a, sessions: a.sessions.slice(0, KEEP_SESSIONS), measurements: a.measurements.slice(-KEEP_MEASUREMENTS) };
  await store.set(ACCOUNT_KEY, JSON.stringify({ v: VERSION, at: now, data })).catch(() => undefined);
}
export async function saveLibrary(store: SnapshotStore, exercises: Exercise[], now = Date.now()): Promise<void> {
  if (exercises.length) await store.set(LIBRARY_KEY, JSON.stringify({ v: VERSION, at: now, data: exercises })).catch(() => undefined);
}
export async function clearSnapshot(store: SnapshotStore): Promise<void> {
  await store.remove(ACCOUNT_KEY).catch(() => undefined); // the library is the same for everyone and may stay
}

async function read<T>(store: SnapshotStore, key: string, now: number): Promise<T | null> {
  try {
    const raw = await store.get(key);
    const x = raw ? (JSON.parse(raw) as { v?: number; at?: number; data?: T }) : null;
    return x?.v === VERSION && typeof x.at === 'number' && now - x.at < MAX_AGE_MS && x.data ? x.data : null;
  } catch {
    return null;
  }
}

/** Both parts, or nothing: plans without exercises, or the reverse, would open half an app. */
export async function loadSnapshot(store: SnapshotStore, now = Date.now()): Promise<(AccountSnapshot & { exercises: Exercise[] }) | null> {
  const [account, exercises] = await Promise.all([read<AccountSnapshot>(store, ACCOUNT_KEY, now), read<Exercise[]>(store, LIBRARY_KEY, now)]);
  if (!account?.user?.id || !account.user.profile?.onboardingCompleted || !Array.isArray(account.plans) || !Array.isArray(account.sessions) || !Array.isArray(exercises) || !exercises.length) return null;
  const { user } = account, ended = user.planTier === 'pro' && user.proUntil && Date.parse(user.proUntil) < now;
  return {
    user: ended ? { ...user, planTier: 'free' } : user,
    plans: account.plans, sessions: account.sessions, exercises,
    personalRecords: account.personalRecords ?? [], measurements: account.measurements ?? [],
  };
}
