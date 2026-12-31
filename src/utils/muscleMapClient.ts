/**
 * Pure client helpers for the muscle features: exercise anatomy (library panel + "Find by muscle" filter) and the
 * training-volume body map (response types, ranking, range validation, refresh key). No React, no I/O.
 */
import type { Exercise, WorkoutSession } from '../types/repwise.ts';
import { FINE_MUSCLES, FINE_MUSCLE_BY_ID, type ExerciseMuscleMap, type FineMuscleId, type MuscleRole } from '../data/anatomy/muscles.ts';
import { resolveExerciseMuscles, exerciseMuscleNote } from '../data/anatomy/resolve.ts';

// ---------------------------------------------------------------------------------------------------------------------
// Exercise anatomy
// ---------------------------------------------------------------------------------------------------------------------

export interface ExerciseAnatomy extends ExerciseMuscleMap {
  note?: string;
}

const KNOWN = new Set<string>(FINE_MUSCLES.map((m) => m.id));
const onlyKnown = (ids: readonly string[] | undefined): FineMuscleId[] => (ids ?? []).filter((id): id is FineMuscleId => KNOWN.has(id));

/** Roles for an exercise: the server's `anatomy` when present, else the same resolver the server uses. */
export function exerciseAnatomy(exercise: Exercise): ExerciseAnatomy {
  const a = exercise.anatomy;
  if (a) {
    return {
      primary: onlyKnown(a.primary),
      secondary: onlyKnown(a.secondary),
      stabilisers: onlyKnown(a.stabilisers),
      basis: a.basis === 'curated' ? 'curated' : 'derived',
      note: a.note ?? exerciseMuscleNote(exercise.id),
    };
  }
  const r = resolveExerciseMuscles(exercise);
  return { ...r, note: r.basis === 'curated' ? exerciseMuscleNote(exercise.id) : undefined };
}

/** Role per muscle (primary wins over secondary over stabiliser). */
export function roleRecord(a: Pick<ExerciseMuscleMap, 'primary' | 'secondary' | 'stabilisers'>): Partial<Record<FineMuscleId, MuscleRole>> {
  const out: Partial<Record<FineMuscleId, MuscleRole>> = {};
  for (const id of a.stabilisers) out[id] = 'stabiliser';
  for (const id of a.secondary) out[id] = 'secondary';
  for (const id of a.primary) out[id] = 'primary';
  return out;
}

const ROLE_ORDER: Record<MuscleRole, number> = { primary: 0, secondary: 1, stabiliser: 2 };

export interface MuscleExercise {
  exercise: Exercise;
  role: MuscleRole;
}

/** Other exercises that work `muscle`: primary-role first, then secondary, then stabiliser; stable by name; capped. */
export function exercisesTargeting(exercises: Exercise[], muscle: FineMuscleId, opts: { excludeId?: string; limit?: number } = {}): MuscleExercise[] {
  const limit = opts.limit ?? 6;
  const found: MuscleExercise[] = [];
  for (const ex of exercises) {
    if (ex.id === opts.excludeId) continue;
    const role = roleRecord(exerciseAnatomy(ex))[muscle];
    if (role) found.push({ exercise: ex, role });
  }
  found.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.exercise.name.localeCompare(b.exercise.name));
  return found.slice(0, limit);
}

/** Library filter: exercises with `muscle` as primary (and optionally as secondary). `null` keeps everything. */
export function filterByFineMuscle(exercises: Exercise[], muscle: FineMuscleId | null, includeSecondary: boolean): Exercise[] {
  if (!muscle) return exercises;
  return exercises.filter((ex) => {
    const a = exerciseAnatomy(ex);
    return a.primary.includes(muscle) || (includeSecondary && a.secondary.includes(muscle));
  });
}

