/**
 * Pure logic for the native active-workout screen: the persisted in-progress draft, timestamp-based timers,
 * set-detail validation (RIR, tempo, actual rest) and the POST /workouts payload. No React, no storage here.
 */
import type { LoggedExercise, LoggedSet, LoggedSetType, WorkoutPlan } from '../types/repwise.ts';

export const DRAFT_VERSION = 1;

/** `LoggedSet` with the API-level set type (includes 'restpause'). `SetType` itself is left unchanged for the web UI. */
/** Repetitions and weight are missing until the person enters them. */
export type DraftSet = Omit<LoggedSet, 'type' | 'reps' | 'weightKg'> & { type?: LoggedSetType; reps?: number; weightKg?: number };
export type DraftItem = Omit<LoggedExercise, 'sets'> & { key: string; restSec: number; sets: DraftSet[] };

export interface TimerState {
  /** Seconds accumulated before the current running segment. */
  baseSec: number;
  /** Epoch ms when the running segment started; null while paused. */
  runningSince: number | null;
}
export interface RestState {
  /** Epoch ms the rest ends; null when not resting or frozen by a pause. */
  endsAt: number | null;
  /** Remaining ms while paused. */
  frozenMs: number | null;
  /** Full length of this rest, for the progress ring. */
  totalSec?: number;
}

export interface WorkoutDraft {
  v: typeof DRAFT_VERSION;
  userId: string;
  planId: string;
  plan: WorkoutPlan;
  startedAt: number;
  savedAt: number;
  /** Created once at finish and kept, so every retry of the same workout carries the same id. */
  clientId?: string;
  items: DraftItem[];
  exIndex: number;
  notes: string;
  timer: TimerState;
  rest: RestState;
  /** Epoch ms the last set was ticked done (used for actualRestSec). */
  lastSetDoneAt: number | null;
  detailsOpen: string[];
}

// ---------- timers (Date.now deltas, so backgrounding or a restart never loses time) ----------
export const elapsedSec = (t: TimerState, now: number): number =>
  Math.max(0, Math.floor(t.baseSec + (t.runningSince === null ? 0 : Math.max(0, now - t.runningSince) / 1000)));
export const pauseTimer = (t: TimerState, now: number): TimerState =>
  t.runningSince === null ? t : { baseSec: elapsedSec(t, now), runningSince: null };
export const resumeTimer = (t: TimerState, now: number): TimerState =>
  t.runningSince === null ? { baseSec: t.baseSec, runningSince: now } : t;

export const NO_REST: RestState = { endsAt: null, frozenMs: null };
export const startRest = (sec: number, now: number): RestState => ({ endsAt: now + Math.max(0, sec) * 1000, frozenMs: null, totalSec: Math.max(0, sec) });
export const restLeftMs = (r: RestState, now: number): number =>
  r.frozenMs !== null ? Math.max(0, r.frozenMs) : r.endsAt === null ? 0 : Math.max(0, r.endsAt - now);
export const restLeftSec = (r: RestState, now: number): number => Math.ceil(restLeftMs(r, now) / 1000);
export function addRest(r: RestState, sec: number, now: number): RestState {
  const left = restLeftMs(r, now) + sec * 1000;
  if (left <= 0) return NO_REST; // shortened to nothing: the rest is over
  const totalSec = Math.max(r.totalSec ?? 0, Math.ceil(left / 1000));
  return r.frozenMs !== null ? { endsAt: null, frozenMs: left, totalSec } : { endsAt: now + left, frozenMs: null, totalSec };
}
export const pauseRest = (r: RestState, now: number): RestState =>
  r.endsAt === null ? r : { ...r, endsAt: null, frozenMs: restLeftMs(r, now) };
export const resumeRest = (r: RestState, now: number): RestState =>
  r.frozenMs === null ? r : r.frozenMs > 0 ? { ...r, endsAt: now + r.frozenMs, frozenMs: null } : NO_REST;

