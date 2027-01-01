/**
 * In-progress workout persistence + timestamp-based timers (pure, storage injected).
 *
 * Timers hold wall-clock milliseconds, never counters, so a throttled/backgrounded tab or a reload still reads the
 * right elapsed time: elapsed = (pausedAt ?? now) - startedAt - pausedTotal.
 *
 * actualRestSec (documented choice): the rest is stored on the set that was rested BEFORE ("rest taken before this
 * set"), i.e. the NEXT set that gets completed. It measures the time from completing the previous set (in the same
 * workout, any exercise) until the athlete starts the next one: pressing "Skip rest" or focusing the next set's
 * inputs ends the rest; otherwise the moment the next set is ticked. Gaps over 30 minutes are not recorded.
 */
import type { LoggedExercise, LoggedSet, WorkoutPlan } from '../types/repwise.ts';

export const DRAFT_VERSION = 1;
export const MAX_REST_SEC = 1800;
/** A draft saved less than this long ago is treated as a plain reload (timer keeps running). */
export const RELOAD_GRACE_MS = 2 * 60_000;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A set that is being filled in: repetitions and weight are missing until the person enters them. */
export type OpenSet = Omit<LoggedSet, 'reps' | 'weightKg'> & { reps?: number; weightKg?: number };
export type DraftExercise = Omit<LoggedExercise, 'sets'> & { key: string; restSec: number; sets: OpenSet[] };

export interface DraftTimers {
  startedAtMs: number;
  /** Set while the workout is paused. */
  pausedAtMs: number | null;
  pausedTotalMs: number;
  /** Wall-clock end of the current rest countdown, null when no rest is running. */
  restEndsAtMs: number | null;
  /** When the most recent set was completed (start of the current rest). */
  lastSetDoneAtMs: number | null;
  /** When the athlete started the next set / skipped rest (end of the measured rest). */
  restEndedAtMs: number | null;
  /** Set while only the rest countdown is paused (the workout clock keeps running). */
  restPausedAtMs?: number | null;
  /** Full length of the current rest, for the progress ring. */
  restTotalSec?: number | null;
}

export interface WorkoutDraft {
  version: typeof DRAFT_VERSION;
  userId: string;
  savedAt: number;
  plan: WorkoutPlan;
  exIndex: number;
  notes: string;
  exercises: DraftExercise[];
  timers: DraftTimers;
}

export const draftKey = (userId: string) => `repwise:workout-draft:v${DRAFT_VERSION}:${userId}`;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (isNum(v) ? v : null);

/** Validates untrusted JSON; returns null for anything that is not a usable v1 draft of `userId`. */
export function validateDraft(raw: unknown, userId: string): WorkoutDraft | null {
  if (!isObj(raw) || raw.version !== DRAFT_VERSION || raw.userId !== userId) return null;
  if (!isObj(raw.plan) || typeof raw.plan.id !== 'string' || !Array.isArray(raw.plan.exercises)) return null;
  if (!Array.isArray(raw.exercises) || raw.exercises.length === 0) return null;
  if (!isObj(raw.timers) || !isNum(raw.timers.startedAtMs)) return null;
  for (const ex of raw.exercises) {
    if (!isObj(ex) || typeof ex.exerciseId !== 'string' || typeof ex.key !== 'string' || !Array.isArray(ex.sets)) return null;
    for (const s of ex.sets) {
      if (!isObj(s) || !(s.reps === undefined || isNum(s.reps)) || !(s.weightKg === undefined || isNum(s.weightKg)) || typeof s.completed !== 'boolean') return null;
    }
  }
  const t = raw.timers;
  return {
    version: DRAFT_VERSION,
    userId,
    savedAt: isNum(raw.savedAt) ? raw.savedAt : 0,
    plan: raw.plan as unknown as WorkoutPlan,
    exIndex: isNum(raw.exIndex) ? Math.max(0, Math.floor(raw.exIndex)) : 0,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    exercises: raw.exercises as unknown as DraftExercise[],
    timers: {
      startedAtMs: t.startedAtMs as number,
      pausedAtMs: numOrNull(t.pausedAtMs),
      pausedTotalMs: isNum(t.pausedTotalMs) ? Math.max(0, t.pausedTotalMs) : 0,
      restEndsAtMs: numOrNull(t.restEndsAtMs),
      lastSetDoneAtMs: numOrNull(t.lastSetDoneAtMs),
      restEndedAtMs: numOrNull(t.restEndedAtMs),
      restPausedAtMs: numOrNull(t.restPausedAtMs),
      restTotalSec: numOrNull(t.restTotalSec),
    },
  };
}

