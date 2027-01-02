/**
 * The last good answer to each question this person asked the server. A screen shows it at once and replaces it when the new one arrives, so
 * coming back to a page never starts from an empty one. Shared by the website and the phone app; each brings its own storage.
 *
 * Held in memory. A few answers that fill the first screens are also kept on the device for the next launch, and removed at sign-out.
 */
import type { SnapshotStore } from './offlineSnapshot.ts';

export const ANSWERS_KEY = 'offline-answers';
const VERSION = 1, MOST = 120, KEEP_MS = 7 * 86_400_000;
/** What the first screens are made of. Everything else is only remembered until the app is closed. */
const ON_DEVICE = /^\/api\/(today|gamification\/summary|recovery\/readiness|training\/recommendations|exercises\/prefs|cardio\/summary|nutrition\/(log|water)|progress\/(activity|insights))(\?|$)/;
/** About the current day: yesterday's would be wrong, not just old. */
const OF_TODAY = /^\/api\/(today|recovery\/readiness)(\?|$)/;
/** Not worth remembering: who is signed in is asked every time, and these live in the app's own state. */
const SKIP = /^\/api\/(auth|account|admin|ai|subscriptions|public|notifications|exercises$|content$|plans$|workouts(\?|$)|nutrition\/foods)/;

interface Answer { at: number; data: unknown }
const answers = new Map<string, Answer>();
let changed: (() => void) | null = null;

const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const usable = (url: string, a: Answer | undefined, now: number): a is Answer => !!a && now - a.at < KEEP_MS && (!OF_TODAY.test(url) || day(a.at) === day(now));

/** The last answer to this address, or null. Use it as the first value of a screen; always ask again as well. */
export function lastAnswer<T>(url: string | null, now = Date.now()): T | null {
  const a = url ? answers.get(url) : undefined;
  return url && usable(url, a, now) ? (a.data as T) : null;
}
export function remember(url: string, data: unknown, now = Date.now()): void {
  if (SKIP.test(url)) return;
  answers.delete(url); // newest last, so the oldest drop out first
  answers.set(url, { at: now, data });
  for (const k of answers.keys()) { if (answers.size <= MOST) break; answers.delete(k); }
  if (ON_DEVICE.test(url)) changed?.();
}

const family = (url: string) => /^\/api\/([a-z-]+)/.exec(url)?.[1] ?? '';
/** Catalogues and lists of people that training or eating does not change. */
const UNMOVED = /^\/api\/(meals\?|exercises|leaderboard\/(friends|profile))/;
/** Anything that earns points also moves level, badges, challenges, goals and the home screen. */
const MOVES_MUCH = new Set(['workouts', 'cardio', 'nutrition', 'meals', 'mobility', 'duels', 'challenges', 'progress', 'recovery', 'training', 'plans', 'food']);
/** Small notes the app makes for itself: nothing on a screen depends on them. */
const QUIET = /^\/api\/(exercises\/recent|gamification\/celebrations|notifications)/;
/** Call after something was changed: answers that may be wrong now are dropped, so an old number is never shown after a new one. */
let changes = 0;
/** Goes up with every change that was saved. A list that was asked for before a change and arrives after it may not know about it. */
export const changeCount = (): number => changes;
export function forgetAfter(url: string): void {
  if (QUIET.test(url)) return;
  changes += 1;
  const f = family(url);
  if (f === 'profile') return forgetAll();
  for (const k of [...answers.keys()]) if (family(k) === f || family(k) === 'today' || (MOVES_MUCH.has(f) && !UNMOVED.test(k))) answers.delete(k);
  changed?.();
}
export function forgetAll(): void {
  answers.clear();
  changed?.();
}

// ---------- on the device ----------
export async function loadAnswers(store: SnapshotStore, userId: string, now = Date.now()): Promise<void> {
  try {
    const x = JSON.parse((await store.get(ANSWERS_KEY)) ?? 'null') as { v?: number; user?: string; list?: Array<[string, Answer]> } | null;
    if (x?.v !== VERSION || x.user !== userId || !Array.isArray(x.list)) return;
    for (const [k, a] of x.list) if (typeof k === 'string' && ON_DEVICE.test(k) && usable(k, a, now) && !answers.has(k)) answers.set(k, a);
  } catch { /* nothing usable: the screens load as usual */ }
}
/** Keeps the device copy in step until the returned function is called. Waits a moment, because a screen asks several questions at once. */
export function keepAnswers(store: SnapshotStore, userId: string, waitMs = 1500): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    const list = [...answers].filter(([k]) => ON_DEVICE.test(k));
    void store.set(ANSWERS_KEY, JSON.stringify({ v: VERSION, user: userId, list })).catch(() => undefined);
  };
  changed = () => { timer ??= setTimeout(save, waitMs); };
  return () => { if (timer) clearTimeout(timer); changed = null; };
}
export async function dropAnswers(store: SnapshotStore): Promise<void> {
  answers.clear();
  await store.remove(ANSWERS_KEY).catch(() => undefined);
}