export const MAX_ACTUAL_REST_SEC = 1800;
/** Seconds since the previous set was completed, or undefined when unknown / implausible (over 30 min, or the clock went back). */
export function actualRestSince(lastDoneAt: number | null, now: number): number | undefined {
  if (lastDoneAt === null) return undefined;
  const s = Math.round((now - lastDoneAt) / 1000);
  return s >= 0 && s <= MAX_ACTUAL_REST_SEC ? s : undefined;
}

// ---------- set detail validation ----------
const TEMPO_RE = /^[0-9X]-[0-9X]-[0-9X]-[0-9X]$/;
/** Empty is fine (undefined). "3110" and "3 1 1 0" are accepted and formatted as 3-1-1-0. */
export function normalizeTempo(raw: string | undefined | null): { ok: true; value?: string } | { ok: false } {
  const s = (raw ?? '').trim().toUpperCase().replace(/[\s.]+/g, '-').replace(/-+/g, '-');
  if (!s) return { ok: true };
  const dashed = /^[0-9X]{4}$/.test(s) ? s.split('').join('-') : s;
  return TEMPO_RE.test(dashed) ? { ok: true, value: dashed } : { ok: false };
}
export const isValidTempo = (raw: string | undefined | null): boolean => normalizeTempo(raw).ok;

/** RIR as typed: whole number 0-10, else undefined. */
export function parseRir(raw: string): number | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n) : undefined;
}

/** What a set still needs before it counts as done. 0 kg is fine; no weight at all is a question for the person, not a 0. */
export function missingInSet(s: { reps?: number; weightKg?: number }): { field: 'reps' | 'weight'; message: string } | null {
  if (s.reps === undefined || s.reps < 1) return { field: 'reps', message: 'enter your reps first.' };
  if (s.weightKg === undefined) return { field: 'weight', message: 'enter the weight, or 0 if you used none.' };
  return null;
}

// ---------- ids ----------
export const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const isValidClientId = (id: unknown): id is string => typeof id === 'string' && CLIENT_ID_RE.test(id);
export function makeClientId(now: number = Date.now(), rand: () => number = Math.random): string {
  const part = () => Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0');
  return `rw-${now.toString(36)}-${part()}${part()}`;
}

// ---------- payload ----------
export interface BuildError {
  exerciseIndex: number;
  setIndex: number;
  message: string;
}
export const isWarmup = (s: Pick<DraftSet, 'type'>): boolean => s.type === 'warmup';
export const hasWorkingSet = (items: DraftItem[]): boolean =>
  items.some((e) => e.sets.some((s) => s.completed && !isWarmup(s)));

/** The exact POST /api/workouts body. Invalid tempo is reported instead of being silently dropped. */
export function buildWorkoutBody(args: {
  planId: string;
  title: string;
  items: DraftItem[];
  notes: string;
  durationSec: number;
  clientId: string;
  completedAt: string;
}): { body: Record<string, unknown>; errors: BuildError[] } {
  const errors: BuildError[] = [];
  const exercises = args.items.map((item, ei) => {
    const { key: _k, restSec: _r, note, ...rest } = item;
    return {
      ...rest,
      ...(note?.trim() ? { note: note.trim().slice(0, 300) } : {}),
      sets: item.sets.map((st, si) => {
        const tempo = normalizeTempo(st.tempo);
        const gap = st.completed ? missingInSet(st) : null;
        if (gap) errors.push({ exerciseIndex: ei, setIndex: si, message: `${item.exerciseName}, set ${si + 1}: ${gap.message}` });
        if (!tempo.ok) errors.push({ exerciseIndex: ei, setIndex: si, message: `Tempo on ${item.exerciseName} set ${si + 1} should look like 3-1-1-0.` });
        const out: Record<string, unknown> = {
          setNumber: si + 1,
          type: st.type ?? 'normal',
          // A set that was not done is stored without numbers of its own; a done one is checked below.
          reps: st.reps ?? 0,
          weightKg: st.weightKg ?? 0,
          completed: st.completed,
        };
        if (st.rpe && st.rpe >= 1 && st.rpe <= 10) out.rpe = st.rpe;
        if (st.rir !== undefined && st.rir >= 0 && st.rir <= 10) out.rir = Math.round(st.rir);
        if (tempo.ok && tempo.value) out.tempo = tempo.value;
        if (st.actualRestSec !== undefined && st.actualRestSec >= 0 && st.actualRestSec <= MAX_ACTUAL_REST_SEC) out.actualRestSec = Math.round(st.actualRestSec);
        return out;
      }),
    };
  });
  return {
    body: {
      planId: args.planId,
      title: args.title,
      durationSec: Math.max(60, Math.round(args.durationSec)),
      exercises,
      notes: args.notes,
      clientId: args.clientId,
      completedAt: args.completedAt,
    },
    errors,
  };
}

