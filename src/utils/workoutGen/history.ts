/** What the person's own logs say: recovery per muscle, how consistent they are and what they proved they can do. */
import type { Exercise, MuscleGroup, WorkoutSession } from '../../types/repwise.ts';
import { daysBetween, effectiveRpe, historyFor, isWorkingSet, recommendProgression, type HistorySession, type ProgressionRecommendation, type RepRange } from '../progressionEngine.ts';
import { muscleLoadFromSessions, type CheckIn } from '../recoveryEngine.ts';
import { exerciseMeta, LADDERS, levelRank } from './metadata.ts';
import { jointsFromPainAreas } from './params.ts';
import type { FitnessExperience } from '../../types/repwise.ts';
import type { Joint } from './metadata.ts';

export interface HistoryContext {
  today: string;
  sessions: WorkoutSession[];
  /** Strength sessions in the last 8 weeks. */
  recentCount: number;
  daysSinceLast: number | null;
  /** Hard sets per muscle: last 7 days, and how long ago the last hard session was. */
  load: Map<string, { days: number | null; week: number; last: number }>;
  checkIn: CheckIn | null;
  painJoints: Joint[];
  lastIds: Set<string>;
  circuits28: number;
  unit?: 'kg' | 'lb';
}
export const LAYOFF_DAYS = 21;
export function buildHistory(input: { sessions?: WorkoutSession[]; exercises: Exercise[]; today: string; checkIn?: CheckIn | null; painAreas?: string[]; unit?: 'kg' | 'lb' }): HistoryContext {
  const sessions = [...(input.sessions ?? [])].filter((s) => daysBetween(s.completedAt, input.today) >= 0).sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const strength = sessions.filter((s) => s.kind !== 'circuit');
  const last = sessions.at(-1), lastStrength = strength.at(-1);
  return {
    today: input.today, sessions, checkIn: input.checkIn ?? null, painJoints: jointsFromPainAreas(input.painAreas ?? []), unit: input.unit,
    recentCount: strength.filter((s) => daysBetween(s.completedAt, input.today) < 56).length,
    daysSinceLast: last ? daysBetween(last.completedAt, input.today) : null,
    load: new Map(muscleLoadFromSessions(sessions, input.exercises, input.today).map((m) => [m.muscle, { days: m.daysSince, week: m.recentHardSets, last: m.lastSessionHardSets }])),
    lastIds: new Set(lastStrength?.exercises.map((e) => e.exerciseId) ?? []),
    circuits28: sessions.filter((s) => s.kind === 'circuit' && daysBetween(s.completedAt, input.today) < 28).length,
  };
}
/** A muscle that was trained hard yesterday or today, or is reported sore. */
export const needsRest = (h: HistoryContext, m: MuscleGroup): 'trained' | 'sore' | null => {
  if ((h.checkIn?.soreness?.[m] ?? 0) >= 2) return 'sore';
  const l = h.load.get(m);
  return l && l.days !== null && l.days <= 1 && l.last >= 4 ? 'trained' : null;
};

export interface LadderAdvice { preferred: string; kind: 'harder' | 'easier' | 'same'; from: string; reason: string }
const summary = (s: HistorySession) => {
  const w = s.sets.filter(isWorkingSet);
  if (!w.length) return null;
  const rpes = w.map(effectiveRpe).filter((x): x is number => x !== null);
  return { n: w.length, min: Math.min(...w.map((x) => x.reps)), mean: w.reduce((a, x) => a + x.reps, 0) / w.length, rpe: rpes.length ? Math.max(...rpes) : null };
};
/**
 * For bodyweight movements the next step is usually a harder version, not a heavier weight. Moving up needs two sessions in a row at the
 * top of the range on every set, without maximal effort; two sessions below the range move the person back one step.
 */
export function ladderAdvice(h: HistoryContext, ladder: number, byId: Map<string, Exercise>, usable: (id: string) => boolean): LadderAdvice | null {
  const ids = LADDERS[ladder];
  let best: { id: string; hist: HistorySession[]; at: string } | null = null;
  for (const id of ids) {
    if (!byId.has(id)) continue;
    const hist = historyFor(h.sessions, id);
    const at = hist.at(-1)?.date ?? '';
    if (hist.length && daysBetween(at, h.today) <= 120 && (!best || at > best.at)) best = { id, hist, at };
  }
  if (!best) return null;
  const ex = byId.get(best.id)!, range = exerciseMeta(ex).range, pos = ids.indexOf(best.id);
  const [prev, last] = [best.hist.at(-2), best.hist.at(-1)!].map((s) => (s ? summary(s) : null));
  const same: LadderAdvice = { preferred: best.id, kind: 'same', from: best.id, reason: '' };
  if (!last || !prev || daysBetween(best.at, h.today) > LAYOFF_DAYS) return same;
  const top = (s: { n: number; min: number; rpe: number | null }) => s.n >= 2 && s.min >= range.max && (s.rpe === null || s.rpe <= 9);
  if (top(last) && top(prev)) {
    const next = ids.slice(pos + 1).find((id) => byId.has(id) && usable(id));
    if (next) return { preferred: next, kind: 'harder', from: best.id, reason: `You reached ${range.max}+ on every set of ${ex.name} in your last two sessions, so this is the next step up.` };
  }
  if (last.mean < range.min && prev.mean < range.min) {
    const easier = ids.slice(0, pos).reverse().find((id) => byId.has(id) && usable(id));
    if (easier) return { preferred: easier, kind: 'easier', from: best.id, reason: `Your last two sessions of ${ex.name} fell short of ${range.min} reps, so this easier version lets you rebuild with good form.` };
  }
  return same;
}

export function progressionFor(h: HistoryContext, ex: Exercise, range: RepRange, goal: 'hypertrophy' | 'strength' | 'fat_loss' | 'endurance'): (ProgressionRecommendation & { once?: { weightKg: number; reps: number } }) | null {
  const hist = historyFor(h.sessions, ex.id);
  if (!hist.length) return null;
  const rec = recommendProgression({ exerciseId: ex.id, exerciseName: ex.name, equipment: ex.equipment, exerciseType: ex.exerciseType, sessions: hist, repRange: range, goal, today: h.today, unit: h.unit });
  if (rec.action !== 'insufficient_data') return rec;
  const w = hist.at(-1)!.sets.filter(isWorkingSet);
  if (!w.length) return null;
  const top = w.reduce((a, b) => (b.weightKg > a.weightKg ? b : a));
  return { ...rec, once: { weightKg: top.weightKg, reps: top.reps } };
}

/**
 * Whether the logs support the chosen level. The level the person picks stays in charge; without evidence the first sessions start at the
 * lower end of the volume and stop further from failure.
 */
export function easeIn(h: HistoryContext, level: FitnessExperience): string | null {
  if (h.daysSinceLast !== null && h.daysSinceLast >= LAYOFF_DAYS) return `It has been ${h.daysSinceLast} days since your last logged workout, so this starts with fewer sets and stops further from failure.`;
  if (levelRank(level) > 0 && h.recentCount < 3) return `You have ${h.recentCount === 0 ? 'no' : `only ${h.recentCount}`} recent logged strength workout${h.recentCount === 1 ? '' : 's'}, so the exercises match your ${level.toLowerCase()} level but the first sessions start at the lower end of the volume.`;
  return null;
}
