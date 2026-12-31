/**
 * What a finished workout meant: per-exercise results against the last time, muscles trained, the previous comparable
 * session, and consistency. Pure, so the server uses it for saved workouts and the apps use it for one still waiting to sync.
 * Everything comes from logged sets; a comparison that has nothing to compare with is null, never zero.
 */
import type { WorkoutSession } from '../types/repwise.ts';
import { estimateOneRepMax } from './fitnessMath.ts';
import { computeMuscleVolume, type ResolveMuscles } from './muscleVolume.ts';
import { addDays, localDate, weekStartYmd } from './tz.ts';

export type ExerciseTrend = 'first' | 'up' | 'same' | 'down';

export interface SummaryExercise {
  id: string;
  name: string;
  sets: number;
  reps: number;
  volumeKg: number;
  topSet: { weightKg: number; reps: number };
  previous: { date: string; topSet: { weightKg: number; reps: number }; reps: number; volumeKg: number } | null;
  trend: ExerciseTrend;
  /** One plain sentence built from the two numbers above. */
  note: string;
}

export interface WorkoutSummary {
  exercises: SummaryExercise[];
  /** Weighted sets per muscle group (primary 1, secondary 0.5, stabiliser 0.2), highest first. */
  muscles: Array<{ name: string; sets: number }>;
  previousSession: {
    title: string; date: string;
    volumeKg: number; sets: number; reps: number; durationSec: number;
    volumeChangeKg: number; volumeChangePct: number | null; setsChange: number; repsChange: number;
  } | null;
  consistency: { sessionsThisWeek: number; weeklyTarget: number; weeksOnTarget: number; streakDays: number };
}

type SessionIn = Pick<WorkoutSession, 'id' | 'title' | 'planId' | 'kind' | 'completedAt' | 'durationSec' | 'totalVolumeKg' | 'totalSets' | 'totalReps' | 'exercises'>;

const kg = (n: number) => String(Math.round(n * 100) / 100);
const setText = (s: { weightKg: number; reps: number }) => (s.weightKg > 0 ? `${kg(s.weightKg)} kg × ${s.reps}` : `${s.reps} reps`);

function exerciseStats(session: SessionIn, id: string) {
  const sets = session.exercises.filter((e) => e.exerciseId === id).flatMap((e) => e.sets).filter((s) => s.completed && s.type !== 'warmup' && s.reps > 0);
  if (!sets.length) return null;
  // Best set by estimated one-rep max, or by reps when no weight was used.
  const score = (s: { weightKg: number; reps: number }) => (s.weightKg > 0 ? estimateOneRepMax(s.weightKg, s.reps) : s.reps / 1000);
  const top = sets.reduce((b, s) => (score(s) > score(b) ? s : b), sets[0]);
  return {
    sets: sets.length,
    reps: sets.reduce((a, s) => a + s.reps, 0),
    volumeKg: Math.round(sets.reduce((a, s) => a + s.reps * s.weightKg, 0)),
    topSet: { weightKg: top.weightKg, reps: top.reps },
    score: score(top),
  };
}

/** Consecutive local days trained, allowing the same gap of up to two days as the streak shown elsewhere. */
export function trainingStreak(days: Iterable<string>, today: string): number {
  const sorted = [...new Set(days)].filter((d) => d <= today).sort().reverse();
  if (!sorted.length || sorted[0] < addDays(today, -2)) return 0;
  let n = 1;
  while (n < sorted.length && sorted[n] >= addDays(sorted[n - 1], -2)) n += 1;
  return n;
}

/** Weeks in a row (Monday starts) with at least `target` training days. The current week only counts once it is reached. */
export function weeksOnTarget(days: Iterable<string>, today: string, target: number): number {
  const perWeek = new Map<string, number>();
  for (const d of new Set(days)) if (d <= today) perWeek.set(weekStartYmd(d), (perWeek.get(weekStartYmd(d)) ?? 0) + 1);
  const goal = Math.max(1, target);
  let week = weekStartYmd(today);
  let n = (perWeek.get(week) ?? 0) >= goal ? 1 : 0;
  for (week = addDays(week, -7); (perWeek.get(week) ?? 0) >= goal; week = addDays(week, -7)) n += 1;
  return n;
}

