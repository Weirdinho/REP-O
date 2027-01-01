import type { BodyMeasurement, MuscleGroup, UserProfile, WorkoutSession } from '../types/repwise.ts';
import { estimateOneRepMax } from './fitnessMath.ts';

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Monday (UTC) of the week containing `d`. */
export function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Mon=0
  return new Date(x.getTime() - dow * DAY);
}

export interface PeriodTotals {
  workouts: number;
  volumeKg: number;
  sets: number;
  reps: number;
  durationMin: number;
  prs: number;
}
const emptyTotals = (): PeriodTotals => ({ workouts: 0, volumeKg: 0, sets: 0, reps: 0, durationMin: 0, prs: 0 });

function totals(sessions: WorkoutSession[], from: number, to: number): PeriodTotals {
  const t = emptyTotals();
  for (const s of sessions) {
    const at = Date.parse(s.completedAt);
    if (at < from || at >= to) continue;
    t.workouts += 1;
    t.volumeKg += s.totalVolumeKg;
    t.sets += s.totalSets;
    t.reps += s.totalReps;
    t.durationMin += Math.round(s.durationSec / 60);
    t.prs += s.newPRs?.length ?? 0;
  }
  return t;
}

export interface BasicInsights {
  summary: { week: PeriodTotals; previousWeek: PeriodTotals; month: PeriodTotals; previousMonth: PeriodTotals };
  consistency: {
    weeks: Array<{ weekStart: string; workouts: number }>;
    thisWeekWorkouts: number;
    targetPerWeek: number;
    avgPerWeek: number;
    /** Consecutive weeks (ending this week or last) in which the weekly target was met. */
    weekStreak: number;
    daysSinceLastWorkout: number | null;
  };
  bodyweight: null | {
    startKg: number;
    currentKg: number;
    changeKg: number;
    targetKg?: number;
    /** Share of the way from start to target (0-100), when a target exists. */
    progressPct?: number;
    direction: 'gain' | 'lose' | 'maintain' | null;
  };
}

export interface AdvancedInsights {
  muscleDistribution: Array<{ group: MuscleGroup; sets: number; volumeKg: number; pct: number }>;
  trainedExercises: Array<{ exerciseId: string; name: string; sessions: number; bestE1RM: number; lastTrained: string }>;
  report: {
    periodDays: number;
    topLifts: Array<{ name: string; weightKg: number; reps: number }>;
    mostTrained: MuscleGroup | null;
    undertrained: MuscleGroup[];
    notes: string[];
  };
}

export function basicInsights(
  sessions: WorkoutSession[],
  measurements: BodyMeasurement[],
  profile: Pick<UserProfile, 'daysPerWeek' | 'goal' | 'targetWeightKg' | 'weightKg'>,
  now = new Date(),
  /** Completion time of the newest session ever, when `sessions` is only a recent window. */
  lastCompletedAt?: string | null,
): BasicInsights {
  const ws = weekStart(now).getTime();
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const prevMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1);
  const summary = {
    week: totals(sessions, ws, ws + 7 * DAY),
    previousWeek: totals(sessions, ws - 7 * DAY, ws),
    month: totals(sessions, monthStart, Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    previousMonth: totals(sessions, prevMonthStart, monthStart),
  };

  const weeks: Array<{ weekStart: string; workouts: number }> = [];
  for (let i = 11; i >= 0; i--) {
    const start = ws - i * 7 * DAY;
    weeks.push({ weekStart: ymd(new Date(start)), workouts: totals(sessions, start, start + 7 * DAY).workouts });
  }
  const target = Math.max(1, profile.daysPerWeek || 3);
  const completed = weeks.slice(0, -1); // finished weeks
  const avgPerWeek = completed.length ? completed.reduce((a, w) => a + w.workouts, 0) / completed.length : 0;
  let weekStreak = 0;
  const thisWeek = weeks[weeks.length - 1].workouts;
  // The current week counts if the target is already met; otherwise the streak is measured through last week.
  for (let i = thisWeek >= target ? weeks.length - 1 : weeks.length - 2; i >= 0; i--) {
    if (weeks[i].workouts >= target) weekStreak += 1;
    else break;
  }
  const inWindow = sessions.length ? Math.max(...sessions.map((s) => Date.parse(s.completedAt))) : null;
  const outside = lastCompletedAt ? Date.parse(lastCompletedAt) : null;
  const last = inWindow !== null && outside !== null ? Math.max(inWindow, outside) : inWindow ?? outside;

  let bodyweight: BasicInsights['bodyweight'] = null;
  const ordered = [...measurements].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (ordered.length) {
    const startKg = ordered[0].weightKg;
    const currentKg = ordered[ordered.length - 1].weightKg;
    const targetKg = profile.targetWeightKg;
    let progressPct: number | undefined;
    let direction: 'gain' | 'lose' | 'maintain' | null = null;
    if (targetKg) {
      direction = targetKg > startKg + 0.2 ? 'gain' : targetKg < startKg - 0.2 ? 'lose' : 'maintain';
      if (direction !== 'maintain') {
        progressPct = Math.max(0, Math.min(100, Math.round(((currentKg - startKg) / (targetKg - startKg)) * 100)));
      }
    }
    bodyweight = {
      startKg,
      currentKg,
      changeKg: Math.round((currentKg - startKg) * 10) / 10,
      ...(targetKg ? { targetKg } : {}),
      ...(progressPct !== undefined ? { progressPct } : {}),
      direction,
    };
  }

  return {
    summary,
    consistency: {
      weeks,
      thisWeekWorkouts: thisWeek,
      targetPerWeek: target,
      avgPerWeek: Math.round(avgPerWeek * 10) / 10,
      weekStreak,
      daysSinceLastWorkout: last === null ? null : Math.max(0, Math.floor((now.getTime() - last) / DAY)),
    },
    bodyweight,
  };
}

