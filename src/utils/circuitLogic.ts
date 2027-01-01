import type { CircuitConfig, CircuitIntensity, PlannedExercise, WorkoutPlan, WorkoutSession } from '../types/repwise.ts';

/** Pure state machine + helpers for circuits (builder estimates, runner, POST /workouts payload). */

export const SECONDS_PER_REP = 3;
/** Rough pace for distance stations (about 12 km/h) used only for the duration estimate. */
export const SECONDS_PER_METRE = 0.3;
export const INTENSITIES: CircuitIntensity[] = ['easy', 'moderate', 'hard', 'max'];

export const CIRCUIT_LIMITS = {
  minStations: 2,
  maxStations: 12,
  minRounds: 1,
  maxRounds: 20,
  maxRestExercise: 300,
  maxRestRound: 600,
} as const;

export type StationMode = 'reps' | 'time' | 'distance';

export interface Station {
  exerciseId: string;
  name: string;
  mode: StationMode;
  targetReps: number;
  durationSec: number;
  distanceM: number;
  weightKg: number;
  muscleGroup?: string;
}

export const clampInt = (n: unknown, min: number, max: number, fallback = min): number => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
};

export function stationFromPlanned(pe: PlannedExercise): Station {
  const dur = Number(pe.durationSec) > 0 ? Math.round(Number(pe.durationSec)) : 0;
  const dist = !dur && Number(pe.distanceM) > 0 ? Math.round(Number(pe.distanceM)) : 0;
  return {
    exerciseId: pe.exerciseId,
    name: pe.exerciseName,
    mode: dur ? 'time' : dist ? 'distance' : 'reps',
    targetReps: clampInt(Number.parseInt(pe.reps, 10) || 10, 1, 1000, 10),
    durationSec: dur,
    distanceM: dist,
    weightKg: Number(pe.suggestedWeightKg) > 0 ? Number(pe.suggestedWeightKg) : 0,
    muscleGroup: pe.targetMuscles?.[0],
  };
}

type Target = 'targetReps' | 'durationSec' | 'distanceM' | 'weightKg';
/** A station being edited: a number that was cleared is missing until the person gives another. */
export type StationDraft = Omit<Station, Target> & Partial<Pick<Station, Target>>;
/** The two modes that are not in use start from the same numbers as a new exercise. */
export const stationDraft = (s: Station): StationDraft => ({ ...s, targetReps: s.targetReps || 10, durationSec: s.durationSec || 30, distanceM: s.distanceM || 200, weightKg: s.weightKg || undefined });
/** Missing numbers become 0, which validateCircuitDraft explains. They never become a made-up target. */
export const stationFromDraft = (s: StationDraft): Station => ({ ...s, targetReps: s.targetReps ?? 0, durationSec: s.durationSec ?? 0, distanceM: s.distanceM ?? 0, weightKg: s.weightKg ?? 0 });

export function stationsFromPlan(plan: Pick<WorkoutPlan, 'exercises'>): Station[] {
  return plan.exercises.map(stationFromPlanned);
}

/** Human label for a station target: "12 reps", "45 s", "200 m". */
export function targetLabel(s: Station): string {
  if (s.mode === 'time') return `${s.durationSec} s`;
  if (s.mode === 'distance') return `${s.distanceM} m`;
  return `${s.targetReps} reps`;
}

export function stationSeconds(s: Pick<Station, 'mode' | 'targetReps' | 'durationSec' | 'distanceM'>): number {
  if (s.mode === 'time') return s.durationSec;
  if (s.mode === 'distance') return Math.max(10, Math.round(s.distanceM * SECONDS_PER_METRE));
  return s.targetReps * SECONDS_PER_REP;
}

