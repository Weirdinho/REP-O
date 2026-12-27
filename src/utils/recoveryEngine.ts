/**
 * Readiness guidance from the training log and a self-reported check-in.
 *
 * PURE and deterministic. This is a transparent rule set, not a measurement: there is no heart-rate, HRV or wearable data,
 * only (a) hard sets the person logged, (b) soreness 0-3 per muscle group, overall fatigue 1-5 and optional sleep hours that
 * they typed in. It never claims physiological recovery and never diagnoses; severe soreness gets rest advice and a generic
 * "see a professional if the pain is sharp or persistent" note.
 */
import type { Exercise, MuscleGroup, WorkoutSession } from '../types/repwise.ts';
import { daysBetween, effectiveRpe, hardSetStatus, isCountableSet, muscleCredits } from './progressionEngine.ts';

export const RECOVERY_MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves'] as const;
export type RecoveryMuscle = (typeof RECOVERY_MUSCLES)[number];
export type ReadinessStatus = 'ready' | 'caution' | 'rest_suggested' | 'insufficient_data';
export type ReadinessGuidance = 'train_as_planned' | 'reduce_volume' | 'train_other_muscle_group' | 'lighter_session' | 'rest_day';
export type MuscleLoadLevel = 'low' | 'moderate' | 'high';

export const READINESS_DISCLAIMER =
  'This guidance only uses the sets you logged and what you reported in the check-in. It is not a measurement of physiological recovery and not medical advice.';
export const SEVERE_SORENESS_NOTE =
  'Severe soreness: rest or train areas that feel fine. If the pain is sharp, sudden or does not settle over a few days, consider talking to a qualified health professional.';

export interface CheckIn {
  /** 0 none, 1 mild, 2 moderate, 3 severe. Missing muscle = not reported. */
  soreness: Partial<Record<MuscleGroup, number>>;
  /** 1 (fresh) to 5 (exhausted). */
  fatigue: number;
  sleepHours?: number | null;
}

/** What the log says about one muscle group. */
export interface MuscleLoadInput {
  muscle: RecoveryMuscle;
  /** Whole days since the last logged hard set for this muscle (primary or secondary credit); null = none in the window. */
  daysSince: number | null;
  /** Credited hard sets in the last 7 days. */
  recentHardSets: number;
  /** Credited hard sets in the most recent session that trained it. */
  lastSessionHardSets: number;
  /** Mean effort (RPE) of those hard sets when logged. */
  avgRpe: number | null;
}

export interface PerMuscleReadiness {
  muscle: RecoveryMuscle;
  daysSince: number | null;
  recentHardSets: number;
  sorenessReported: number | null;
  load: MuscleLoadLevel;
}

