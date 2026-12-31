/**
 * Training-volume body map engine. Pure and deterministic: no I/O, no clock, no randomness. The output is a function of the
 * sessions, the muscle resolver, the range, the weights and the timezone, so editing a logged session changes the result.
 *
 * This counts logged sets per muscle with transparent contribution weights. It is NOT a measurement of muscle activation,
 * and nothing here compares a muscle with an "ideal" volume.
 */
import type { MuscleGroup, MuscleId } from '../types/repwise.ts';
import {
  DEFAULT_CONTRIBUTION_WEIGHTS,
  FINE_MUSCLES,
  FINE_MUSCLE_BY_ID,
  type ExerciseMuscleMap,
  type FineMuscleId,
  type MuscleRole,
} from '../data/anatomy/muscles.ts';
import { addDays, dayDiff, isValidTimezone, localDate, weekStartYmd } from './tz.ts';

// ---------- input types (a structural subset of WorkoutSession so a database projection works) ----------
export interface VolumeSet {
  type?: string;
  completed?: boolean;
  reps?: number;
  weightKg?: number;
  durationSec?: number;
  round?: number;
}
export interface VolumeLoggedExercise {
  exerciseId: string;
  exerciseName?: string;
  muscleGroup?: string;
  sets: VolumeSet[];
}
export interface VolumeSession {
  id: string;
  title?: string;
  kind?: string;
  completedAt: string | Date;
  exercises: VolumeLoggedExercise[];
}

/** What the session itself says about an exercise; used when the exercise is not (or no longer) in the library. */
export interface ExerciseHint {
  exerciseName: string;
  muscleGroup: MuscleGroup;
}
export type ResolveMuscles = (exerciseId: string, hint: ExerciseHint) => ExerciseMuscleMap;

export type ContributionWeights = Record<MuscleRole, number>;

export interface MuscleVolumeInput {
  sessions: VolumeSession[];
  resolveMuscles: ResolveMuscles;
  /** First local day, YYYY-MM-DD (inclusive). */
  from: string;
  /** Last local day, YYYY-MM-DD (inclusive). */
  to: string;
  weights?: Partial<ContributionWeights>;
  /** IANA timezone used for day and week boundaries (default UTC). */
  timezone?: string;
  /** Max rows in topExercises (default 5) and recentSessions (default 10). */
  topLimit?: number;
  recentLimit?: number;
}

// ---------- output types ----------
export interface WeeklyPoint {
  weekStart: string;
  effectiveSets: number;
}
export interface TopExercise {
  id: string;
  name: string;
  effectiveSets: number;
  sets: number;
  role: MuscleRole;
}
export interface RecentSession {
  sessionId: string;
  /** Local day (YYYY-MM-DD). */
  date: string;
  completedAt: string;
  title: string;
  exercises: Array<{ id: string; name: string; sets: number; effectiveSets: number; role: MuscleRole }>;
}
export interface RoleContribution {
  sets: number;
  effectiveSets: number;
}
export interface MuscleVolume {
  id: FineMuscleId;
  effectiveSets: number;
  /** Sets where the muscle is a primary mover. */
  directSets: number;
  /** secondarySets + stabiliserSets. */
  indirectSets: number;
  secondarySets: number;
  stabiliserSets: number;
  exerciseCount: number;
  sessionCount: number;
  /** Distinct local days with at least one counted set for this muscle. */
  trainingDays: number;
  frequencyPerWeek: number;
  lastTrainedAt: string | null;
  /** effectiveSets / the largest effectiveSets of any muscle in the period (0 with no data). Not compared with any ideal. */
  relativeIntensity: number;
  contributions: Record<MuscleRole, RoleContribution>;
  weeklyTrend: WeeklyPoint[];
  topExercises: TopExercise[];
  recentSessions: RecentSession[];
  /** Exercises feeding this muscle through the coarse (less specific) fallback mapping. */
  usesDerivedData: string[];
}
export interface GroupVolume {
  effectiveSets: number;
  directSets: number;
  indirectSets: number;
}
export interface MuscleVolumeResult {
  range: { from: string; to: string; days: number; weeks: number; timezone: string };
  weights: ContributionWeights;
  muscles: Record<FineMuscleId, MuscleVolume>;
  /** Fine muscles with no counted set in the range. */
  coverage: FineMuscleId[];
  /** Exercise ids (counted in the range) whose mapping fell back to coarse derived data. Sorted. */
  usesDerivedData: string[];
  derivedExercises: Array<{ id: string; name: string }>;
  /** Counted exercises whose mapping has no muscles at all (e.g. a 'Full Body' fallback); they add to totals only. */
  unmappedExerciseIds: string[];
  /** Coarse MuscleGroup view for older screens: per set a group takes the weight of its strongest role. */
  byMuscleGroup: Record<string, GroupVolume>;
  totals: {
    sessions: number;
    completedSets: number;
    excluded: { warmupSets: number; incompleteSets: number; nonResistanceSets: number };
  };
}