/** Sessions in the last 30 days by type. A superset session is a strength session that used supersets. */
export interface WorkoutMix { strength: number; circuit: number; superset: number; cardio: number }
export function mixLine(m?: WorkoutMix): string | null {
  if (!m) return null;
  const parts = [[m.strength, 'strength'], [m.circuit, m.circuit === 1 ? 'circuit' : 'circuits'], [m.cardio, 'cardio']].filter(([n]) => n as number > 0).map(([n, l]) => `${n} ${l}`);
  return parts.length ? `${parts.join(', ')}${m.superset > 0 ? ` (${m.superset} with supersets)` : ''}.` : null;
}

export type SummaryPeriod = 'week' | 'month' | 'quarter' | 'year';
export const SUMMARY_PERIODS: ReadonlyArray<{ id: SummaryPeriod; label: string; title: string; vs: string }> = [
  { id: 'week', label: 'Week', title: 'This week', vs: 'last week' },
  { id: 'month', label: 'Month', title: 'This month', vs: 'last month' },
  { id: 'quarter', label: '3 months', title: 'Last 3 months', vs: 'the 3 months before' },
  { id: 'year', label: 'Year', title: 'Last 12 months', vs: 'the 12 months before' },
];

/**
 * Totals for one period and the one before it. The long periods are counted from the workouts the app has loaded; `pageSize` is how many it
 * loads at most, so when older ones may be missing `prev` is null and no comparison is made up.
 */
export function periodTotals(summary: BasicInsights['summary'], sessions: WorkoutSession[], period: SummaryPeriod, now = new Date(), pageSize = 500): { cur: PeriodTotals; prev: PeriodTotals | null } {
  if (period === 'week') return { cur: summary.week, prev: summary.previousWeek };
  if (period === 'month') return { cur: summary.month, prev: summary.previousMonth };
  const end = now.getTime() + 1, span = (period === 'quarter' ? 91 : 365) * DAY;
  const oldest = Math.min(...sessions.map((s) => Date.parse(s.completedAt)));
  const complete = sessions.length < pageSize || oldest <= end - 2 * span;
  return { cur: totals(sessions, end - span, end), prev: complete ? totals(sessions, end - 2 * span, end - span) : null };
}

