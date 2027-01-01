/**
 * Progression engine: turns an exercise's recent history into a next-session target.
 *
 * PURE and deterministic (no clock, no randomness, no I/O): the same input always gives the same output, so every
 * recommendation can be explained with the real numbers that produced it. It uses "double progression": build reps
 * inside a rep range at one weight, and only add weight once the top of the range is reached on every working set
 * without maxing out effort. It never raises the weight just because a week passed.
 *
 * It does not measure muscle activation or physiology. "Hard sets" are a simple count of logged sets (see
 * HARD_SET_METHOD) and the stalled/deload rules only look at logged weight, reps and (if given) RPE/RIR.
 */
import { KG_PER_LB } from './units.ts';
import type { Exercise, MuscleGroup, PlannedExercise, SetType, UserProfile, WorkoutPlan, WorkoutSession } from '../types/repwise.ts';
import { estimateOneRepMax } from './fitnessMath.ts';

// ---------- types ----------
export type ProgressionGoal = 'strength' | 'hypertrophy' | 'fat_loss' | 'endurance';
export type ProgressionAction = 'increase_weight' | 'increase_reps' | 'hold' | 'repeat' | 'reduce' | 'deload' | 'insufficient_data';
export type Confidence = 'low' | 'medium' | 'high';
export type ServerSetType = SetType | 'restpause';
export type EquipmentKind = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';

export interface HistorySet {
  weightKg: number;
  reps: number;
  rpe?: number | null;
  rir?: number | null;
  setType?: ServerSetType | string | null;
  /** Defaults to true. Sets that were planned but not completed are ignored. */
  completed?: boolean;
}

export interface HistorySession {
  /** ISO date or date-time. Only the YYYY-MM-DD part is used. */
  date: string;
  sets: HistorySet[];
  /** Sets the plan asked for in this session (optional). If fewer were completed, weight is not increased. */
  plannedSets?: number;
  /** Stable id of the logged workout (used by the server as the recommendation's basis). */
  sessionId?: string;
}

export interface RepRange {
  min: number;
  max: number;
}

export interface ProgressionInput {
  exerciseId: string;
  exerciseName?: string;
  /** Free text from the exercise library, e.g. "Barbell & Flat Bench". */
  equipment?: string;
  exerciseType?: 'Compound' | 'Isolation';
  sessions: HistorySession[];
  /** Planned rep range. Default: goal/equipment based (8-12, or 5-8 for compound barbell lifts). */
  repRange?: RepRange;
  plannedSets?: number;
  goal?: ProgressionGoal;
  /** YYYY-MM-DD "today". Defaults to the latest session's date (so no gap is assumed). */
  today?: string;
  /** Sessions the person was expected to do recently but skipped. 3 or more stops any increase. */
  missedSessions?: number;
  /** Plates the person loads: suggestions land on 5 lb steps for pounds. Weights stay in kilograms. */
  unit?: 'kg' | 'lb';
}

export interface EvidencePoint {
  date: string;
  topSetWeight: number;
  reps: number;
  rpe: number | null;
  /** Number of working sets in that session. */
  sets: number;
}

export interface ProgressionRecommendation {
  exerciseId: string;
  exerciseName?: string;
  action: ProgressionAction;
  /** null for bodyweight (reps only) and for insufficient_data. */
  nextWeightKg: number | null;
  /** Reps to aim for on every working set next time (null when no number is suggested). */
  targetReps: number | null;
  targetRepRange: RepRange | null;
  targetSets: number | null;
  confidence: Confidence;
  reasons: string[];
  evidence: EvidencePoint[];
  stalled: boolean;
  sessionsAnalysed: number;
  /** True when the history shows reps built at one weight and then weight raised (double progression working). */
  progressionDetected: boolean;
  equipmentKind: EquipmentKind;
  incrementKg: number | null;
  goal: ProgressionGoal;
  basisSessionId?: string;
  basisDate?: string;
}

// ---------- constants ----------
export const MAX_SESSIONS_ANALYSED = 12;
export const LONG_GAP_DAYS = 14;
export const STALL_SESSIONS = 3;
export const HARD_SET_METHOD =
  'A hard set is a logged, completed set that is not a warm-up and was taken close to failure: RPE 7 or higher, or 3 or fewer ' +
  'reps in reserve (RIR). Sets with no RPE/RIR are counted as hard but flagged as "unknown intensity" so you can see how much of the ' +
  'number is a guess. Each set gives 1 set to the exercise\'s primary muscle group and 0.5 set to each secondary muscle group. ' +
  'This is a simple count of sets you logged; it is not a measurement of muscle activation or of how much a muscle recovered.';

