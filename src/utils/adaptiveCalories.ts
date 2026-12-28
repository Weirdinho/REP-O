/**
 * Adaptive calorie target. Pure and deterministic.
 *
 * Idea: the starting target comes from a formula (Mifflin-St Jeor x activity). Real life differs, so after enough data we
 * compare what the person actually ate with how their weight actually moved, work out the energy they seem to be burning,
 * and nudge the target toward it. Everything here is an ESTIMATE and is presented as one.
 *
 * Safeguards (each tested):
 *  - nothing is suggested without enough weigh-ins and enough logged days (days with almost nothing logged are treated as
 *    incomplete, not as real fasting days)
 *  - the observed estimate only gets a partial vote (never more than half) and can never move the energy estimate more than
 *    20% away from the formula
 *  - one step is at most 100 kcal, small differences are ignored, and there is a 7-day gap between changes
 *  - never below 1,200 kcal (female) / 1,500 kcal (male), and never a push down when logged intake is already below that floor
 *  - implausible weight swings are treated as unreliable data, not acted on
 *  - under 18s, and people who set their own targets, get no automatic suggestions
 *  - it only ever SUGGESTS. Applying a change is a separate explicit action by the person.
 */
import type { ActivityLevel, NutritionObjective, Sex } from '../types/nutrition.ts';
import { calculateBmr, calculateTdee, macrosForCalories } from './nutritionMath.ts';
import { addDays, dayDiff } from './tz.ts';

export const KCAL_PER_KG = 7700; // common approximation for body-weight change; real tissue energy varies
export const WINDOW_DAYS = 21;
export const MIN_WEIGH_INS = 4;
export const MIN_SPAN_DAYS = 10;
export const MIN_LOGGED_DAYS = 14;
/** A day with less than this logged is treated as incomplete logging rather than real intake. */
export const MIN_PLAUSIBLE_DAY_KCAL = 800;
export const MAX_STEP_KCAL = 100;
export const IGNORE_BELOW_KCAL = 50;
export const COOLDOWN_DAYS = 7;
export const MAX_OBSERVED_WEIGHT = 0.5;
export const MAX_TDEE_DRIFT = 0.2;
export const MIN_ADAPT_AGE = 18;
export const floorKcal = (sex: Sex) => (sex === 'male' ? 1500 : 1200);

export interface WeighIn { date: string; weightKg: number }
export interface IntakeDay { date: string; kcal: number; entries: number }

export interface AdaptiveInput {
  today: string;
  sex: Sex;
  age: number;
  heightCm: number;
  activity: ActivityLevel;
  objective: NutritionObjective;
  /** Weight the goal was last set with (used only when there are no weigh-ins). */
  baselineWeightKg: number;
  currentTarget: number;
  /** The person typed their own targets. */
  manual: boolean;
  weighIns: WeighIn[];
  intake: IntakeDay[];
  lastAdjustedDate?: string | null;
  snoozeUntil?: string | null;
}

export type AdaptiveStatus = 'insufficient_data' | 'manual' | 'not_eligible' | 'steady' | 'suggest';
export type Confidence = 'none' | 'low' | 'medium' | 'high';

export interface AdaptiveResult {
  status: AdaptiveStatus;
  confidence: Confidence;
  window: { from: string; to: string; days: number };
  trend: { weightKg: number | null; slopeKgPerWeek: number | null; slopeUncertaintyKgPerWeek: number | null; weighIns: number; spanDays: number; series: Array<{ date: string; weightKg: number; trendKg: number }> };
  logging: { loggedDays: number; windowDays: number; incompleteDays: number; avgKcal: number | null };
  estimate: { formulaTdee: number; observedTdee: number | null; blendedTdee: number; observedWeight: number };
  currentTarget: number;
  suggestion: { newTarget: number; change: number; proteinG: number; carbsG: number; fatG: number } | null;
  /** Plain-language reasons the person can read. */
  explanation: string[];
  /** What is missing before a suggestion is possible. */
  missing: string[];
  cautions: string[];
  nextChangeOn: string | null;
  disclaimer: string;
}