/** Pro analytics: muscle distribution, trained-exercise list and a rule-based monthly report (last 30 days). */
export function advancedInsights(
  sessions: WorkoutSession[],
  profile: Pick<UserProfile, 'targetMuscles'>,
  now = new Date(),
): AdvancedInsights {
  const periodDays = 30;
  const since = now.getTime() - periodDays * DAY;
  const groups = new Map<MuscleGroup, { sets: number; volumeKg: number }>();
  const trained = new Map<string, { name: string; sessions: number; bestE1RM: number; lastTrained: string }>();
  const lifts = new Map<string, { name: string; weightKg: number; reps: number; e1rm: number }>();

  for (const s of sessions) {
    const at = Date.parse(s.completedAt);
    for (const ex of s.exercises) {
      let exBest = 0;
      for (const set of ex.sets) {
        if (!set.completed || set.type === 'warmup') continue;
        const e1rm = set.weightKg > 0 && set.reps > 0 ? estimateOneRepMax(set.weightKg, set.reps) : 0;
        exBest = Math.max(exBest, e1rm);
        if (at >= since) {
          const g = groups.get(ex.muscleGroup) ?? { sets: 0, volumeKg: 0 };
          g.sets += 1;
          g.volumeKg += set.weightKg * set.reps;
          groups.set(ex.muscleGroup, g);
          if (e1rm > 0) {
            const cur = lifts.get(ex.exerciseId);
            if (!cur || e1rm > cur.e1rm) lifts.set(ex.exerciseId, { name: ex.exerciseName, weightKg: set.weightKg, reps: set.reps, e1rm });
          }
        }
      }
      const t = trained.get(ex.exerciseId) ?? { name: ex.exerciseName, sessions: 0, bestE1RM: 0, lastTrained: s.completedAt };
      t.sessions += 1;
      t.bestE1RM = Math.max(t.bestE1RM, exBest);
      if (s.completedAt > t.lastTrained) t.lastTrained = s.completedAt;
      trained.set(ex.exerciseId, t);
    }
  }

  const totalSets = Array.from(groups.values()).reduce((a, g) => a + g.sets, 0);
  const muscleDistribution = Array.from(groups, ([group, g]) => ({
    group,
    sets: g.sets,
    volumeKg: Math.round(g.volumeKg),
    pct: totalSets ? Math.round((g.sets / totalSets) * 100) : 0,
  })).sort((a, b) => b.sets - a.sets);

  const mostTrained = muscleDistribution[0]?.group ?? null;
  const undertrained = (profile.targetMuscles ?? []).filter((m) => (groups.get(m)?.sets ?? 0) < 6);
  const notes: string[] = [];
  if (!totalSets) notes.push('No completed sets in the last 30 days yet — log a workout to see your report.');
  else {
    if (mostTrained) notes.push(`${mostTrained} got the most work (${muscleDistribution[0].pct}% of your sets).`);
    if (undertrained.length) notes.push(`Target muscles with under 6 sets this month: ${undertrained.join(', ')}.`);
    const push = (groups.get('Chest')?.sets ?? 0) + (groups.get('Shoulders')?.sets ?? 0) + (groups.get('Triceps')?.sets ?? 0);
    const pull = (groups.get('Back')?.sets ?? 0) + (groups.get('Biceps')?.sets ?? 0);
    if (push > 0 && pull > 0 && (push / pull > 1.6 || pull / push > 1.6)) {
      notes.push(push > pull ? 'Pushing volume is well ahead of pulling — consider adding rows or pulldowns.' : 'Pulling volume is well ahead of pushing — consider adding a press.');
    }
  }

  return {
    muscleDistribution,
    trainedExercises: Array.from(trained, ([exerciseId, t]) => ({ exerciseId, ...t })).sort((a, b) => b.sessions - a.sessions),
    report: {
      periodDays,
      topLifts: Array.from(lifts.values())
        .sort((a, b) => b.e1rm - a.e1rm)
        .slice(0, 5)
        .map(({ name, weightKg, reps }) => ({ name, weightKg, reps })),
      mostTrained,
      undertrained,
      notes,
    },
  };
}

export interface ExercisePoint {
  date: string;
  topWeightKg: number;
  bestE1RM: number;
  volumeKg: number;
  bestSetReps: number;
}

/** Per-session progression for one exercise (oldest first). Warm-ups are ignored. */
export function exerciseProgression(sessions: WorkoutSession[], exerciseId: string): ExercisePoint[] {
  const points: ExercisePoint[] = [];
  for (const s of [...sessions].sort((a, b) => (a.completedAt < b.completedAt ? -1 : 1))) {
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      let top = 0;
      let best = 0;
      let reps = 0;
      let vol = 0;
      for (const set of ex.sets) {
        if (!set.completed || set.type === 'warmup') continue;
        vol += set.weightKg * set.reps;
        top = Math.max(top, set.weightKg);
        const e = set.weightKg > 0 && set.reps > 0 ? estimateOneRepMax(set.weightKg, set.reps) : 0;
        if (e > best) {
          best = e;
          reps = set.reps;
        }
      }
      if (vol > 0 || best > 0) points.push({ date: s.completedAt.slice(0, 10), topWeightKg: top, bestE1RM: best, volumeKg: Math.round(vol), bestSetReps: reps });
    }
  }
  return points;
}