// ---------- helpers ----------
const ROLES: MuscleRole[] = ['primary', 'secondary', 'stabiliser'];
const RANK: Record<MuscleRole, number> = { primary: 3, secondary: 2, stabiliser: 1 };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export function resolveWeights(w?: Partial<ContributionWeights>): ContributionWeights {
  const out = { ...DEFAULT_CONTRIBUTION_WEIGHTS };
  for (const role of ROLES) {
    const v = w?.[role];
    if (typeof v === 'number' && Number.isFinite(v)) out[role] = Math.min(1, Math.max(0, v));
  }
  return out;
}

const COARSE_TO_GROUP: Record<MuscleId, MuscleGroup> = {
  chest: 'Chest',
  shoulders: 'Shoulders',
  traps: 'Back',
  lats: 'Back',
  upper_back: 'Back',
  lower_back: 'Back',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs & Core',
  obliques: 'Abs & Core',
  glutes: 'Glutes',
  quads: 'Quadriceps',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
};
/** Muscle group of one detailed muscle, as used in the weekly totals. */
export const groupOfMuscle = (id: FineMuscleId): MuscleGroup => COARSE_TO_GROUP[FINE_MUSCLE_BY_ID[id].coarse];
export const COARSE_GROUPS: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves'];

const VALID_GROUPS = new Set<string>([...COARSE_GROUPS, 'Full Body']);
const hintGroup = (g: unknown): MuscleGroup => (typeof g === 'string' && VALID_GROUPS.has(g) ? (g as MuscleGroup) : 'Full Body');

function roleMapOf(map: ExerciseMuscleMap): Map<FineMuscleId, MuscleRole> {
  const out = new Map<FineMuscleId, MuscleRole>();
  for (const id of map.stabilisers ?? []) out.set(id, 'stabiliser');
  for (const id of map.secondary ?? []) out.set(id, 'secondary');
  for (const id of map.primary ?? []) out.set(id, 'primary');
  return out;
}

export const METHOD_TEXT =
  'Each completed set is counted once. Warm-up sets and sets that were not marked done are left out, and so are timed or ' +
  'distance-only sets with no reps and no weight (they are not resistance sets). Normal, drop, back-off, failure and rest-pause sets all ' +
  'count as one set, whether or not an RPE was logged. Sets in circuit workouts count the same way when they have reps or weight. ' +
  'Only workouts finished inside the chosen days are included, using your timezone for day and week boundaries. ' +
  'A set adds its full value to each primary muscle, a smaller share to each secondary muscle and a small share to stabilising ' +
  'muscles (see weights). "Effective sets" is that weighted total, "direct sets" counts sets where the muscle is a primary mover, ' +
  'and the colour intensity is simply each muscle\'s effective sets relative to your busiest muscle in the period. It is a count ' +
  'of logged training, not a measure of muscle activation, and it is not compared with any ideal or recommended amount. ' +
  'Exercises marked as less specific use a broader muscle region because no detailed mapping exists for them yet.';

// ---------- accumulators ----------
interface ExAcc {
  name: string;
  eff: number;
  sets: number;
  role: MuscleRole;
}
interface SessAcc {
  date: string;
  completedAt: string;
  title: string;
  exercises: Map<string, ExAcc>;
}
interface MuscleAcc {
  eff: number;
  sets: Record<MuscleRole, number>;
  effByRole: Record<MuscleRole, number>;
  exercises: Map<string, ExAcc>;
  sessions: Map<string, SessAcc>;
  days: Set<string>;
  lastMs: number;
  weekly: Map<string, number>;
  derived: Set<string>;
}

const newAcc = (): MuscleAcc => ({
  eff: 0,
  sets: { primary: 0, secondary: 0, stabiliser: 0 },
  effByRole: { primary: 0, secondary: 0, stabiliser: 0 },
  exercises: new Map(),
  sessions: new Map(),
  days: new Set(),
  lastMs: -Infinity,
  weekly: new Map(),
  derived: new Set(),
});