export function buildWorkoutSummary(input: { session: SessionIn; history: SessionIn[]; resolveMuscles: ResolveMuscles; timezone?: string; weeklyTarget: number }): WorkoutSummary {
  const { session, resolveMuscles } = input;
  const tz = input.timezone ?? 'UTC';
  const day = localDate(session.completedAt, tz);
  const before = input.history
    .filter((s) => s.id !== session.id && s.completedAt < session.completedAt)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  const ids = [...new Set(session.exercises.map((e) => e.exerciseId))];
  const exercises: SummaryExercise[] = [];
  for (const id of ids) {
    const now = exerciseStats(session, id);
    if (!now) continue;
    let prev: { s: SessionIn; st: NonNullable<ReturnType<typeof exerciseStats>> } | null = null;
    for (const s of before) {
      const st = s.kind === 'circuit' ? null : exerciseStats(s, id);
      if (st) { prev = { s, st }; break; }
    }
    // Weighted and bodyweight results are different measures, so they are not ranked against each other.
    const comparable = prev && (prev.st.topSet.weightKg > 0) === (now.topSet.weightKg > 0);
    const trend: ExerciseTrend = !prev || !comparable ? (prev ? 'same' : 'first') : now.score > prev.st.score ? 'up' : now.score < prev.st.score ? 'down' : now.volumeKg > prev.st.volumeKg || now.reps > prev.st.reps ? 'up' : 'same';
    const best = setText(now.topSet);
    const last = prev ? setText(prev.st.topSet) : '';
    const note = !prev
      ? `First time logged. Best set ${best}.`
      : !comparable
        ? `Best set ${best}. Last time ${last}.`
        : trend === 'up'
          ? best === last ? `Best set ${best} again, with ${now.reps - prev.st.reps > 0 ? `${now.reps - prev.st.reps} more reps in total` : 'more volume'}.` : `Best set ${best}, up from ${last}.`
          : trend === 'down' ? `Best set ${best}. Last time ${last}.` : `Matched last time: ${best}.`;
    exercises.push({
      id, name: session.exercises.find((e) => e.exerciseId === id)!.exerciseName, sets: now.sets, reps: now.reps, volumeKg: now.volumeKg, topSet: now.topSet,
      previous: prev ? { date: prev.s.completedAt, topSet: prev.st.topSet, reps: prev.st.reps, volumeKg: prev.st.volumeKg } : null,
      trend, note,
    });
  }

  const volume = computeMuscleVolume({ sessions: [session], resolveMuscles, from: day, to: day, timezone: tz });
  const muscles = Object.entries(volume.byMuscleGroup)
    .filter(([, v]) => v.effectiveSets > 0)
    .map(([name, v]) => ({ name, sets: Math.round(v.effectiveSets * 10) / 10 }))
    .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));

  // The last time this same workout was done: same plan, otherwise same name.
  const same = before.find((s) => (session.planId ? s.planId === session.planId : s.title === session.title));
  const days = [...before, session].map((s) => localDate(s.completedAt, tz));
  const weekStart = weekStartYmd(day);
  return {
    exercises,
    muscles,
    previousSession: same
      ? {
          title: same.title, date: same.completedAt, volumeKg: same.totalVolumeKg, sets: same.totalSets, reps: same.totalReps, durationSec: same.durationSec,
          volumeChangeKg: Math.round(session.totalVolumeKg - same.totalVolumeKg),
          volumeChangePct: same.totalVolumeKg > 0 ? Math.round(((session.totalVolumeKg - same.totalVolumeKg) / same.totalVolumeKg) * 100) : null,
          setsChange: session.totalSets - same.totalSets, repsChange: session.totalReps - same.totalReps,
        }
      : null,
    consistency: {
      sessionsThisWeek: new Set(days.filter((d) => d >= weekStart && d <= day)).size,
      weeklyTarget: Math.max(1, input.weeklyTarget),
      weeksOnTarget: weeksOnTarget(days, day, input.weeklyTarget),
      streakDays: trainingStreak(days, day),
    },
  };
}