/** Estimated total seconds: stations x rounds plus rests between exercises and between rounds. */
export function estimateCircuitSeconds(
  stations: Array<Pick<Station, 'mode' | 'targetReps' | 'durationSec' | 'distanceM'>>,
  cfg: Pick<CircuitConfig, 'rounds' | 'restBetweenExercisesSec' | 'restBetweenRoundsSec'>
): number {
  if (stations.length === 0) return 0;
  const work = stations.reduce((a, s) => a + stationSeconds(s), 0);
  const perRound = work + cfg.restBetweenExercisesSec * (stations.length - 1);
  return perRound * cfg.rounds + cfg.restBetweenRoundsSec * Math.max(0, cfg.rounds - 1);
}

export function estimatePlanSeconds(plan: Pick<WorkoutPlan, 'exercises' | 'circuit'>): number {
  if (!plan.circuit) return 0;
  return estimateCircuitSeconds(stationsFromPlan(plan), plan.circuit);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** "about 18 min" style label. */
export function formatEstimate(sec: number): string {
  const min = Math.max(1, Math.round(sec / 60));
  return `~${min} min`;
}

/** Tag text for a past session: null for strength sessions, otherwise e.g. "Circuit · 3 rounds". */
export function circuitSessionLabel(s: Pick<WorkoutSession, 'kind' | 'circuit'>): string | null {
  if (s.kind !== 'circuit') return null;
  const r = s.circuit?.completedRounds;
  if (r === undefined) return 'Circuit';
  return `Circuit · ${r} ${r === 1 ? 'round' : 'rounds'}`;
}

// ---------------------------------------------------------------- runner state machine

export type RunPhase = 'ready' | 'work' | 'rest' | 'finished';
export type RestKind = 'exercise' | 'round';

export interface StationResult {
  status: 'done' | 'skipped';
  reps: number;
  weightKg: number;
  durationSec?: number;
  distanceM?: number;
}

export interface RunnerConfig {
  rounds: number;
  restBetweenExercisesSec: number;
  restBetweenRoundsSec: number;
  intensity: CircuitIntensity;
}

export interface RunnerState {
  stations: Station[];
  config: RunnerConfig;
  phase: RunPhase;
  paused: boolean;
  /** 1-based round and 0-based station index. During rest they point at the station just finished. */
  round: number;
  index: number;
  restKind: RestKind | null;
  /** Seconds left: station countdown for timed stations, rest countdown during rest. */
  remaining: number;
  /** Seconds the current station has been running. */
  stationElapsed: number;
  /** Active (unpaused) seconds since start. */
  activeSec: number;
  results: Record<string, StationResult>;
}

export const slotKey = (round: number, index: number) => `${round}:${index}`;

export function createRunnerState(stations: Station[], config: RunnerConfig): RunnerState {
  return {
    stations,
    config,
    phase: 'ready',
    paused: false,
    round: 1,
    index: 0,
    restKind: null,
    remaining: 0,
    stationElapsed: 0,
    activeSec: 0,
    results: {},
  };
}

export function runnerConfigFromPlan(plan: Pick<WorkoutPlan, 'circuit'>): RunnerConfig {
  const c = plan.circuit;
  return {
    rounds: clampInt(c?.rounds ?? 3, 1, 20, 3),
    restBetweenExercisesSec: clampInt(c?.restBetweenExercisesSec ?? 15, 0, 300, 15),
    restBetweenRoundsSec: clampInt(c?.restBetweenRoundsSec ?? 60, 0, 600, 60),
    intensity: c?.intensity ?? 'moderate',
  };
}

const beginStation = (s: RunnerState, round: number, index: number): RunnerState => {
  const st = s.stations[index];
  return {
    ...s,
    phase: 'work',
    round,
    index,
    restKind: null,
    remaining: st.mode === 'time' ? st.durationSec : 0,
    stationElapsed: 0,
  };
};

/** Where the runner goes after the station at (round,index) is settled. */
function advanceFrom(s: RunnerState, round: number, index: number): RunnerState {
  const n = s.stations.length;
  const last = index >= n - 1;
  if (!last) {
    if (s.config.restBetweenExercisesSec > 0) {
      return { ...s, phase: 'rest', round, index, restKind: 'exercise', remaining: s.config.restBetweenExercisesSec, stationElapsed: 0 };
    }
    return beginStation(s, round, index + 1);
  }
  if (round >= s.config.rounds) return { ...s, phase: 'finished', round, index, restKind: null, remaining: 0 };
  if (s.config.restBetweenRoundsSec > 0) {
    return { ...s, phase: 'rest', round, index, restKind: 'round', remaining: s.config.restBetweenRoundsSec, stationElapsed: 0 };
  }
  return beginStation(s, round + 1, 0);
}

/** The station about to be worked after the current rest ends. */
export function nextPosition(s: RunnerState): { round: number; index: number } | null {
  if (s.phase === 'rest') {
    return s.restKind === 'round' ? { round: s.round + 1, index: 0 } : { round: s.round, index: s.index + 1 };
  }
  return null;
}

function endRest(s: RunnerState): RunnerState {
  const p = nextPosition(s);
  return p ? beginStation(s, p.round, p.index) : s;
}

function settle(s: RunnerState, result: StationResult): RunnerState {
  const withResult = { ...s, results: { ...s.results, [slotKey(s.round, s.index)]: result } };
  return advanceFrom(withResult, s.round, s.index);
}

export type RunnerAction =
  | { type: 'start' }
  | { type: 'tick'; seconds?: number }
  | { type: 'done'; reps?: number; weightKg?: number; distanceM?: number }
  | { type: 'skip' }
  | { type: 'repeat' }
  | { type: 'addRest'; seconds?: number }
  | { type: 'skipRest' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'nextRound' }
  | { type: 'finish' };

const doneResult = (s: RunnerState, a: { reps?: number; weightKg?: number; distanceM?: number }, timedFull: boolean): StationResult => {
  const st = s.stations[s.index];
  const weightKg = Math.min(1000, Math.max(0, Number.isFinite(Number(a.weightKg)) ? Number(a.weightKg) : st.weightKg));
  if (st.mode === 'time') {
    const dur = timedFull ? st.durationSec : Math.min(st.durationSec, Math.max(1, s.stationElapsed));
    return { status: 'done', reps: 0, weightKg, durationSec: dur };
  }
  if (st.mode === 'distance') {
    const d = clampInt(a.distanceM ?? st.distanceM, 1, 50000, st.distanceM);
    return { status: 'done', reps: 0, weightKg, distanceM: d };
  }
  return { status: 'done', reps: clampInt(a.reps ?? st.targetReps, 0, 1000, st.targetReps), weightKg };
};

const skippedResult = (): StationResult => ({ status: 'skipped', reps: 0, weightKg: 0 });

function tickOnce(s: RunnerState): RunnerState {
  if (s.paused || s.phase === 'ready' || s.phase === 'finished') return s;
  const next = { ...s, activeSec: s.activeSec + 1 };
  if (s.phase === 'work') {
    const st = s.stations[s.index];
    const elapsed = s.stationElapsed + 1;
    if (st.mode === 'time') {
      const remaining = Math.max(0, s.remaining - 1);
      const t = { ...next, remaining, stationElapsed: elapsed };
      return remaining === 0 ? settle(t, doneResult(t, {}, true)) : t;
    }
    return { ...next, stationElapsed: elapsed };
  }
  // rest
  const remaining = Math.max(0, s.remaining - 1);
  return remaining === 0 ? endRest({ ...next, remaining }) : { ...next, remaining };
}

export function circuitReducer(s: RunnerState, a: RunnerAction): RunnerState {
  switch (a.type) {
    case 'start':
      return s.phase === 'ready' ? beginStation(s, 1, 0) : s;
    case 'tick': {
      let cur = s;
      const n = Math.min(3600, Math.max(0, Math.floor(a.seconds ?? 1)));
      for (let i = 0; i < n; i++) cur = tickOnce(cur);
      return cur;
    }
    case 'pause':
      return s.phase === 'work' || s.phase === 'rest' ? { ...s, paused: true } : s;
    case 'resume':
      return { ...s, paused: false };
    case 'done':
      return s.phase === 'work' ? settle(s, doneResult(s, a, false)) : s;
    case 'skip':
      return s.phase === 'work' ? settle(s, skippedResult()) : s;
    case 'repeat': {
      // Redo the station being worked, or the one just finished while resting. Its previous result is dropped.
      if (s.phase !== 'work' && s.phase !== 'rest') return s;
      const results = { ...s.results };
      delete results[slotKey(s.round, s.index)];
      return { ...beginStation({ ...s, results }, s.round, s.index), paused: false };
    }
    case 'addRest':
      return s.phase === 'rest' ? { ...s, remaining: Math.min(900, s.remaining + (a.seconds ?? 15)) } : s;
    case 'skipRest':
      return s.phase === 'rest' ? endRest(s) : s;
    case 'nextRound': {
      // Leave the rest of this round undone (those stations count as skipped) and move on.
      if (s.phase !== 'work' && s.phase !== 'rest') return s;
      if (s.phase === 'rest' && s.restKind === 'round') return endRest(s);
      const from = s.phase === 'work' ? s.index : s.index + 1;
      const results = { ...s.results };
      for (let i = from; i < s.stations.length; i++) results[slotKey(s.round, i)] = skippedResult();
      return advanceFrom({ ...s, results }, s.round, s.stations.length - 1);
    }
    case 'finish':
      return s.phase === 'finished' ? s : { ...s, phase: 'finished', restKind: null, remaining: 0, paused: false };
    default:
      return s;
  }
}

export function doneCount(s: RunnerState): number {
  return Object.values(s.results).filter((r) => r.status === 'done').length;
}

/** A round counts only when every station in it was done (skips and unfinished stations do not count). */
export function completedRounds(s: Pick<RunnerState, 'stations' | 'results' | 'config'>): number {
  let count = 0;
  for (let r = 1; r <= s.config.rounds; r++) {
    if (s.stations.length > 0 && s.stations.every((_, i) => s.results[slotKey(r, i)]?.status === 'done')) count++;
  }
  return count;
}

/** Share of all planned station-slots that were settled (done or skipped) plus the live one, 0..100. */
export function progressPct(s: RunnerState): number {
  const total = s.stations.length * s.config.rounds;
  if (total === 0) return 0;
  return Math.round((Object.keys(s.results).length / total) * 100);
}

/** Station indices still to do after the current one in this round (or all of the next round during a round rest). */
export function upNext(s: RunnerState): { round: number; indices: number[] } {
  const n = s.stations.length;
  if (s.phase === 'rest') {
    const p = nextPosition(s)!;
    return { round: p.round, indices: Array.from({ length: n - p.index }, (_, i) => p.index + i) };
  }
  if (s.phase === 'work') {
    return { round: s.round, indices: Array.from({ length: n - s.index - 1 }, (_, i) => s.index + 1 + i) };
  }
  return { round: s.round, indices: s.phase === 'ready' ? Array.from({ length: n - 1 }, (_, i) => i + 1) : [] };
}

export interface CircuitPayload {
  planId?: string;
  title: string;
  kind: 'circuit';
  circuit: { plannedRounds: number; completedRounds: number; intensity: CircuitIntensity };
  durationSec: number;
  exercises: Array<{
    exerciseId: string;
    exerciseName: string;
    muscleGroup: string;
    sets: Array<{
      setNumber: number;
      round: number;
      type: 'normal';
      reps: number;
      weightKg: number;
      completed: boolean;
      durationSec?: number;
      distanceM?: number;
    }>;
  }>;
  notes: string;
}

/** Body for POST /workouts: one set per attempted round for each station; skipped ones are completed:false. */
export function buildWorkoutPayload(
  s: RunnerState,
  meta: { clientId?: string; planId?: string; title: string; notes?: string; muscleGroupOf?: (exerciseId: string) => string | undefined }
): CircuitPayload {
  const exercises: CircuitPayload['exercises'] = [];
  s.stations.forEach((st, i) => {
    const sets: CircuitPayload['exercises'][number]['sets'] = [];
    for (let r = 1; r <= s.config.rounds; r++) {
      const res = s.results[slotKey(r, i)];
      if (!res) continue;
      const done = res.status === 'done';
      sets.push({
        setNumber: r,
        round: r,
        type: 'normal',
        reps: done ? res.reps : 0,
        weightKg: done ? res.weightKg : 0,
        completed: done,
        ...(done && res.durationSec ? { durationSec: res.durationSec } : {}),
        ...(done && res.distanceM ? { distanceM: res.distanceM } : {}),
      });
    }
    if (sets.length === 0) return;
    exercises.push({
      exerciseId: st.exerciseId,
      exerciseName: st.name,
      muscleGroup: meta.muscleGroupOf?.(st.exerciseId) ?? st.muscleGroup ?? 'Full Body',
      sets,
    });
  });
  return {
    ...(meta.clientId ? { clientId: meta.clientId } : {}),
    ...(meta.planId ? { planId: meta.planId } : {}),
    title: meta.title,
    kind: 'circuit',
    circuit: { plannedRounds: s.config.rounds, completedRounds: completedRounds(s), intensity: s.config.intensity },
    durationSec: Math.max(60, s.activeSec),
    exercises,
    notes: meta.notes ?? '',
  };
}

/** Validation shared by the builder and the "save" step. Returns an error message or null. */
export function validateCircuitDraft(d: {
  title: string;
  stations: Station[];
  rounds: number;
}): string | null {
  if (!d.title.trim()) return 'Give the circuit a name.';
  if (d.stations.length < CIRCUIT_LIMITS.minStations) return 'Add at least 2 exercises.';
  if (d.stations.length > CIRCUIT_LIMITS.maxStations) return 'A circuit can have at most 12 exercises.';
  if (d.rounds < 1 || d.rounds > 20) return 'Rounds must be between 1 and 20.';
  for (const s of d.stations) {
    if (s.mode === 'time' && !(s.durationSec >= 1 && s.durationSec <= 3600)) return `${s.name}: seconds must be 1–3600.`;
    if (s.mode === 'distance' && !(s.distanceM >= 1 && s.distanceM <= 50000)) return `${s.name}: metres must be 1–50000.`;
    if (s.mode === 'reps' && !(s.targetReps >= 1 && s.targetReps <= 1000)) return `${s.name}: reps must be at least 1.`;
  }
  return null;
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** Body for POST/PUT /plans. */
export function buildPlanBody(d: {
  title: string;
  stations: Station[];
  circuit: CircuitConfig;
  scheduledDays: string[];
  base?: Pick<WorkoutPlan, 'goal' | 'experience' | 'location'>;
}) {
  const est = estimateCircuitSeconds(d.stations, d.circuit);
  return {
    title: d.title.trim(),
    kind: 'circuit' as const,
    split: 'Full Body' as const,
    ...(d.base ?? {}),
    durationMin: Math.min(240, Math.max(5, Math.round(est / 60))),
    scheduledDays: d.scheduledDays,
    source: 'custom' as const,
    circuit: d.circuit,
    exercises: d.stations.map((s) => ({
      exerciseId: s.exerciseId,
      exerciseName: s.name,
      targetMuscles: [],
      sets: d.circuit.rounds,
      reps: s.mode === 'time' ? `${s.durationSec}s` : s.mode === 'distance' ? `${s.distanceM}m` : String(s.targetReps),
      restSec: d.circuit.restBetweenExercisesSec,
      ...(s.mode === 'time' ? { durationSec: s.durationSec } : {}),
      ...(s.mode === 'distance' ? { distanceM: s.distanceM } : {}),
      ...(s.weightKg > 0 ? { suggestedWeightKg: s.weightKg } : {}),
    })),
  };
}