function bump(map: Map<string, ExAcc>, id: string, name: string, role: MuscleRole, eff: number) {
  const row = map.get(id) ?? { name, eff: 0, sets: 0, role };
  row.eff += eff;
  row.sets += 1;
  row.name = name;
  if (RANK[role] > RANK[row.role]) row.role = role;
  map.set(id, row);
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
function assertYmd(v: string, label: string) {
  if (!YMD.test(v) || addDays(v, 0) !== v) throw new RangeError(`${label} must be a valid YYYY-MM-DD date.`);
}

/** A set counts when it is completed, not a warm-up, and is a resistance set (reps > 0 or weight > 0). */
export function classifySet(s: VolumeSet): 'counted' | 'warmup' | 'incomplete' | 'nonResistance' {
  if (s.completed !== true) return 'incomplete';
  if (s.type === 'warmup') return 'warmup';
  if (!((Number(s.reps) || 0) > 0 || (Number(s.weightKg) || 0) > 0)) return 'nonResistance';
  return 'counted';
}

// ---------- engine ----------
export function computeMuscleVolume(input: MuscleVolumeInput): MuscleVolumeResult {
  const { from, to, resolveMuscles } = input;
  assertYmd(from, 'from');
  assertYmd(to, 'to');
  if (from > to) throw new RangeError('from must not be after to.');
  const tz = isValidTimezone(input.timezone) ? input.timezone : 'UTC';
  const weights = resolveWeights(input.weights);
  const topLimit = input.topLimit ?? 5;
  const recentLimit = input.recentLimit ?? 10;
  const days = dayDiff(from, to) + 1;

  // Week buckets covering the range (Monday starts), zero-filled.
  const weekStarts: string[] = [];
  for (let w = weekStartYmd(from); w <= to; w = addDays(w, 7)) weekStarts.push(w);

  // Deterministic order, independent of how the caller sorted the sessions.
  const dated = input.sessions
    .map((s) => ({ s, ms: new Date(s.completedAt).getTime() }))
    .filter((x) => Number.isFinite(x.ms))
    .sort((a, b) => a.ms - b.ms || (a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0));

  const acc = new Map<FineMuscleId, MuscleAcc>(FINE_MUSCLES.map((m) => [m.id, newAcc()]));
  const groupAcc = new Map<string, GroupVolume>(COARSE_GROUPS.map((g) => [g, { effectiveSets: 0, directSets: 0, indirectSets: 0 }]));
  const resolved = new Map<string, { roles: Map<FineMuscleId, MuscleRole>; derived: boolean }>();
  const derivedNames = new Map<string, string>();
  const unmapped = new Set<string>();
  const excluded = { warmupSets: 0, incompleteSets: 0, nonResistanceSets: 0 };
  let sessionCount = 0;
  let completedSets = 0;

  for (const { s, ms } of dated) {
    const day = localDate(ms, tz);
    if (day < from || day > to) continue;
    const week = weekStartYmd(day);
    const completedIso = new Date(ms).toISOString();
    let sessionCounted = false;

    for (const le of s.exercises ?? []) {
      const hint: ExerciseHint = { exerciseName: le.exerciseName || le.exerciseId, muscleGroup: hintGroup(le.muscleGroup) };
      for (const set of le.sets ?? []) {
        const kind = classifySet(set);
        if (kind !== 'counted') {
          if (kind === 'warmup') excluded.warmupSets += 1;
          else if (kind === 'incomplete') excluded.incompleteSets += 1;
          else excluded.nonResistanceSets += 1;
          continue;
        }
        const key = `${le.exerciseId}|${hint.muscleGroup}`;
        let r = resolved.get(key);
        if (!r) {
          const map = resolveMuscles(le.exerciseId, hint);
          r = { roles: roleMapOf(map), derived: map.basis === 'derived' };
          resolved.set(key, r);
        }
        completedSets += 1;
        sessionCounted = true;
        if (r.derived) derivedNames.set(le.exerciseId, hint.exerciseName);
        if (r.roles.size === 0) unmapped.add(le.exerciseId);

        const groupBest = new Map<string, MuscleRole>();
        for (const [muscleId, role] of r.roles) {
          const a = acc.get(muscleId);
          if (!a) continue; // an id outside the taxonomy is ignored rather than trusted
          const eff = weights[role];
          a.eff += eff;
          a.effByRole[role] += eff;
          a.sets[role] += 1;
          a.days.add(day);
          if (ms > a.lastMs) a.lastMs = ms;
          a.weekly.set(week, (a.weekly.get(week) ?? 0) + eff);
          bump(a.exercises, le.exerciseId, hint.exerciseName, role, eff);
          let sa = a.sessions.get(s.id);
          if (!sa) {
            sa = { date: day, completedAt: completedIso, title: s.title ?? '', exercises: new Map() };
            a.sessions.set(s.id, sa);
          }
          bump(sa.exercises, le.exerciseId, hint.exerciseName, role, eff);
          if (r.derived) a.derived.add(le.exerciseId);

          const g = COARSE_TO_GROUP[FINE_MUSCLE_BY_ID[muscleId].coarse];
          const best = groupBest.get(g);
          if (!best || RANK[role] > RANK[best]) groupBest.set(g, role);
        }
        for (const [g, role] of groupBest) {
          const row = groupAcc.get(g)!;
          row.effectiveSets += weights[role];
          if (role === 'primary') row.directSets += 1;
          else row.indirectSets += 1;
        }
      }
    }
    if (sessionCounted) sessionCount += 1;
  }

  const maxEff = Math.max(0, ...Array.from(acc.values(), (a) => a.eff));
  const weeks = days / 7;

  const muscles = {} as Record<FineMuscleId, MuscleVolume>;
  const coverage: FineMuscleId[] = [];
  for (const m of FINE_MUSCLES) {
    const a = acc.get(m.id)!;
    const touched = a.sets.primary + a.sets.secondary + a.sets.stabiliser;
    if (touched === 0) coverage.push(m.id);
    const byName = (x: { name: string }, y: { name: string }) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0);
    const topExercises: TopExercise[] = Array.from(a.exercises, ([id, e]) => ({ id, name: e.name, effectiveSets: r2(e.eff), sets: e.sets, role: e.role }))
      .sort((x, y) => y.effectiveSets - x.effectiveSets || y.sets - x.sets || byName(x, y) || (x.id < y.id ? -1 : 1))
      .slice(0, topLimit);
    const recentSessions: RecentSession[] = Array.from(a.sessions, ([sessionId, sa]) => ({
      sessionId,
      date: sa.date,
      completedAt: sa.completedAt,
      title: sa.title,
      exercises: Array.from(sa.exercises, ([id, e]) => ({ id, name: e.name, sets: e.sets, effectiveSets: r2(e.eff), role: e.role })).sort(
        (x, y) => y.effectiveSets - x.effectiveSets || byName(x, y) || (x.id < y.id ? -1 : 1),
      ),
    }))
      .sort((x, y) => (x.completedAt < y.completedAt ? 1 : x.completedAt > y.completedAt ? -1 : x.sessionId < y.sessionId ? 1 : -1))
      .slice(0, recentLimit);
    muscles[m.id] = {
      id: m.id,
      effectiveSets: r2(a.eff),
      directSets: a.sets.primary,
      indirectSets: a.sets.secondary + a.sets.stabiliser,
      secondarySets: a.sets.secondary,
      stabiliserSets: a.sets.stabiliser,
      exerciseCount: a.exercises.size,
      sessionCount: a.sessions.size,
      trainingDays: a.days.size,
      frequencyPerWeek: r2(a.days.size / weeks),
      lastTrainedAt: a.lastMs === -Infinity ? null : new Date(a.lastMs).toISOString(),
      relativeIntensity: maxEff > 0 ? r3(a.eff / maxEff) : 0,
      contributions: {
        primary: { sets: a.sets.primary, effectiveSets: r2(a.effByRole.primary) },
        secondary: { sets: a.sets.secondary, effectiveSets: r2(a.effByRole.secondary) },
        stabiliser: { sets: a.sets.stabiliser, effectiveSets: r2(a.effByRole.stabiliser) },
      },
      weeklyTrend: weekStarts.map((w) => ({ weekStart: w, effectiveSets: r2(a.weekly.get(w) ?? 0) })),
      topExercises,
      recentSessions,
      usesDerivedData: Array.from(a.derived).sort(),
    };
  }

  const derivedExercises = Array.from(derivedNames, ([id, name]) => ({ id, name })).sort((x, y) => (x.id < y.id ? -1 : 1));
  return {
    range: { from, to, days, weeks: r2(weeks), timezone: tz },
    weights,
    muscles,
    coverage,
    usesDerivedData: derivedExercises.map((d) => d.id),
    derivedExercises,
    unmappedExerciseIds: Array.from(unmapped).sort(),
    byMuscleGroup: Object.fromEntries(
      Array.from(groupAcc, ([g, v]) => [g, { effectiveSets: r2(v.effectiveSets), directSets: v.directSets, indirectSets: v.indirectSets }]),
    ),
    totals: { sessions: sessionCount, completedSets, excluded },
  };
}