export function muscleFilterLabel(muscle: FineMuscleId, includeSecondary: boolean): string {
  return `${FINE_MUSCLE_BY_ID[muscle].label}${includeSecondary ? ' (incl. secondary)' : ' (primary)'}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Training volume body map: API shapes
// ---------------------------------------------------------------------------------------------------------------------

export type MapPeriod = 'week' | 'month' | 'custom';

export interface MuscleStat {
  effectiveSets: number;
  directSets: number;
  secondarySets: number;
  stabiliserSets: number;
  exerciseCount: number;
  sessionCount: number;
  relativeIntensity: number;
  lastTrainedAt: string | null;
  topExercise: string | null;
}

export interface MuscleMapResponse {
  plan: 'free' | 'pro';
  range: { from: string; to: string; period: MapPeriod; timezone: string };
  method: string;
  weights: Record<MuscleRole, number>;
  muscles: Record<string, MuscleStat>;
  byMuscleGroup?: Record<string, { effectiveSets: number; directSets: number; indirectSets: number }>;
  coverage: FineMuscleId[];
  derivedExercises: { id: string; name: string }[];
  totals: { sessions: number; completedSets: number };
  proLocked: string[];
}

export interface MuscleDetailResponse {
  plan: 'pro';
  range: { from: string; to: string; period: MapPeriod; timezone: string; weeks: number };
  muscle: { id: FineMuscleId; label: string; group: string; blurb: string; note?: string };
  analytics: {
    effectiveSets: number;
    frequencyPerWeek: number;
    trainingDays: number;
    contributions: Record<MuscleRole, { sets: number; effectiveSets: number }>;
    weeklyTrend: { weekStart: string; effectiveSets: number }[];
    topExercises: { id: string; name: string; effectiveSets: number; sets: number; role: MuscleRole }[];
    recentSessions: {
      sessionId: string;
      date: string;
      completedAt: string;
      title: string;
      exercises: { id: string; name: string; sets: number; effectiveSets: number; role: MuscleRole }[];
    }[];
  };
  totals: { sessions: number; completedSets: number };
}

export interface MapQuery {
  period: MapPeriod;
  from?: string;
  to?: string;
}

export function buildMapQuery(q: MapQuery): string {
  const p = new URLSearchParams({ period: q.period });
  if (q.period === 'custom' && q.from && q.to) {
    p.set('from', q.from);
    p.set('to', q.to);
  }
  return p.toString();
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (ymd: string) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);
const validYmd = (s: string) => YMD.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Local-calendar YYYY-MM-DD for `now` (used as the upper bound of the date pickers). */
export function todayYmd(now: Date = new Date()): string {
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export function shiftYmd(ymd: string, days: number): string {
  return new Date((dayNumber(ymd) + days) * 86_400_000).toISOString().slice(0, 10);
}

export const MAX_CUSTOM_DAYS = 366;

/** Error text for an unusable custom range, or null when it is fine (mirrors the server rules). */
export function customRangeError(from: string, to: string): string | null {
  if (!validYmd(from) || !validYmd(to)) return 'Pick a start and an end date.';
  if (from > to) return 'The start date must not be after the end date.';
  if (dayNumber(to) - dayNumber(from) + 1 > MAX_CUSTOM_DAYS) return `Choose at most ${MAX_CUSTOM_DAYS} days.`;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Heatmap values and rankings
// ---------------------------------------------------------------------------------------------------------------------

/** 7.5 -> '7.5', 8 -> '8', 0.2 -> '0.2'. At most one decimal, trailing zero dropped. */
export function formatSets(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function setsLabel(n: number): string {
  const s = formatSets(n);
  return `${s} effective ${s === '1' ? 'set' : 'sets'}`;
}

export function intensityRecord(data: MuscleMapResponse | null | undefined): Partial<Record<FineMuscleId, number>> {
  const out: Partial<Record<FineMuscleId, number>> = {};
  if (!data) return out;
  for (const m of FINE_MUSCLES) {
    const v = data.muscles[m.id]?.relativeIntensity;
    if (typeof v === 'number' && v > 0) out[m.id] = v;
  }
  return out;
}

export interface RankedMuscle {
  id: FineMuscleId;
  effectiveSets: number;
  relativeIntensity: number;
}

export interface MuscleRanking {
  most: RankedMuscle[];
  /** Trained muscles with the lowest volume that are not already in `most`. */
  least: RankedMuscle[];
  /** Muscles with no counted set in the range (the API's `coverage`). */
  untrained: FineMuscleId[];
}

export function rankMuscles(data: MuscleMapResponse | null | undefined, take = 5): MuscleRanking {
  if (!data) return { most: [], least: [], untrained: [] };
  const trained: RankedMuscle[] = FINE_MUSCLES.map((m) => ({
    id: m.id,
    effectiveSets: data.muscles[m.id]?.effectiveSets ?? 0,
    relativeIntensity: data.muscles[m.id]?.relativeIntensity ?? 0,
  })).filter((m) => m.effectiveSets > 0);
  const label = (id: FineMuscleId) => FINE_MUSCLE_BY_ID[id].label;
  const desc = [...trained].sort((a, b) => b.effectiveSets - a.effectiveSets || label(a.id).localeCompare(label(b.id)));
  const most = desc.slice(0, take);
  const rest = desc.slice(take).sort((a, b) => a.effectiveSets - b.effectiveSets || label(a.id).localeCompare(label(b.id)));
  const known = new Set<string>(FINE_MUSCLES.map((m) => m.id));
  const untrained = (data.coverage ?? []).filter((id) => known.has(id) && !((data.muscles[id]?.effectiveSets ?? 0) > 0));
  return { most, least: rest.slice(0, take), untrained };
}

export function hasTrainingData(data: MuscleMapResponse | null | undefined): boolean {
  return !!data && data.totals.completedSets > 0 && Object.values(data.muscles).some((m) => m.effectiveSets > 0);
}

/** First view in which any trained muscle is drawn most; falls back to front. Uses the same rule as the exercise panel. */
export function trainedMuscleIds(data: MuscleMapResponse | null | undefined): FineMuscleId[] {
  return FINE_MUSCLES.filter((m) => (data?.muscles[m.id]?.effectiveSets ?? 0) > 0).map((m) => m.id);
}

export interface TableRow {
  id: FineMuscleId;
  label: string;
  group: string;
  stat: MuscleStat;
}

/** All muscles for the text alternative, busiest first (ties alphabetical). */
export function muscleTableRows(data: MuscleMapResponse | null | undefined): TableRow[] {
  if (!data) return [];
  const empty: MuscleStat = { effectiveSets: 0, directSets: 0, secondarySets: 0, stabiliserSets: 0, exerciseCount: 0, sessionCount: 0, relativeIntensity: 0, lastTrainedAt: null, topExercise: null };
  return FINE_MUSCLES.map((m) => ({ id: m.id, label: m.label, group: m.group, stat: data.muscles[m.id] ?? empty })).sort(
    (a, b) => b.stat.effectiveSets - a.stat.effectiveSets || a.label.localeCompare(b.label),
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Dates and refresh
// ---------------------------------------------------------------------------------------------------------------------

/** '2026-12-21' or an ISO timestamp -> '21 Dec' (calendar date as written, no timezone shift). */
export function shortDay(value: string | null | undefined): string {
  if (!value) return '–';
  const ymd = value.slice(0, 10);
  if (!YMD.test(ymd)) return '–';
  return new Date(`${ymd}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Last trained as a local calendar day (the instant converted to the viewer's timezone), with 'Today' / 'Yesterday'. */
export function lastTrainedText(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'Not in this period';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '–';
  const diff = dayNumber(todayYmd(now)) - dayNumber(todayYmd(t));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * Changes whenever a workout is added, removed or edited (the app replaces `sessions` after saving and after the offline
 * queue syncs), so the map refetches. Cheap string, not a hash of full content.
 */
export function sessionsKey(sessions: Pick<WorkoutSession, 'id' | 'completedAt' | 'totalSets' | 'totalVolumeKg'>[]): string {
  return `${sessions.length}|${sessions.map((s) => `${s.id}:${s.completedAt}:${s.totalSets}:${s.totalVolumeKg}`).join(',')}`;
}

export function periodLabel(range: MuscleMapResponse['range'] | undefined, period: MapPeriod): string {
  if (!range) return period === 'week' ? 'Last 7 days' : period === 'month' ? 'Last 30 days' : 'Custom range';
  const span = `${shortDay(range.from)} – ${shortDay(range.to)}`;
  if (range.period === 'week') return `Last 7 days · ${span}`;
  if (range.period === 'month') return `Last 30 days · ${span}`;
  return span;
}

/** Shortcuts for the custom range (Pro). The server allows at most 366 days. */
export const RANGE_PRESETS = [{ label: '3 months', days: 90 }, { label: '6 months', days: 182 }, { label: '1 year', days: 365 }] as const;