/** Quick local totals for the "saved offline" finish screen (the server computes the real ones). */
export function localSummary(items: DraftItem[]): { sets: number; reps: number; volumeKg: number } {
  let sets = 0, reps = 0, volumeKg = 0;
  for (const e of items) for (const s of e.sets) {
    if (!s.completed || isWarmup(s)) continue;
    sets += 1;
    reps += s.reps ?? 0;
    volumeKg += (s.reps ?? 0) * (s.weightKg ?? 0);
  }
  return { sets, reps, volumeKg: Math.round(volumeKg) };
}

// ---------- persistence ----------
export function serializeDraft(d: WorkoutDraft): string {
  return JSON.stringify(d);
}
/** null for missing, corrupt, other-version or other-user data. */
export function parseDraft(raw: string | null, userId: string): WorkoutDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<WorkoutDraft>;
    if (!d || d.v !== DRAFT_VERSION || d.userId !== userId) return null;
    if (typeof d.planId !== 'string' || !d.plan || !Array.isArray(d.items) || d.items.length === 0) return null;
    for (const it of d.items) {
      if (!it || typeof it.exerciseId !== 'string' || typeof it.key !== 'string' || !Array.isArray(it.sets)) return null;
    }
    return {
      v: DRAFT_VERSION,
      userId,
      planId: d.planId,
      plan: d.plan,
      startedAt: typeof d.startedAt === 'number' ? d.startedAt : Date.now(),
      savedAt: typeof d.savedAt === 'number' ? d.savedAt : Date.now(),
      clientId: isValidClientId(d.clientId) ? d.clientId : undefined,
      items: d.items,
      exIndex: Math.min(Math.max(0, Math.floor(d.exIndex ?? 0)), d.items.length - 1),
      notes: typeof d.notes === 'string' ? d.notes : '',
      timer: d.timer && typeof d.timer.baseSec === 'number' ? { baseSec: d.timer.baseSec, runningSince: typeof d.timer.runningSince === 'number' ? d.timer.runningSince : null } : { baseSec: 0, runningSince: null },
      rest: d.rest && typeof d.rest === 'object' ? { endsAt: typeof d.rest.endsAt === 'number' ? d.rest.endsAt : null, frozenMs: typeof d.rest.frozenMs === 'number' ? d.rest.frozenMs : null, ...(typeof d.rest.totalSec === 'number' ? { totalSec: d.rest.totalSec } : {}) } : NO_REST,
      lastSetDoneAt: typeof d.lastSetDoneAt === 'number' ? d.lastSetDoneAt : null,
      detailsOpen: Array.isArray(d.detailsOpen) ? d.detailsOpen.filter((x) => typeof x === 'string') : [],
    };
  } catch {
    return null;
  }
}
export const draftKey = (userId: string): string => `workout_draft_v${DRAFT_VERSION}_${userId}`;

/**
 * A draft restored after the app was closed: if it was last saved a while ago while the clock was running, the app was
 * not necessarily open since, so the clock is frozen at the save time (the person taps Resume) instead of counting hours.
 */
export function settleRestored(d: WorkoutDraft, now: number, idleMs = 10 * 60_000): WorkoutDraft {
  if (d.timer.runningSince === null || now - d.savedAt <= idleMs) return d;
  return { ...d, timer: pauseTimer(d.timer, d.savedAt), rest: pauseRest(d.rest, d.savedAt) };
}
