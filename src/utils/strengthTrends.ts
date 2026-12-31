/**
 * How each lift is moving, and what to try when it stops. The stall decision itself comes from the progression engine; this file adds
 * the measured change, a next milestone and concrete ways out that are computed from the same logs.
 */
import type { WorkoutSession } from '../types/repwise.ts';
import { daysBetween, fmtKg, historyFor, isWorkingSet, roundToIncrement, type ProgressionRecommendation } from './progressionEngine.ts';
import { KG_PER_LB } from './units.ts';
import { estimateOneRepMax } from './fitnessMath.ts';

export type LiftStatus = 'new' | 'progressing' | 'steady' | 'slipping' | 'plateau';
export interface LiftPoint { date: string; value: number }
export interface PlateauOption { kind: 'reset' | 'deload' | 'reps' | 'volume' | 'swap' | 'effort'; title: string; why: string; exerciseId?: string }
export interface LiftTrend {
  exerciseId: string;
  name: string;
  /** kg = estimated one-rep max; reps = best set, for exercises done without weight. */
  unit: 'kg' | 'reps';
  points: LiftPoint[];
  current: number;
  best: number;
  bestDate: string;
  change: number;
  changePct: number | null;
  /** Days between the first and last point. */
  spanDays: number;
  sessions: number;
  status: LiftStatus;
  note: string;
  milestone: { target: number; remaining: number; weeks: number | null } | null;
  options: PlateauOption[];
}

export const TREND_DAYS = 84;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayText = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Least-squares slope per week, only when the points really follow a line. */
export function weeklySlope(points: LiftPoint[]): number | null {
  if (points.length < 5) return null;
  const x = points.map((p) => daysBetween(points[0].date, p.date) / 7);
  if (x[x.length - 1] < 4) return null;
  const y = points.map((p) => p.value);
  const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0), sxy = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0), syy = y.reduce((a, v) => a + (v - my) ** 2, 0);
  if (sxx === 0 || syy === 0) return null;
  const slope = sxy / sxx;
  return (sxy * sxy) / (sxx * syy) >= 0.5 ? slope : null;
}

export function nextMilestone(best: number, points: LiftPoint[], unit: 'kg' | 'lb' = 'kg'): LiftTrend['milestone'] {
  if (best <= 0) return null;
  // Round numbers in the unit the person trains in: tens of kilograms, or 25s of pounds.
  const per = unit === 'lb' ? KG_PER_LB : 1, shown = best / per;
  const step = unit === 'lb' ? (shown >= 90 ? 25 : 10) : shown >= 40 ? 10 : 5;
  const target = Math.round((Math.floor(shown / step + 1e-3) + 1) * step * per * 100) / 100;
  const slope = weeklySlope(points);
  // Projected from the current level and only for the near future; progress slows down, so nothing beyond 26 weeks is shown.
  const weeks = slope && slope > 0 ? Math.ceil((target - points[points.length - 1].value) / slope) : null;
  return { target, remaining: r1(target - best), weeks: weeks !== null && weeks >= 1 && weeks <= 26 ? weeks : null };
}

export function plateauOptions(rec: ProgressionRecommendation, ctx: { muscle?: string; weeklySets?: number | null; swap?: { exerciseId: string; name: string } | null }): PlateauOption[] {
  const last = rec.evidence.at(-1);
  if (!last) return [];
  const out: PlateauOption[] = [];
  const w = last.topSetWeight, inc = rec.incrementKg ?? 2.5;
  const lighter = w > 0 ? Math.min(roundToIncrement(w * 0.9, inc), w - inc) : 0;
  if (rec.action === 'deload') {
    out.push({ kind: 'deload', title: `Take one lighter week${rec.nextWeightKg ? ` at ${fmtKg(rec.nextWeightKg)} kg` : ''}${rec.targetSets ? `, ${rec.targetSets} sets` : ''}`, why: rec.reasons[0] });
  } else if (lighter > 0) {
    out.push({ kind: 'reset', title: `Drop to ${fmtKg(lighter)} kg and build back up`, why: `Your top set has been around ${fmtKg(w)} kg × ${last.reps}. Restarting about 10% lighter gives you room to add reps again.` });
  }
  if (rec.targetRepRange && w > 0) {
    const heavy = rec.targetRepRange.min > 6;
    out.push(heavy
      ? { kind: 'reps', title: 'Spend three weeks at 4 to 6 reps with more weight', why: `You have been working in ${rec.targetRepRange.min} to ${rec.targetRepRange.max} reps. A heavier block often moves the weight you can use for higher reps later.` }
      : { kind: 'reps', title: 'Spend three weeks at 8 to 10 reps with less weight', why: `You have been working in ${rec.targetRepRange.min} to ${rec.targetRepRange.max} reps. Extra reps at a lighter weight add practice and volume without grinding.` });
  }
  if (rec.action !== 'deload' && ctx.muscle && typeof ctx.weeklySets === 'number' && ctx.weeklySets > 0 && ctx.weeklySets < 10) {
    out.push({ kind: 'volume', title: 'Add one set each session', why: `${ctx.muscle} gets about ${ctx.weeklySets} sets a week in total, so there is room for more.` });
  }
  if (ctx.swap) out.push({ kind: 'swap', title: `Swap to ${ctx.swap.name} for four to six weeks`, why: 'It trains the same main muscles in a different way. Come back to this lift afterwards.', exerciseId: ctx.swap.exerciseId });
  if (rec.evidence.slice(-3).every((e) => e.rpe === null)) out.push({ kind: 'effort', title: 'Log RPE for the next few sessions', why: 'Without it there is no way to tell whether you need more effort or more rest.' });
  return out.slice(0, 4);
}