const INCREMENT_KG: Record<EquipmentKind, number> = { barbell: 2.5, dumbbell: 2, machine: 2.5, cable: 2.5, bodyweight: 2.5, other: 2.5 };
const E1RM_TOL = 1.005;
const VOLUME_TOL = 1.02;

// ---------- small helpers ----------
const r1 = (n: number) => Math.round(n * 10) / 10;
export const fmtKg = (n: number): string => String(Math.round(n * 100) / 100);
const dayOf = (iso: string) => String(iso).slice(0, 10);
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${dayOf(toIso)}T00:00:00Z`) - Date.parse(`${dayOf(fromIso)}T00:00:00Z`)) / 86_400_000);
}
export function roundToIncrement(weight: number, inc: number): number {
  return Math.round(Math.round(weight / inc) * inc * 100) / 100;
}

export function equipmentKind(equipment: string | undefined): EquipmentKind {
  const e = (equipment ?? '').toLowerCase();
  if (!e.trim()) return 'other';
  if (/smith|barbell|ez[\s-]?bar|\bez\b|trap bar|landmine/.test(e)) return 'barbell';
  if (/dumbbell|kettlebell/.test(e)) return 'dumbbell';
  if (/cable|rope|pulley/.test(e)) return 'cable';
  if (/machine|press station|pec deck|sled|lever/.test(e)) return 'machine';
  if (/bodyweight|body weight|pull-?up bar|parallel bar|dip bar|band|none|\bmat\b/.test(e)) return 'bodyweight';
  return 'other';
}

export function incrementFor(kind: EquipmentKind, loadedBodyweight = false, unit: 'kg' | 'lb' = 'kg'): number | null {
  if (kind === 'bodyweight' && !loadedBodyweight) return null;
  return unit === 'lb' ? 5 * KG_PER_LB : INCREMENT_KG[kind];
}

export function goalFromProfile(goal: string | undefined): ProgressionGoal {
  switch (goal) {
    case 'Strength':
    case 'Athletic performance':
      return 'strength';
    case 'Fat loss':
      return 'fat_loss';
    case 'Endurance':
      return 'endurance';
    default:
      return 'hypertrophy';
  }
}

/** Parses "8-12", "10", "8–12 reps" into a range; anything else (e.g. "30s", "AMRAP") gives null. */
export function parseRepRange(reps: string | undefined | null): RepRange | null {
  // "12, 10, 8": a plan with its own number for each set.
  if (/^\s*\d{1,3}(\s*,\s*\d{1,3})+\s*(per (side|arm|leg))?\s*$/i.test(String(reps ?? ''))) {
    const list = String(reps).match(/\d+/g)!.map(Number).filter((n) => n > 0);
    return list.length ? { min: Math.min(...list), max: Math.max(...list) } : null;
  }
  const m = /^\s*(\d{1,3})\s*(?:[-–to]+\s*(\d{1,3}))?\s*(?:reps?)?\s*(?:per (?:side|arm|leg))?\s*$/i.exec(String(reps ?? ''));
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (a < 1 || b < 1) return null;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/** Default range: 8-12; heavier compound barbell lifts 5-8 (3-6 for a strength goal); endurance 12-20 (8-12 compound barbell). */
export function defaultRepRange(goal: ProgressionGoal, kind: EquipmentKind, exerciseType?: string): RepRange {
  const mainLift = kind === 'barbell' && exerciseType === 'Compound';
  if (goal === 'endurance') return mainLift ? { min: 8, max: 12 } : { min: 12, max: 20 };
  if (goal === 'strength') return mainLift ? { min: 3, max: 6 } : exerciseType === 'Compound' ? { min: 5, max: 8 } : { min: 8, max: 12 };
  return mainLift ? { min: 5, max: 8 } : { min: 8, max: 12 };
}

// ---------- set classification (shared with the recovery engine) ----------
/** Working set: completed, reps logged, and a normal or to-failure set (not warm-up, drop, back-off or rest-pause work, which is lighter on purpose). */
export function isWorkingSet(s: HistorySet): boolean {
  if (s.completed === false) return false;
  if (!(s.reps > 0)) return false;
  const t = s.setType ?? 'normal';
  return t === 'normal' || t === 'failure';
}

/** Effort in RPE terms: RPE if logged, else 10 - RIR, else null (unknown). A set to failure counts as RPE 10. */
export function effectiveRpe(s: HistorySet): number | null {
  if (typeof s.rpe === 'number' && Number.isFinite(s.rpe)) return s.rpe;
  if (typeof s.rir === 'number' && Number.isFinite(s.rir)) return 10 - s.rir;
  if (s.setType === 'failure') return 10;
  return null;
}

/** Counted for weekly hard sets: any completed non-warm-up set with reps (drop / rest-pause sets are hard by nature). */
export function isCountableSet(s: HistorySet): boolean {
  return s.completed !== false && s.reps > 0 && (s.setType ?? 'normal') !== 'warmup';
}

export function hardSetStatus(s: HistorySet): 'hard' | 'unknown' | 'easy' {
  const t = s.setType ?? 'normal';
  if (t === 'drop' || t === 'restpause' || t === 'failure') return 'hard';
  const rpe = effectiveRpe(s);
  if (rpe === null) return 'unknown';
  return rpe >= 7 ? 'hard' : 'easy';
}

// ---------- per-session analysis ----------
interface SessionStat {
  date: string;
  sessionId?: string;
  working: HistorySet[];
  top: HistorySet[]; // sets at the top weight
  topWeight: number;
  topReps: number[]; // reps of sets at the top weight
  minReps: number;
  meanReps: number;
  maxRpe: number | null;
  meanRpe: number | null;
  rpeKnown: boolean;
  e1rm: number;
  volume: number; // kg*reps, or total reps for unweighted work
  totalReps: number;
  plannedSets?: number;
  completedAll: boolean;
}

function analyseSession(s: HistorySession): SessionStat | null {
  const working = s.sets.filter(isWorkingSet);
  if (working.length === 0) return null;
  const topWeight = Math.max(...working.map((w) => w.weightKg));
  const top = working.filter((w) => Math.abs(w.weightKg - topWeight) < 0.01);
  const topReps = top.map((w) => w.reps);
  const rpes = top.map(effectiveRpe).filter((x): x is number => x !== null);
  const totalReps = working.reduce((a, w) => a + w.reps, 0);
  const weighted = topWeight > 0;
  const bestSet = working.reduce((b, w) => (estimateOneRepMax(w.weightKg, w.reps) > estimateOneRepMax(b.weightKg, b.reps) ? w : b), working[0]);
  return {
    date: dayOf(s.date),
    sessionId: s.sessionId,
    working,
    top,
    topWeight,
    topReps,
    minReps: Math.min(...topReps),
    meanReps: topReps.reduce((a, b) => a + b, 0) / topReps.length,
    maxRpe: rpes.length ? Math.max(...rpes) : null,
    meanRpe: rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null,
    rpeKnown: rpes.length === top.length,
    e1rm: weighted ? estimateOneRepMax(bestSet.weightKg, bestSet.reps) : 0,
    volume: weighted ? working.reduce((a, w) => a + w.weightKg * w.reps, 0) : totalReps,
    totalReps,
    plannedSets: s.plannedSets,
    completedAll: s.plannedSets ? working.length >= s.plannedSets : true,
  };
}

/** Sessions since the last "new best" (e1RM +0.5%, volume +2%, or total reps for unweighted work). The first session is a best. */
function sessionsSinceImprovement(stats: SessionStat[]): number {
  let bestE = -1;
  let bestV = -1;
  let last = 0;
  stats.forEach((s, i) => {
    const better = i === 0 || s.e1rm > bestE * E1RM_TOL || s.volume > bestV * VOLUME_TOL || (s.e1rm === 0 && s.e1rm === bestE && s.totalReps > bestV);
    if (better) last = i;
    bestE = Math.max(bestE, s.e1rm);
    bestV = Math.max(bestV, s.volume);
  });
  return stats.length - 1 - last;
}

const levelDown = (c: Confidence): Confidence => (c === 'high' ? 'medium' : 'low');

// ---------- main entry ----------
export function recommendProgression(input: ProgressionInput): ProgressionRecommendation {
  const kind = equipmentKind(input.equipment);
  const goal = input.goal ?? 'hypertrophy';
  const range = input.repRange ?? defaultRepRange(goal, kind, input.exerciseType);

  const ordered = input.sessions
    .map((s, i) => ({ s, i }))
    .sort((a, b) => String(a.s.date).localeCompare(String(b.s.date)) || a.i - b.i)
    .map((x) => analyseSession(x.s))
    .filter((x): x is SessionStat => x !== null)
    .slice(-MAX_SESSIONS_ANALYSED);
  const n = ordered.length;
  const last = ordered[n - 1];
  const loaded = ordered.some((s) => s.topWeight > 0);
  const incKg = incrementFor(kind, loaded, input.unit);
  const unweighted = !loaded;

  const base = {
    exerciseId: input.exerciseId,
    exerciseName: input.exerciseName,
    sessionsAnalysed: n,
    equipmentKind: kind,
    incrementKg: incKg,
    goal,
    progressionDetected: false,
  };

  if (n < 2) {
    return {
      ...base,
      action: 'insufficient_data',
      nextWeightKg: null,
      targetReps: null,
      targetRepRange: null,
      targetSets: null,
      confidence: 'low',
      reasons: [
        n === 0
          ? 'No completed working sets are logged for this exercise yet, so no target can be suggested.'
          : 'Only one session with working sets is logged for this exercise. At least two sessions are needed before a target is suggested.',
      ],
      evidence: [],
      stalled: false,
    };
  }

  const today = input.today ? dayOf(input.today) : last.date;
  const gapDays = Math.max(0, daysBetween(last.date, today));
  const plannedSets = input.plannedSets ?? last.plannedSets;
  const lastSetCount = last.working.length;
  const targetSets = plannedSets ?? lastSetCount;
  const w = last.topWeight;
  const prev = ordered[n - 2];
  const evidence: EvidencePoint[] = ordered.slice(-6).map((s) => ({
    date: s.date,
    topSetWeight: s.topWeight,
    reps: s.top.reduce((b, x) => (x.reps > b ? x.reps : b), 0),
    rpe: s.maxRpe,
    sets: s.working.length,
  }));
  const since = sessionsSinceImprovement(ordered);
  const stalled = n >= STALL_SESSIONS + 1 && since >= STALL_SESSIONS;
  const wTxt = unweighted ? '' : ` at ${fmtKg(w)} kg`;
  const repsTxt = (s: SessionStat) => (s.topReps.length > 1 ? s.topReps.join('/') : String(s.topReps[0]));
  const rangeTxt = `${range.min}-${range.max}`;

  const reasons: string[] = [];
  let confidence: Confidence = n >= 5 ? 'high' : n >= 3 ? 'medium' : 'low';
  if (last.maxRpe === null && confidence === 'high') confidence = 'medium';

  // Double progression recognised: the current weight was reached by raising it after reps were built at a lower weight.
  let runStart = n - 1;
  while (runStart > 0 && Math.abs(ordered[runStart - 1].topWeight - w) < 0.01) runStart--;
  const jumped = !unweighted && runStart > 0 && ordered[runStart - 1].topWeight > 0 && ordered[runStart - 1].topWeight < w && n - runStart <= 4;
  const progressionDetected = jumped;
  const result = (
    action: ProgressionAction,
    nextWeightKg: number | null,
    targetReps: number | null,
    over: Partial<ProgressionRecommendation> = {},
  ): ProgressionRecommendation => ({
    ...base,
    action,
    nextWeightKg,
    targetReps,
    targetRepRange: range,
    targetSets,
    confidence,
    reasons,
    evidence,
    stalled,
    progressionDetected,
    basisSessionId: last.sessionId,
    basisDate: last.date,
    ...over,
  });

  if (progressionDetected) {
    const before = ordered[runStart - 1];
    const atPrev: SessionStat[] = [];
    for (let i = runStart - 1; i >= 0 && Math.abs(ordered[i].topWeight - before.topWeight) < 0.01; i--) atPrev.unshift(ordered[i]);
    reasons.push(
      `Weight went up from ${fmtKg(before.topWeight)} kg to ${fmtKg(w)} kg (${ordered[runStart].date}) after ${
        atPrev.length > 1 ? `reps went ${atPrev.map((x) => Math.round(x.meanReps * 10) / 10).join(' → ')} at ${fmtKg(before.topWeight)} kg` : `${repsTxt(before)} reps at ${fmtKg(before.topWeight)} kg`
      }: that is double progression working as intended.`,
    );
  }

  // 1. Long gap: restart lighter, never progress.
  if (gapDays >= LONG_GAP_DAYS) {
    const pct = gapDays >= 28 ? 0.9 : 0.95;
    confidence = 'low';
    reasons.push(`It has been ${gapDays} days since the last session (${last.date}), so restart at about ${Math.round(pct * 100)}% of the last working weight instead of picking up where you left off.`);
    if (unweighted) {
      reasons.push(`Last time: ${repsTxt(last)} reps. Start with about ${Math.max(1, Math.round(last.minReps * pct))} reps per set and rebuild.`);
      return result('reduce', null, Math.max(1, Math.round(last.minReps * pct)));
    }
    const next = Math.min(w, roundToIncrement(w * pct, incKg ?? 2.5));
    const nextW = next < w ? next : roundToIncrement(w - (incKg ?? 2.5), incKg ?? 2.5);
    reasons.push(`Last working weight was ${fmtKg(w)} kg for ${repsTxt(last)} reps, so aim for ${fmtKg(nextW)} kg and work back up inside ${rangeTxt} reps.`);
    return result('reduce', Math.max(0, nextW), range.min);
  }

  // 2. Deload only when the logs support it.
  const lastThree = ordered.slice(-STALL_SESSIONS);
  const highEffort = lastThree.length === STALL_SESSIONS && lastThree.every((s) => s.rpeKnown && s.maxRpe !== null && s.maxRpe >= 9);
  const meanEffort = highEffort ? r1(lastThree.reduce((a, s) => a + (s.maxRpe as number), 0) / STALL_SESSIONS) : null;
  const e1Peak = Math.max(...ordered.map((s) => s.e1rm));
  const regressing = !unweighted && last.e1rm > 0 && last.e1rm < e1Peak * 0.97;
  // Continuous loading: sessions with no gap longer than 10 days, spanning 6+ weeks, then a drop from the peak.
  let streakStart = n - 1;
  while (streakStart > 0 && daysBetween(ordered[streakStart - 1].date, ordered[streakStart].date) <= 10) streakStart--;
  const streakDays = daysBetween(ordered[streakStart].date, last.date);
  const longLoading = streakDays >= 42 && n - streakStart >= 6 && regressing;
  if ((stalled && highEffort) || longLoading) {
    const targetDeloadSets = Math.max(1, Math.round(targetSets * 0.67));
    const dl = unweighted ? null : Math.min(w, roundToIncrement(w * 0.9, incKg ?? 2.5));
    if (stalled && highEffort) {
      reasons.push(
        `No new best (estimated 1RM or total volume) in the last ${since} sessions, and the top sets were logged at RPE ${meanEffort} on average (max ${Math.max(...lastThree.map((s) => s.maxRpe as number))}). Continuing to add load is not supported by these logs.`,
      );
    } else {
      reasons.push(
        `You have trained about weekly on this lift for ${Math.round(streakDays / 7)} weeks (${n - streakStart} sessions) and the latest estimated 1RM (${fmtKg(last.e1rm)} kg) is below your recent best (${fmtKg(e1Peak)} kg).`,
      );
    }
    reasons.push(
      `Suggested: one lighter week${dl !== null ? ` at about ${fmtKg(dl)} kg (about 90% of ${fmtKg(w)} kg)` : ''} with about ${targetDeloadSets} of your usual ${targetSets} sets, stopping well short of failure, then resume. Sleep, food and stress also affect results and are not seen here.`,
    );
    confidence = n >= 5 ? 'high' : 'medium';
    return result('deload', dl, range.max > range.min ? Math.round((range.min + range.max) / 2) : range.min, { targetSets: targetDeloadSets, stalled: true });
  }

  // 3b. Several missed sessions: do not progress.
  if ((input.missedSessions ?? 0) >= 3) {
    reasons.push(`${input.missedSessions} planned sessions were missed recently, so the load is not increased. Repeat ${unweighted ? '' : `${fmtKg(w)} kg for `}${repsTxt(last)} reps and rebuild consistency first.`);
    confidence = levelDown(confidence);
    return result('repeat', unweighted ? null : w, Math.min(range.max, last.minReps));
  }

  // 4. Missed the bottom of the range.
  const missedBottom = (s: SessionStat) => s.meanReps < range.min - 1e-9;
  if (missedBottom(last)) {
    if (missedBottom(prev)) {
      confidence = levelDown(confidence);
      if (unweighted) {
        reasons.push(`Reps averaged ${r1(prev.meanReps)} and then ${r1(last.meanReps)}, below the ${range.min} rep minimum, two sessions in a row. Try an easier variation or fewer sets, and build back to ${range.min}+ reps.`);
        return result('reduce', null, range.min);
      }
      const step = incKg ?? 2.5;
      let nextW = roundToIncrement(w * 0.925, step);
      if (nextW >= w) nextW = roundToIncrement(w - step, step);
      reasons.push(
        `Reps averaged ${r1(prev.meanReps)} (${fmtKg(prev.topWeight)} kg) and ${r1(last.meanReps)} (${fmtKg(w)} kg), under the ${range.min} rep minimum of the ${rangeTxt} range two sessions in a row. Drop about 7.5% to ${fmtKg(Math.max(0, nextW))} kg and rebuild reps.`,
      );
      return result('reduce', Math.max(0, nextW), range.min);
    }
    reasons.push(`Reps averaged ${r1(last.meanReps)} (${repsTxt(last)})${wTxt}, below the ${range.min} rep minimum of the ${rangeTxt} range once. Repeat the same weight and aim for ${range.min}+ reps on every set before changing anything.`);
    return result('repeat', unweighted ? null : w, range.min);
  }

  // 5. Top of range on every working set.
  const hitTop = last.topReps.every((r) => r >= range.max);
  const setsOk = !plannedSets || last.working.length >= plannedSets;
  if (hitTop && !setsOk) {
    reasons.push(`All ${last.working.length} sets reached ${range.max}+ reps${wTxt}, but only ${last.working.length} of ${plannedSets} planned sets were completed. Finish all ${plannedSets} sets before adding load.`);
    return result('hold', unweighted ? null : w, range.max);
  }
  if (hitTop) {
    const effortOk = last.maxRpe === null || last.maxRpe <= 9;
    const effortTxt = last.maxRpe === null ? 'no RPE/RIR logged, so effort is assumed manageable' : `highest RPE ${last.maxRpe}`;
    if (!effortOk) {
      reasons.push(`Every set reached the top of the range (${repsTxt(last)} reps${wTxt}) but at RPE ${last.maxRpe}, with no reps left in reserve. Repeat it and aim to finish with at least 1 rep in reserve before adding load.`);
      return result('hold', unweighted ? null : w, range.max);
    }
    if (unweighted) {
      const target = Math.max(...last.topReps) + 1;
      reasons.push(`Every set reached ${repsTxt(last)} reps (top of the ${rangeTxt} range, ${effortTxt}). This exercise uses body weight only, so progress by adding reps: aim for ${target} per set, or move to a harder variation / add load once reps feel easy.`);
      return result('increase_reps', null, target);
    }
    const nextW = roundToIncrement(w + (incKg ?? 2.5), incKg ?? 2.5);
    if (prev.topWeight === w && prev.topReps.every((r) => r >= range.max)) confidence = n >= 3 ? 'high' : confidence;
    reasons.push(
      `Every working set reached the top of the ${rangeTxt} range (${repsTxt(last)} reps${wTxt}, ${effortTxt}). Increase by ${fmtKg(nextW - w)} kg to ${fmtKg(nextW)} kg and drop back to ${range.min} reps, then build up again.`,
    );
    return result('increase_weight', nextW, range.min);
  }

  // 6. Stalled but no deload evidence: hold and say what the evidence is.
  if (stalled) {
    reasons.push(
      `No new best (estimated 1RM or total volume) in the last ${since} sessions${wTxt ? ` (latest ${repsTxt(last)} reps${wTxt})` : ''}. ${
        goal === 'fat_loss' ? 'Plateaus are common while eating in a deficit, so hold the weight and keep reps clean. ' : 'Hold the weight, keep reps clean and give it another session or two. '
      }${highEffort ? '' : 'There is not enough logged high-effort evidence for a deload, so none is suggested. '}If it stays flat, a variation of this exercise is a reasonable change.`,
    );
    return result('hold', unweighted ? null : w, Math.min(range.max, last.minReps + 1));
  }

  // 7. Inside the range: add a rep at the same weight.
  const target = Math.min(range.max, last.minReps + 1);
  reasons.push(
    `Latest session: ${repsTxt(last)} reps${wTxt}, inside the ${rangeTxt} range${last.maxRpe !== null ? ` (highest RPE ${last.maxRpe})` : ''}. Keep the weight and aim for ${target} reps on every set; add weight only after every set reaches ${range.max}.`,
  );
  return result('increase_reps', unweighted ? null : w, target);
}

// ---------- weekly hard sets ----------
export interface MuscleHardSets {
  muscle: MuscleGroup;
  hardSets: number;
  primarySets: number;
  secondarySets: number;
  /** Sets counted as hard only because no RPE/RIR was logged. */
  unknownIntensitySets: number;
}

export interface WeeklyHardSets {
  windowDays: number;
  from: string;
  to: string;
  totalHardSets: number;
  byMuscle: MuscleHardSets[];
  unknownIntensityShare: number;
  flagged: boolean;
  method: string;
}

export function muscleCredits(ex: Exercise | undefined, fallbackGroup: MuscleGroup): Array<{ muscle: MuscleGroup; credit: number }> {
  const primary = ex?.muscleGroup ?? fallbackGroup;
  const out = new Map<MuscleGroup, number>([[primary, 1]]);
  for (const m of ex?.secondaryMuscles ?? []) if (!out.has(m)) out.set(m, 0.5);
  return Array.from(out, ([muscle, credit]) => ({ muscle, credit }));
}

function sessionHardSets(session: WorkoutSession, byId: Map<string, Exercise>) {
  const out: Array<{ muscle: MuscleGroup; credit: number; status: 'hard' | 'unknown'; rpe: number | null }> = [];
  if (session.kind === 'circuit') return out;
  for (const le of session.exercises) {
    const credits = muscleCredits(byId.get(le.exerciseId), le.muscleGroup);
    for (const s of le.sets) {
      const hs: HistorySet = { weightKg: s.weightKg, reps: s.reps, rpe: s.rpe, rir: s.rir, setType: s.type, completed: s.completed };
      if (!isCountableSet(hs)) continue;
      const status = hardSetStatus(hs);
      if (status === 'easy') continue;
      for (const c of credits) out.push({ muscle: c.muscle, credit: c.credit, status, rpe: effectiveRpe(hs) });
    }
  }
  return out;
}

/** Hard sets per muscle group over the last `windowDays` days (default 7, ending on `today`). Circuit sessions are not counted. */
export function weeklyHardSets(sessions: WorkoutSession[], exercises: Exercise[], opts: { today?: string; windowDays?: number } = {}): WeeklyHardSets {
  const windowDays = opts.windowDays ?? 7;
  const today = opts.today ? dayOf(opts.today) : sessions.map((s) => dayOf(s.completedAt)).sort().pop() ?? '1970-01-01';
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const acc = new Map<MuscleGroup, MuscleHardSets>();
  let unknown = 0;
  let counted = 0;
  for (const s of sessions) {
    const age = daysBetween(s.completedAt, today);
    if (age < 0 || age >= windowDays) continue;
    for (const h of sessionHardSets(s, byId)) {
      const row = acc.get(h.muscle) ?? { muscle: h.muscle, hardSets: 0, primarySets: 0, secondarySets: 0, unknownIntensitySets: 0 };
      row.hardSets += h.credit;
      if (h.credit === 1) row.primarySets += 1;
      else row.secondarySets += 1;
      if (h.status === 'unknown') row.unknownIntensitySets += h.credit;
      acc.set(h.muscle, row);
      if (h.credit === 1) {
        counted += 1;
        if (h.status === 'unknown') unknown += 1;
      }
    }
  }
  const byMuscle = Array.from(acc.values())
    .map((r) => ({ ...r, hardSets: r1(r.hardSets), unknownIntensitySets: r1(r.unknownIntensitySets) }))
    .sort((a, b) => b.hardSets - a.hardSets || a.muscle.localeCompare(b.muscle));
  const share = counted ? r1(unknown / counted) : 0;
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - (windowDays - 1) * 86_400_000).toISOString().slice(0, 10);
  return {
    windowDays,
    from: start,
    to: today,
    totalHardSets: r1(byMuscle.reduce((a, r) => a + r.hardSets, 0)),
    byMuscle,
    unknownIntensityShare: share,
    flagged: share > 0,
    method: HARD_SET_METHOD,
  };
}

// ---------- plan builder ----------
export interface PlanBuildOptions {
  today?: string;
  /** Active plan: gives planned sets / rep ranges and which exercises to cover. */
  plan?: Pick<WorkoutPlan, 'exercises'> | null;
  /** Also cover exercises logged within this many days (default 42). */
  historyDays?: number;
  maxExercises?: number;
}

export interface ProgressionPlan {
  recommendations: ProgressionRecommendation[];
  stalledLifts: ProgressionRecommendation[];
  weeklyHardSets: WeeklyHardSets;
}

/** Sessions of one exercise in engine form (strength sessions only; circuit rounds are not progression data). */
export function historyFor(sessions: WorkoutSession[], exerciseId: string): HistorySession[] {
  const out: HistorySession[] = [];
  for (const s of sessions) {
    if (s.kind === 'circuit') continue;
    const sets: HistorySet[] = [];
    for (const le of s.exercises) {
      if (le.exerciseId !== exerciseId) continue;
      for (const x of le.sets) sets.push({ weightKg: x.weightKg, reps: x.reps, rpe: x.rpe, rir: x.rir, setType: x.type, completed: x.completed });
    }
    if (sets.length) out.push({ date: s.completedAt, sets, sessionId: s.id });
  }
  return out;
}

/** Sessions the person was expected to do in the last 14 days minus the ones logged (never negative). Days before their first workout are not counted as missed. */
export function missedSessionsEstimate(sessions: WorkoutSession[], profile: Pick<UserProfile, 'daysPerWeek'> | undefined, today: string): number {
  const days = profile?.daysPerWeek;
  if (!days || !sessions.length) return 0;
  const span = Math.min(14, Math.max(...sessions.map((s) => daysBetween(s.completedAt, today))) + 1);
  const done = sessions.filter((s) => s.kind !== 'circuit' && daysBetween(s.completedAt, today) >= 0 && daysBetween(s.completedAt, today) < 14).length;
  return Math.max(0, Math.round((days * Math.max(0, span)) / 7) - done);
}

export function buildProgressionPlan(
  userSessions: WorkoutSession[],
  exercises: Exercise[],
  profile?: Pick<UserProfile, 'goal' | 'daysPerWeek' | 'units'> | null,
  opts: PlanBuildOptions = {},
): ProgressionPlan {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const today = opts.today ? dayOf(opts.today) : userSessions.map((s) => dayOf(s.completedAt)).sort().pop() ?? '1970-01-01';
  const goal = goalFromProfile(profile?.goal);
  const historyDays = opts.historyDays ?? 42;
  const planned = new Map<string, PlannedExercise>();
  for (const p of opts.plan?.exercises ?? []) if (!p.durationSec && !p.distanceM && !planned.has(p.exerciseId)) planned.set(p.exerciseId, p);

  const ids: string[] = [...planned.keys()];
  const recent = [...userSessions].filter((s) => s.kind !== 'circuit').sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  for (const s of recent) {
    const age = daysBetween(s.completedAt, today);
    if (age < 0 || age > historyDays) continue;
    for (const le of s.exercises) if (!ids.includes(le.exerciseId) && le.sets.some((x) => x.completed)) ids.push(le.exerciseId);
  }
  const missed = missedSessionsEstimate(userSessions, profile ?? undefined, today);
  const recommendations = ids.slice(0, opts.maxExercises ?? 30).map((id) => {
    const ex = byId.get(id);
    const pe = planned.get(id);
    const name = ex?.name ?? pe?.exerciseName ?? recent.flatMap((s) => s.exercises).find((e) => e.exerciseId === id)?.exerciseName;
    return recommendProgression({
      exerciseId: id,
      exerciseName: name,
      equipment: ex?.equipment,
      exerciseType: ex?.exerciseType,
      sessions: historyFor(userSessions, id),
      repRange: parseRepRange(pe?.reps) ?? undefined,
      plannedSets: pe?.sets,
      goal,
      today,
      missedSessions: missed,
      unit: profile?.units?.weight,
    });
  });
  return {
    recommendations,
    stalledLifts: recommendations.filter((r) => r.stalled),
    weeklyHardSets: weeklyHardSets(userSessions, exercises, { today }),
  };
}

// ---------- previous performance ----------
export interface PreviousPerformance {
  exerciseId: string;
  sessionId: string;
  date: string;
  sets: Array<{ setNumber: number; weightKg: number; reps: number; rpe?: number; rir?: number; type: string }>;
  workingSets: number;
  topSet: { weightKg: number; reps: number } | null;
  totalReps: number;
  volumeKg: number;
  bestE1RM: number;
  /** What the person wrote about this exercise that day. */
  note?: string;
}

/** Most recent logged working-set summary per exercise (warm-ups excluded from the summary, kept out of `sets`). */
export function previousPerformance(sessions: WorkoutSession[], exerciseIds: string[]): Record<string, PreviousPerformance | null> {
  const newest = [...sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const out: Record<string, PreviousPerformance | null> = {};
  for (const id of exerciseIds) {
    out[id] = null;
    for (const s of newest) {
      if (s.kind === 'circuit') continue;
      const sets = s.exercises.filter((e) => e.exerciseId === id).flatMap((e) => e.sets).filter((x) => x.completed && x.type !== 'warmup' && x.reps > 0);
      if (!sets.length) continue;
      const working = sets.filter((x) => isWorkingSet({ weightKg: x.weightKg, reps: x.reps, setType: x.type, completed: x.completed }));
      const pool = working.length ? working : sets;
      const top = pool.reduce((b, x) => (x.weightKg > b.weightKg || (x.weightKg === b.weightKg && x.reps > b.reps) ? x : b), pool[0]);
      out[id] = {
        exerciseId: id,
        sessionId: s.id,
        date: s.completedAt,
        sets: sets.map((x, i) => ({
          setNumber: i + 1,
          weightKg: x.weightKg,
          reps: x.reps,
          ...(x.rpe !== undefined ? { rpe: x.rpe } : {}),
          ...(x.rir !== undefined ? { rir: x.rir } : {}),
          type: x.type ?? 'normal',
        })),
        workingSets: pool.length,
        topSet: { weightKg: top.weightKg, reps: top.reps },
        totalReps: pool.reduce((a, x) => a + x.reps, 0),
        volumeKg: Math.round(pool.reduce((a, x) => a + x.weightKg * x.reps, 0)),
        bestE1RM: Math.max(...pool.map((x) => estimateOneRepMax(x.weightKg, x.reps))),
        ...(s.exercises.find((e) => e.exerciseId === id && e.note)?.note ? { note: s.exercises.find((e) => e.exerciseId === id && e.note)!.note } : {}),
      };
      break;
    }
  }
  return out;
}
