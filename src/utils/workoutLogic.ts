import type { LoggedSet, SetType, WorkoutSession } from '../types/repwise.ts';

export const SET_TYPE_ORDER: SetType[] = ['normal', 'warmup', 'drop', 'backoff', 'failure', 'restpause'];
export const SET_TYPE_LABEL: Record<SetType, string> = {
  normal: 'Normal',
  warmup: 'Warm-up',
  drop: 'Drop',
  backoff: 'Back-off',
  failure: 'Failure',
  restpause: 'Rest-pause',
};

/** Next set type when the chip is tapped: Normal → Warm-up → Drop → Failure → Rest-pause → Normal. */
export function nextSetType(t: SetType | undefined): SetType {
  const i = SET_TYPE_ORDER.indexOf(t ?? 'normal');
  return SET_TYPE_ORDER[(i + 1) % SET_TYPE_ORDER.length];
}

/** Clamp to [min,max]; non-finite input becomes min. Optionally round to integers. */
export function clampNumber(v: number, min: number, max: number, integer = false): number {
  if (!Number.isFinite(v)) return min;
  const c = Math.min(max, Math.max(min, v));
  return integer ? Math.round(c) : Math.round(c * 100) / 100;
}

export const MAX_WEIGHT_KG = 1000;
export const MAX_REPS = 999;

export interface PreviousPerformance {
  date: string;
  /** Completed sets from the most recent session containing the exercise, in logged order. */
  sets: Array<Pick<LoggedSet, 'type' | 'weightKg' | 'reps'>>;
}

/** exerciseId → the most recent session's completed sets for it (built from the user's real history). */
export function buildPreviousMap(sessions: WorkoutSession[]): Map<string, PreviousPerformance> {
  const sorted = [...sessions].sort((a, b) => (a.completedAt < b.completedAt ? 1 : a.completedAt > b.completedAt ? -1 : 0));
  const out = new Map<string, PreviousPerformance>();
  for (const s of sorted) {
    for (const ex of s.exercises ?? []) {
      if (out.has(ex.exerciseId)) continue;
      const done = (ex.sets ?? []).filter((x) => x.completed);
      if (!done.length) continue;
      out.set(ex.exerciseId, {
        date: s.completedAt,
        sets: done.map((x) => ({ type: x.type ?? 'normal', weightKg: x.weightKg, reps: x.reps })),
      });
    }
  }
  return out;
}

/**
 * The previous-session set that corresponds to set `idx` of the current list: warm-ups pair with earlier warm-ups,
 * all other sets with earlier non-warm-up sets (falling back to the last such set when this session has more sets).
 */
export function previousForSet(
  prev: PreviousPerformance | undefined,
  current: Array<Pick<LoggedSet, 'type'>>,
  idx: number,
): { weightKg: number; reps: number } | null {
  if (!prev) return null;
  const isWarm = (current[idx]?.type ?? 'normal') === 'warmup';
  const pool = prev.sets.filter((s) => (s.type === 'warmup') === isWarm);
  if (!pool.length) return null;
  const pos = current.slice(0, idx).filter((s) => ((s.type ?? 'normal') === 'warmup') === isWarm).length;
  const p = pool[Math.min(pos, pool.length - 1)];
  return { weightKg: p.weightKg, reps: p.reps };
}

type Groups = Array<number | undefined>;

/** Renumber superset groups 1..n in order of first appearance and drop groups with a single member. */
export function normalizeGroups(groups: Groups): Groups {
  const counts = new Map<number, number>();
  for (const g of groups) if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  const map = new Map<number, number>();
  return groups.map((g) => {
    if (!g || (counts.get(g) ?? 0) < 2) return undefined;
    if (!map.has(g)) map.set(g, map.size + 1);
    return map.get(g);
  });
}

/** Link exercise `idx` with the next one (or unlink them when they are already in the same group). */
export function toggleSupersetWithNext(groups: Groups, idx: number): Groups {
  if (idx < 0 || idx >= groups.length - 1) return normalizeGroups(groups);
  const g = [...groups];
  const a = g[idx];
  const b = g[idx + 1];
  const max = Math.max(0, ...g.filter((x): x is number => !!x));
  if (a && a === b) {
    // unlink: everything after idx in this group moves to a fresh group
    const fresh = max + 1;
    for (let i = idx + 1; i < g.length && g[i] === a; i++) g[i] = fresh;
  } else {
    const target = a ?? b ?? max + 1;
    if (b && b !== target) for (let i = 0; i < g.length; i++) if (g[i] === b) g[i] = target;
    g[idx] = target;
    g[idx + 1] = target;
  }
  return normalizeGroups(g);
}

/** The rest timer only starts after the last exercise of a superset group; ungrouped exercises always rest. */
export function shouldStartRest(groups: Groups, idx: number): boolean {
  const g = groups[idx];
  if (!g) return true;
  for (let i = idx + 1; i < groups.length; i++) if (groups[i] === g) return false;
  return true;
}

/**
 * After finishing a set on exercise `idx`, where to go next within a superset: the next member of the group, or —
 * after the last member — back to the first member that still has sets left. null = stay put.
 */
export function nextInSuperset(groups: Groups, hasOpenSets: boolean[], idx: number): number | null {
  const g = groups[idx];
  if (!g) return null;
  const members = groups.map((x, i) => (x === g ? i : -1)).filter((i) => i >= 0);
  const pos = members.indexOf(idx);
  if (pos < members.length - 1) return members[pos + 1];
  const open = members.find((i) => hasOpenSets[i]);
  return open === undefined || open === idx ? null : open;
}

/** Tempo: four parts (eccentric-pause-concentric-pause), each 0-9 or X, e.g. "3-1-1-0". */
export const TEMPO_PATTERN = /^[0-9Xx]-[0-9Xx]-[0-9Xx]-[0-9Xx]$/;
export const isValidTempo = (t: string): boolean => TEMPO_PATTERN.test(t.trim());
/** Keep only characters a tempo can contain while typing (digits, X, dashes), max 7 chars. */
export const sanitizeTempoInput = (t: string): string => t.replace(/[^0-9xX-]/g, '').toUpperCase().slice(0, 7);

export const SET_TYPE_HINT: Record<SetType, string> = {
  normal: 'A regular working set. Counts toward volume and records.',
  warmup: 'Not counted toward volume, set totals or records.',
  drop: 'Lighter weight straight after a working set, no rest. Counts toward volume.',
  backoff: 'A lighter set after your heaviest work, with normal rest. Counts toward volume.',
  failure: 'Taken until you could not finish another rep. Counts toward volume.',
  restpause: 'A short pause (10-20 s), then more reps with the same weight. Counts toward volume.',
};

/** Sensible jump for the quick +/- weight buttons: dumbbells move in 2 kg steps, everything else in 2.5 kg. */
export const weightStep = (equipment: string | undefined): number => (/dumbbell|kettlebell/i.test(equipment ?? '') ? 2 : 2.5);
export const adjustWeight = (kg: number, delta: number): number => clampNumber(kg + delta, 0, MAX_WEIGHT_KG);
export const adjustReps = (reps: number, delta: number): number => clampNumber(reps + delta, 0, MAX_REPS, true);

/** The set the person is on: the first one of the exercise that is not done yet (-1 when all are done). */
export const currentSetIndex = (sets: Array<{ completed: boolean }>): number => sets.findIndex((s) => !s.completed);

export const REST_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240, 300] as const;
export const MIN_REST_SEC = 10;
export const MAX_REST_CHOICE_SEC = 900;
export const MAX_EXERCISE_NOTE = 300;