export function buildLiftTrends(input: {
  sessions: WorkoutSession[]; recommendations: ProgressionRecommendation[]; today: string; limit?: number; unit?: 'kg' | 'lb';
  context?: (exerciseId: string) => { muscle?: string; weeklySets?: number | null; swap?: { exerciseId: string; name: string } | null };
}): LiftTrend[] {
  const out: LiftTrend[] = [];
  for (const rec of input.recommendations) {
    const hist = historyFor(input.sessions, rec.exerciseId)
      .map((h) => ({ date: h.date.slice(0, 10), sets: h.sets.filter(isWorkingSet) }))
      .filter((h) => h.sets.length > 0 && daysBetween(h.date, input.today) >= 0 && daysBetween(h.date, input.today) <= TREND_DAYS)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!hist.length || !rec.exerciseName) continue;
    const weighted = hist.filter((h) => h.sets.some((s) => s.weightKg > 0)).length > hist.length / 2;
    const points: LiftPoint[] = hist
      .map((h) => ({ date: h.date, value: weighted ? Math.max(...h.sets.map((s) => estimateOneRepMax(s.weightKg, s.reps))) : Math.max(...h.sets.map((s) => s.reps)) }))
      .filter((p) => p.value > 0);
    if (!points.length) continue;
    const unit = weighted ? 'kg' : 'reps';
    const n = points.length;
    const half = Math.max(1, Math.min(2, Math.floor(n / 2)));
    const start = Math.max(...points.slice(0, half).map((p) => p.value));
    const current = Math.max(...points.slice(-half).map((p) => p.value));
    const top = points.reduce((b, p) => (p.value > b.value ? p : b), points[0]);
    const change = r1(current - start);
    const changePct = start > 0 ? r1((change / start) * 100) : null;
    const spanDays = daysBetween(points[0].date, points[n - 1].date);
    const plateau = rec.stalled || rec.action === 'deload';
    const status: LiftStatus = n < 3 ? 'new' : plateau ? 'plateau' : (changePct ?? 0) >= 2 ? 'progressing' : (changePct ?? 0) <= -3 ? 'slipping' : 'steady';
    const span = spanDays >= 14 ? `${Math.round(spanDays / 7)} weeks` : `${spanDays} days`;
    const amount = `${change > 0 ? '+' : change < 0 ? '−' : ''}${fmtKg(Math.abs(change))} ${unit}`;
    const note = status === 'new' ? `${n} ${n === 1 ? 'session' : 'sessions'} logged. Three are needed to see a trend.`
      : status === 'plateau' ? `No new best in the last few sessions. ${fmtKg(top.value)} ${unit} is still your best, from ${dayText(top.date)}.`
        : status === 'progressing' ? `${amount} over ${span}.`
          : status === 'slipping' ? `${amount} over ${span}. A break, a hard week or fewer sets can all cause this.`
            : `Holding around ${fmtKg(current)} ${unit} over ${span}.`;
    out.push({
      exerciseId: rec.exerciseId, name: rec.exerciseName, unit, points, current, best: top.value, bestDate: top.date, change, changePct, spanDays, sessions: n, status, note,
      milestone: weighted && n >= 3 ? nextMilestone(top.value, points, input.unit) : null,
      options: status === 'plateau' ? plateauOptions(rec, input.context?.(rec.exerciseId) ?? {}) : [],
    });
  }
  const order: Record<LiftStatus, number> = { plateau: 0, slipping: 1, progressing: 2, steady: 3, new: 4 };
  return out.sort((a, b) => order[a.status] - order[b.status] || b.points.at(-1)!.date.localeCompare(a.points.at(-1)!.date) || a.name.localeCompare(b.name)).slice(0, input.limit ?? 12);
}

/** Free plan: plateaus and their options are Pro, as in the rest of the app, so the lift reads as holding. */
export const withoutPlateau = (t: LiftTrend): LiftTrend =>
  t.status !== 'plateau' ? { ...t, options: [] } : { ...t, status: 'steady', options: [], note: `Holding around ${fmtKg(t.current)} ${t.unit}.` };