export interface ReadinessResult {
  status: ReadinessStatus;
  guidance: ReadinessGuidance;
  reasons: string[];
  perMuscle: PerMuscleReadiness[];
  suggestedMuscles: string[];
  basis: { hasCheckIn: boolean; hasHistory: boolean; plannedMuscles: string[] };
  disclaimer: string;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function classifyLoad(hardSets: number, avgRpe: number | null): MuscleLoadLevel {
  if (hardSets >= 12 || (hardSets >= 8 && avgRpe !== null && avgRpe >= 9)) return 'high';
  if (hardSets >= 5) return 'moderate';
  return 'low';
}

/** Per-muscle load from logged sessions: looks back 14 days for "days since", 7 days for the hard-set counts. */
export function muscleLoadFromSessions(sessions: WorkoutSession[], exercises: Exercise[], today: string): MuscleLoadInput[] {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const acc = new Map<RecoveryMuscle, { days: number | null; recent: number; lastDay: number; lastSets: number; rpeSum: number; rpeN: number }>();
  for (const m of RECOVERY_MUSCLES) acc.set(m, { days: null, recent: 0, lastDay: -1, lastSets: 0, rpeSum: 0, rpeN: 0 });
  for (const s of sessions) {
    if (s.kind === 'circuit') continue;
    const age = daysBetween(s.completedAt, today);
    if (age < 0 || age >= 14) continue;
    const perSession = new Map<RecoveryMuscle, number>();
    for (const le of s.exercises) {
      const credits = muscleCredits(byId.get(le.exerciseId), le.muscleGroup);
      for (const set of le.sets) {
        const hs = { weightKg: set.weightKg, reps: set.reps, rpe: set.rpe, rir: set.rir, setType: set.type, completed: set.completed };
        if (!isCountableSet(hs) || hardSetStatus(hs) === 'easy') continue;
        const rpe = effectiveRpe(hs);
        for (const c of credits) {
          if (c.muscle === 'Full Body') continue;
          const m = c.muscle as RecoveryMuscle;
          perSession.set(m, (perSession.get(m) ?? 0) + c.credit);
          const a = acc.get(m)!;
          if (age < 7) {
            a.recent += c.credit;
            if (rpe !== null) {
              a.rpeSum += rpe;
              a.rpeN += 1;
            }
          }
        }
      }
    }
    for (const [m, sets] of perSession) {
      const a = acc.get(m)!;
      if (a.days === null || age < a.days) {
        a.days = age;
        a.lastSets = sets;
      } else if (age === a.days) a.lastSets += sets;
    }
  }
  return RECOVERY_MUSCLES.map((muscle) => {
    const a = acc.get(muscle)!;
    return { muscle, daysSince: a.days, recentHardSets: r1(a.recent), lastSessionHardSets: r1(a.lastSets), avgRpe: a.rpeN ? r1(a.rpeSum / a.rpeN) : null };
  });
}

export interface ReadinessInput {
  muscleLoad: MuscleLoadInput[];
  checkIn?: CheckIn | null;
  /** Muscle groups of today's planned session (empty / missing = nothing planned). */
  plannedMuscles?: string[];
}

const SORE_LABEL = ['none', 'mild', 'moderate', 'severe'];

export function assessReadiness(input: ReadinessInput): ReadinessResult {
  const planned = [...new Set((input.plannedMuscles ?? []).filter((m) => (RECOVERY_MUSCLES as readonly string[]).includes(m)))];
  const ci = input.checkIn ?? null;
  const loadBy = new Map(input.muscleLoad.map((m) => [m.muscle, m]));
  const hasHistory = input.muscleLoad.some((m) => m.daysSince !== null);

  const perMuscle: PerMuscleReadiness[] = RECOVERY_MUSCLES.map((muscle) => {
    const l = loadBy.get(muscle);
    const sore = ci?.soreness?.[muscle];
    return {
      muscle,
      daysSince: l?.daysSince ?? null,
      recentHardSets: l?.recentHardSets ?? 0,
      sorenessReported: typeof sore === 'number' ? sore : null,
      load: classifyLoad(l?.recentHardSets ?? 0, l?.avgRpe ?? null),
    };
  });
  const rowOf = (m: string) => perMuscle.find((p) => p.muscle === m)!;
  const base = { basis: { hasCheckIn: Boolean(ci), hasHistory, plannedMuscles: planned }, disclaimer: READINESS_DISCLAIMER };

  if (!ci && !hasHistory) {
    return {
      ...base,
      status: 'insufficient_data',
      guidance: 'train_as_planned',
      reasons: ['There is no recent training log and no check-in yet, so there is nothing to base guidance on. Log a workout or do the quick check-in to get guidance.'],
      perMuscle,
      suggestedMuscles: [],
    };
  }

  const reasons: string[] = [];
  let score = 0;
  const severe = RECOVERY_MUSCLES.filter((m) => ci?.soreness?.[m] === 3);
  const sorePlanned = planned.filter((m) => (ci?.soreness?.[m as MuscleGroup] ?? 0) >= 2);
  const hitRecently = planned.filter((m) => {
    const l = loadBy.get(m as RecoveryMuscle);
    return l && l.daysSince !== null && l.daysSince <= 1 && l.lastSessionHardSets >= 4;
  });
  const highPlanned = planned.filter((m) => rowOf(m).load === 'high' && !sorePlanned.includes(m) && !hitRecently.includes(m));

  if (!ci) reasons.push('No check-in for this day, so this is based on your training log only.');
  if (!hasHistory) reasons.push('No hard sets are logged in the last 14 days, so this is based on your check-in only.');

  if (ci) {
    if (ci.fatigue >= 5) {
      score += 3;
      reasons.push('You rated overall fatigue 5 of 5 (exhausted).');
    } else if (ci.fatigue === 4) {
      score += 2;
      reasons.push('You rated overall fatigue 4 of 5.');
    } else if (ci.fatigue === 3) {
      score += 1;
      reasons.push('You rated overall fatigue 3 of 5.');
    }
    if (typeof ci.sleepHours === 'number') {
      if (ci.sleepHours < 5) {
        score += 2;
        reasons.push(`You reported ${ci.sleepHours} hours of sleep, which is short.`);
      } else if (ci.sleepHours < 6.5) {
        score += 1;
        reasons.push(`You reported ${ci.sleepHours} hours of sleep, a little short.`);
      }
    }
    if (severe.length) reasons.push(`Soreness is rated severe (3) for ${severe.join(', ')}. ${SEVERE_SORENESS_NOTE}`);
    for (const m of sorePlanned.filter((x) => !severe.includes(x as RecoveryMuscle))) {
      score += 2;
      reasons.push(`${m} soreness is ${SORE_LABEL[ci.soreness[m as MuscleGroup] as number]} (${ci.soreness[m as MuscleGroup]} of 3) and ${m} is in today's plan.`);
    }
  }
  for (const m of hitRecently) {
    const l = loadBy.get(m as RecoveryMuscle)!;
    score += 2;
    reasons.push(`${m} had ${l.lastSessionHardSets} hard sets ${l.daysSince === 0 ? 'today' : 'yesterday'} and is in today's plan.`);
  }
  for (const m of highPlanned) {
    score += 1;
    const r = rowOf(m);
    reasons.push(`${m} has ${r.recentHardSets} hard sets in the last 7 days (high), and it is in today's plan.`);
  }
  score = Math.min(score, 9);

  // Which muscles look fine to train: not sore, not high load, not hit in the last day.
  const available = perMuscle
    .filter((p) => (p.sorenessReported ?? 0) <= 1 && p.load !== 'high' && (p.daysSince === null || p.daysSince >= 2))
    .sort((a, b) => (b.daysSince ?? 99) - (a.daysSince ?? 99) || a.muscle.localeCompare(b.muscle));
  const suggestedMuscles = available.slice(0, 4).map((p) => p.muscle as string);

  const plannedSevere = severe.filter((m) => planned.includes(m));
  const severeBlocks = severe.length > 0 && (planned.length === 0 || plannedSevere.length > 0 || severe.length >= 3);
  let status: ReadinessStatus;
  if (severeBlocks || score >= 5) status = 'rest_suggested';
  else if (score >= 2 || severe.length > 0) status = 'caution';
  else status = 'ready';

  let guidance: ReadinessGuidance;
  if (status === 'ready') guidance = 'train_as_planned';
  else if (status === 'rest_suggested') guidance = 'rest_day';
  else {
    const conflicts = [...sorePlanned, ...hitRecently, ...highPlanned];
    const systemic = (ci?.fatigue ?? 0) >= 4 || (typeof ci?.sleepHours === 'number' && ci.sleepHours < 5);
    if (conflicts.length && suggestedMuscles.some((m) => !conflicts.includes(m))) guidance = 'train_other_muscle_group';
    else if (systemic) guidance = 'lighter_session';
    else guidance = 'reduce_volume';
  }

  if (status === 'rest_suggested' && !severeBlocks) reasons.push('Taken together, these signs point to taking a rest day.');
  if (status === 'caution' && guidance === 'train_other_muscle_group') reasons.push(`Consider training ${suggestedMuscles.filter((m) => ![...sorePlanned, ...hitRecently, ...highPlanned].includes(m)).join(', ')} instead.`);
  if (status === 'caution' && guidance === 'lighter_session') reasons.push('Keep it lighter today: fewer sets and stop well short of failure.');
  if (status === 'caution' && guidance === 'reduce_volume') reasons.push('Consider cutting the planned sets by roughly a third and keeping some reps in reserve.');
  if (status === 'ready') reasons.push(ci ? 'Nothing in your check-in or recent training log suggests holding back.' : 'Nothing in your recent training log suggests holding back, but there is no check-in to confirm how you feel.');

  return { ...base, status, guidance, reasons, perMuscle, suggestedMuscles };
}

/** Convenience wrapper: derive the per-muscle load from sessions, then assess. */
export function readinessFromSessions(args: {
  today: string;
  sessions: WorkoutSession[];
  exercises: Exercise[];
  checkIn?: CheckIn | null;
  plannedMuscles?: string[];
}): ReadinessResult {
  return assessReadiness({
    muscleLoad: muscleLoadFromSessions(args.sessions, args.exercises, args.today),
    checkIn: args.checkIn,
    plannedMuscles: args.plannedMuscles,
  });
}