export function loadDraft(storage: StorageLike | null | undefined, userId: string | undefined | null): WorkoutDraft | null {
  if (!storage || !userId) return null;
  try {
    const text = storage.getItem(draftKey(userId));
    if (!text) return null;
    return validateDraft(JSON.parse(text), userId);
  } catch {
    return null;
  }
}

/** Returns false when the write failed (quota, private mode...). Never throws. */
export function saveDraft(storage: StorageLike | null | undefined, draft: WorkoutDraft): boolean {
  if (!storage || !draft.userId) return false;
  try {
    storage.setItem(draftKey(draft.userId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage: StorageLike | null | undefined, userId: string | undefined | null): void {
  if (!storage || !userId) return;
  try {
    storage.removeItem(draftKey(userId));
  } catch {
    /* ignore */
  }
}

/** Number of ticked sets (for the resume prompt). */
export function draftProgress(d: WorkoutDraft): { completedSets: number; totalSets: number } {
  let completedSets = 0;
  let totalSets = 0;
  for (const ex of d.exercises) for (const s of ex.sets) { totalSets++; if (s.completed) completedSets++; }
  return { completedSets, totalSets };
}

// ---------- timers ----------
export function newTimers(now: number): DraftTimers {
  return { startedAtMs: now, pausedAtMs: null, pausedTotalMs: 0, restEndsAtMs: null, lastSetDoneAtMs: null, restEndedAtMs: null, restPausedAtMs: null, restTotalSec: null };
}

export function elapsedSec(t: DraftTimers, now: number): number {
  const end = t.pausedAtMs ?? now;
  return Math.max(0, Math.floor((end - t.startedAtMs - t.pausedTotalMs) / 1000));
}

/** The instant the countdown is measured against: frozen by a workout pause or a rest pause, whichever came first. */
const restRef = (t: DraftTimers, now: number): number => Math.min(t.pausedAtMs ?? now, t.restPausedAtMs ?? Infinity);

/** Whole seconds of rest left (0 when none). While paused the countdown is frozen. */
export function restRemainingSec(t: DraftTimers, now: number): number {
  if (t.restEndsAtMs == null) return 0;
  const ref = restRef(t, now);
  return Math.max(0, Math.ceil((t.restEndsAtMs - ref) / 1000));
}

export function pauseTimers(t: DraftTimers, now: number): DraftTimers {
  return t.pausedAtMs == null ? { ...t, pausedAtMs: now } : t;
}

export function resumeTimers(t: DraftTimers, now: number): DraftTimers {
  if (t.pausedAtMs == null) return t;
  const gap = Math.max(0, now - t.pausedAtMs);
  return {
    ...t,
    pausedAtMs: null,
    pausedTotalMs: t.pausedTotalMs + gap,
    restEndsAtMs: t.restEndsAtMs != null ? t.restEndsAtMs + gap : null,
    restPausedAtMs: t.restPausedAtMs != null ? t.restPausedAtMs + gap : null,
  };
}

/** Pause only the rest countdown; the workout clock keeps running. */
export function pauseRest(t: DraftTimers, now: number): DraftTimers {
  if (t.restPausedAtMs != null || restRemainingSec(t, now) <= 0) return t;
  return { ...t, restPausedAtMs: t.pausedAtMs ?? now };
}

export function resumeRest(t: DraftTimers, now: number): DraftTimers {
  if (t.restPausedAtMs == null) return t;
  const gap = Math.max(0, (t.pausedAtMs ?? now) - t.restPausedAtMs);
  return { ...t, restPausedAtMs: null, restEndsAtMs: t.restEndsAtMs != null ? t.restEndsAtMs + gap : null };
}

/**
 * Timers when a saved draft is reopened: a quick reload keeps counting; after a longer gap (closed browser, crash)
 * the workout is paused at the moment it was last saved so the time away is not counted as training time.
 */
export function timersOnResume(t: DraftTimers, savedAt: number, now: number): DraftTimers {
  if (t.pausedAtMs != null) return t;
  if (savedAt > 0 && now - savedAt > RELOAD_GRACE_MS) return pauseTimers(t, savedAt);
  return t;
}

export function startRest(t: DraftTimers, now: number, restSec: number): DraftTimers {
  return { ...t, restPausedAtMs: null, restTotalSec: restSec > 0 ? restSec : null, restEndsAtMs: restSec > 0 ? now + restSec * 1000 : null };
}

export function addRest(t: DraftTimers, now: number, sec: number): DraftTimers {
  const ref = restRef(t, now);
  const base = t.restEndsAtMs != null && t.restEndsAtMs > ref ? t.restEndsAtMs : ref;
  const end = base + sec * 1000;
  if (end <= ref) return endRest(t, now); // shortened to nothing: the rest is over
  return { ...t, restEndsAtMs: end, restTotalSec: Math.max(t.restTotalSec ?? 0, Math.ceil((end - ref) / 1000)) };
}

/** The athlete starts the next set (focus on its inputs) or skips the rest: the measured rest ends. */
export function endRest(t: DraftTimers, now: number): DraftTimers {
  const cleared = { ...t, restEndsAtMs: null, restPausedAtMs: null, restTotalSec: null };
  return t.lastSetDoneAtMs == null ? cleared : { ...cleared, restEndedAtMs: t.restEndedAtMs ?? now };
}

/** Same as endRest but keeps a running countdown (used when only the measurement should stop). */
export function markNextSetStarted(t: DraftTimers, now: number): DraftTimers {
  if (t.lastSetDoneAtMs == null || t.restEndedAtMs != null) return t;
  return { ...t, restEndedAtMs: now };
}

/**
 * A set was just completed at `now`. Returns the rest to store on THIS set (the rest taken before it) and the new
 * timers (rest countdown for the next set, measurement restarted).
 */
export function completeSet(
  t: DraftTimers,
  now: number,
  nextRestSec: number,
): { timers: DraftTimers; actualRestSec?: number } {
  let actualRestSec: number | undefined;
  if (t.lastSetDoneAtMs != null) {
    const end = Math.min(now, t.restEndedAtMs ?? now);
    const sec = Math.round((end - t.lastSetDoneAtMs - pausedWithin(t, t.lastSetDoneAtMs, end)) / 1000);
    if (sec >= 0 && sec <= MAX_REST_SEC) actualRestSec = sec;
  }
  return {
    actualRestSec,
    timers: {
      ...t,
      lastSetDoneAtMs: now,
      restEndedAtMs: null,
      restEndsAtMs: nextRestSec > 0 ? now + nextRestSec * 1000 : null,
      restPausedAtMs: null,
      restTotalSec: nextRestSec > 0 ? nextRestSec : null,
    },
  };
}

// Paused time inside [from, to] is only known for the open pause; closed pauses are folded into pausedTotalMs.
function pausedWithin(t: DraftTimers, from: number, to: number): number {
  if (t.pausedAtMs != null && t.pausedAtMs < to) return to - Math.max(from, t.pausedAtMs);
  return 0;
}

/** localStorage when usable (can throw or be absent in private windows, SSR, tests). */
export function browserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const k = '__repwise_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null;
  }
}