export const ADAPTIVE_DISCLAIMER =
  'This is an estimate based on a formula and your own logs, not medical advice. Weight and food logs are noisy, so treat every number as approximate. If you are under 18, pregnant, have a medical condition or an eating disorder history, or this tracking causes you stress, talk to a doctor or dietitian instead.';

const r1 = (n: number) => Math.round(n * 10) / 10;
const r10 = (n: number) => Math.round(n / 10) * 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Least-squares line through (day index, weight). Returns slope per day and its standard error. */
export function regress(points: Array<{ x: number; y: number }>): { slope: number; se: number } | null {
  const n = points.length;
  if (n < 3) return null;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  const sxx = points.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  if (sxx === 0) return null;
  const slope = points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  const b = my - slope * mx;
  const sse = points.reduce((a, p) => a + (p.y - (b + slope * p.x)) ** 2, 0);
  const se = Math.sqrt(sse / (n - 2) / sxx);
  return { slope, se };
}

/** Exponentially smoothed weight that accounts for gaps between weigh-ins (about a 10% daily pull). */
export function trendSeries(weighIns: WeighIn[]): Array<{ date: string; weightKg: number; trendKg: number }> {
  const sorted = [...weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const out: Array<{ date: string; weightKg: number; trendKg: number }> = [];
  let trend = 0;
  let prev: string | null = null;
  for (const w of sorted) {
    if (prev === null) trend = w.weightKg;
    else {
      const gap = Math.max(1, dayDiff(prev, w.date));
      const alpha = 1 - Math.pow(0.9, gap);
      trend = trend + alpha * (w.weightKg - trend);
    }
    prev = w.date;
    out.push({ date: w.date, weightKg: w.weightKg, trendKg: r1(trend) });
  }
  return out;
}

export function analyzeAdaptive(input: AdaptiveInput): AdaptiveResult {
  const from = addDays(input.today, -(WINDOW_DAYS - 1));
  const inWindow = (d: string) => d >= from && d <= input.today;
  // One weigh-in per day (the latest wins), inside the window, with plausible values only.
  const byDay = new Map<string, number>();
  for (const w of [...input.weighIns].sort((a, b) => a.date.localeCompare(b.date))) if (inWindow(w.date) && w.weightKg >= 25 && w.weightKg <= 350) byDay.set(w.date, w.weightKg);
  const weighIns = [...byDay].map(([date, weightKg]) => ({ date, weightKg }));
  const series = trendSeries(weighIns);
  const span = weighIns.length ? dayDiff(weighIns[0].date, weighIns[weighIns.length - 1].date) : 0;
  const trendWeight = series.length ? series[series.length - 1].trendKg : null;
  const weightForMath = trendWeight ?? input.baselineWeightKg;

  const reg = weighIns.length >= MIN_WEIGH_INS ? regress(weighIns.map((w) => ({ x: dayDiff(from, w.date), y: w.weightKg }))) : null;
  const slopePerWeek = reg ? r1(reg.slope * 7 * 100) / 100 : null;
  const uncertaintyPerWeek = reg ? r1(reg.se * 7 * 2 * 100) / 100 : null; // about a 95% band

  const intakeIn = input.intake.filter((d) => inWindow(d.date));
  const logged = intakeIn.filter((d) => d.kcal >= MIN_PLAUSIBLE_DAY_KCAL);
  const incomplete = intakeIn.filter((d) => d.entries > 0 && d.kcal < MIN_PLAUSIBLE_DAY_KCAL).length;
  const avgKcal = logged.length ? Math.round(logged.reduce((a, d) => a + d.kcal, 0) / logged.length) : null;

  const formulaTdee = Math.round(calculateTdee(calculateBmr(input.sex, input.age, input.heightCm, weightForMath), input.activity));
  const base: AdaptiveResult = {
    status: 'insufficient_data', confidence: 'none',
    window: { from, to: input.today, days: WINDOW_DAYS },
    trend: { weightKg: trendWeight, slopeKgPerWeek: slopePerWeek, slopeUncertaintyKgPerWeek: uncertaintyPerWeek, weighIns: weighIns.length, spanDays: span, series },
    logging: { loggedDays: logged.length, windowDays: WINDOW_DAYS, incompleteDays: incomplete, avgKcal },
    estimate: { formulaTdee, observedTdee: null, blendedTdee: formulaTdee, observedWeight: 0 },
    currentTarget: input.currentTarget, suggestion: null, explanation: [], missing: [], cautions: [], nextChangeOn: null, disclaimer: ADAPTIVE_DISCLAIMER,
  };

  if (input.age < MIN_ADAPT_AGE) {
    return { ...base, status: 'not_eligible', explanation: ['Automatic calorie adjustments are not offered under 18. Growing bodies need individual advice from a doctor or dietitian.'] };
  }
  if (input.manual) {
    return { ...base, status: 'manual', explanation: ['You set your own targets, so REPWISE will not suggest changes. Reset to the calculated targets in Goals if you want adaptive suggestions.'] };
  }

  const missing: string[] = [];
  if (weighIns.length < MIN_WEIGH_INS) missing.push(`Log your weight at least ${MIN_WEIGH_INS} times (you have ${weighIns.length} in the last ${WINDOW_DAYS} days).`);
  else if (span < MIN_SPAN_DAYS) missing.push(`Weigh-ins need to span at least ${MIN_SPAN_DAYS} days (yours span ${span}).`);
  if (logged.length < MIN_LOGGED_DAYS) {
    missing.push(`Log your food on at least ${MIN_LOGGED_DAYS} of the last ${WINDOW_DAYS} days (you have ${logged.length}).${incomplete ? ` ${incomplete} day${incomplete === 1 ? '' : 's'} had so little logged that ${incomplete === 1 ? 'it was' : 'they were'} treated as incomplete.` : ''}`);
  }
  if (missing.length) {
    return { ...base, missing, explanation: ['Not enough data yet to adjust your target. Your current target stays as it is.'] };
  }

  const cautions: string[] = [];
  const slope = reg!.slope; // kg/day
  const weeklyPct = (slope * 7) / weightForMath;
  if (Math.abs(weeklyPct) > 0.02) {
    return { ...base, status: 'steady', cautions: ['Your logged weight is changing unusually fast (over 2% of body weight per week). Check your weigh-ins for mistakes. No change is suggested from data that looks unreliable.'], explanation: ['Your current target stays as it is.'] };
  }
  const floor = floorKcal(input.sex);
  if (avgKcal! < floor) {
    cautions.push(`Your logged intake averages ${avgKcal} kcal, below the ${floor} kcal minimum used here. Either some food is not being logged or you are eating very little. If it is the second, please speak to a doctor or dietitian. REPWISE will not suggest going lower.`);
  }

  // How much to trust the observed numbers.
  const se = reg!.se * 7; // kg/week
  const score = Math.min(1, logged.length / WINDOW_DAYS) * 0.5 + Math.min(1, weighIns.length / 8) * 0.3 + Math.min(1, span / WINDOW_DAYS) * 0.2;
  const noisy = Math.abs(slope * 7) < 2 * se; // the weight change is inside the noise
  const confidence: Confidence = score >= 0.85 && !noisy ? 'high' : score >= 0.7 ? 'medium' : 'low';
  const observedTdeeRaw = avgKcal! - slope * KCAL_PER_KG;
  const lo = formulaTdee * (1 - MAX_TDEE_DRIFT);
  const hi = formulaTdee * (1 + MAX_TDEE_DRIFT);
  const observedTdee = Math.round(clamp(observedTdeeRaw, lo, hi));
  const observedWeight = confidence === 'low' ? 0.15 : clamp((score - 0.5) * 1.0, 0, MAX_OBSERVED_WEIGHT) * (noisy ? 0.6 : 1);
  const blendedTdee = Math.round((1 - observedWeight) * formulaTdee + observedWeight * observedTdee);

  const mult = input.objective === 'lose' ? 0.8 : input.objective === 'gain' ? 1.1 : 1;
  let proposed = r10(blendedTdee * mult);
  if (input.objective === 'lose') proposed = Math.max(floor, proposed);

  // Rate-of-change guards on what the scale is actually doing.
  const rate = weeklyPct;
  if (input.objective === 'lose' && rate < -0.01) { proposed = Math.max(proposed, input.currentTarget + MAX_STEP_KCAL); cautions.push('You are losing weight faster than about 1% of body weight per week, which is more than is usually recommended. The target is being eased up.'); }
  if (input.objective === 'gain' && rate > 0.005) { proposed = Math.min(proposed, input.currentTarget - MAX_STEP_KCAL); cautions.push('You are gaining faster than about 0.5% of body weight per week, which usually means extra fat gain. The target is being eased down.'); }
  if (input.objective === 'lose' && proposed > blendedTdee) proposed = r10(blendedTdee); // never above maintenance for a loss goal
  if (avgKcal! < floor && proposed < input.currentTarget) proposed = input.currentTarget; // never push a low eater lower

  const diff = proposed - input.currentTarget;
  const est = { formulaTdee, observedTdee, blendedTdee, observedWeight: Math.round(observedWeight * 100) / 100 };
  const common = { ...base, confidence, estimate: est, cautions };
  const explanation: string[] = [
    `Over the last ${WINDOW_DAYS} days you logged ${logged.length} days averaging ${avgKcal} kcal, and your weight trend is ${slopePerWeek! > 0 ? '+' : ''}${slopePerWeek} kg/week (±${uncertaintyPerWeek}).`,
    `That points to burning roughly ${observedTdee} kcal a day, against ${formulaTdee} from the formula. Because food and weight logs are noisy, only ${Math.round(observedWeight * 100)}% of the estimate comes from your logs, giving ${blendedTdee} kcal.`,
  ];

  const cooldownEnd = input.lastAdjustedDate ? addDays(input.lastAdjustedDate, COOLDOWN_DAYS) : null;
  if (cooldownEnd && cooldownEnd > input.today) {
    return { ...common, status: 'steady', nextChangeOn: cooldownEnd, explanation: [...explanation, `You changed your target recently. The next adjustment can be suggested from ${cooldownEnd}.`] };
  }
  if (input.snoozeUntil && input.snoozeUntil > input.today) {
    return { ...common, status: 'steady', nextChangeOn: input.snoozeUntil, explanation: [...explanation, `You chose to keep your current target for now. This will be reviewed again from ${input.snoozeUntil}.`] };
  }
  if (Math.abs(diff) < IGNORE_BELOW_KCAL) {
    return { ...common, status: 'steady', explanation: [...explanation, 'Your current target is already close to this estimate, so no change is suggested.'] };
  }
  let step = clamp(diff, -MAX_STEP_KCAL, MAX_STEP_KCAL);
  let newTarget = r10(input.currentTarget + step);
  if (newTarget < floor && input.objective === 'lose') newTarget = Math.max(floor, input.currentTarget);
  if (newTarget === input.currentTarget) return { ...common, status: 'steady', explanation: [...explanation, 'Your current target stays as it is.'] };
  step = newTarget - input.currentTarget;
  const macros = macrosForCalories(newTarget, weightForMath, input.objective);
  return {
    ...common, status: 'suggest', suggestion: { newTarget, change: step, ...macros },
    explanation: [...explanation, `Suggestion: ${step > 0 ? 'raise' : 'lower'} your daily target by ${Math.abs(step)} kcal to ${newTarget}. Changes are kept small and gradual. Nothing changes unless you accept.`],
  };
}
