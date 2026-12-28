import test from 'node:test';
import assert from 'node:assert/strict';
import { COOLDOWN_DAYS, MAX_STEP_KCAL, analyzeAdaptive, floorKcal, regress, trendSeries, type AdaptiveInput } from './adaptiveCalories.ts';
import { calculateBmr, calculateTdee, calculateTargets, macrosForCalories } from './nutritionMath.ts';
import { addDays } from './tz.ts';

const TODAY = '2026-12-28';
const body = { sex: 'male' as const, age: 30, heightCm: 180, activity: 'moderate' as const };
const formula = (w: number) => Math.round(calculateTdee(calculateBmr(body.sex, body.age, body.heightCm, w), body.activity));

/** n weigh-ins every `every` days ending today, linear slope kg/week plus tiny deterministic wobble. */
function weights(start: number, slopePerWeek: number, n = 8, every = 3, wobble = 0.1) {
  return Array.from({ length: n }, (_, i) => {
    const back = (n - 1 - i) * every;
    const t = -back; // days relative to today
    return { date: addDays(TODAY, t), weightKg: Math.round((start + (slopePerWeek / 7) * (t + (n - 1) * every) + Math.sin(i * 2.3) * wobble) * 100) / 100 };
  });
}
const intakeDays = (kcal: number, days = 21, skipEvery = 0) =>
  Array.from({ length: days }, (_, i) => ({ date: addDays(TODAY, -(days - 1 - i)), kcal: skipEvery && i % skipEvery === 0 ? 0 : kcal, entries: skipEvery && i % skipEvery === 0 ? 0 : 4 }));

const make = (o: Partial<AdaptiveInput> = {}): AdaptiveInput => ({
  today: TODAY, ...body, objective: 'lose', baselineWeightKg: 80, currentTarget: Math.round((formula(80) * 0.8) / 10) * 10, manual: false,
  weighIns: weights(80, -0.4), intake: intakeDays(2200), ...o,
});

test('regression and trend helpers behave', () => {
  const r = regress([0, 1, 2, 3, 4].map((x) => ({ x, y: 80 - 0.1 * x })))!;
  assert.ok(Math.abs(r.slope + 0.1) < 1e-9); assert.ok(r.se < 1e-9);
  assert.equal(regress([{ x: 0, y: 1 }, { x: 1, y: 2 }]), null);
  const t = trendSeries([{ date: '2026-12-01', weightKg: 80 }, { date: '2026-12-02', weightKg: 82 }, { date: '2026-12-10', weightKg: 80 }]);
  assert.equal(t[0].trendKg, 80);
  assert.ok(t[1].trendKg > 80 && t[1].trendKg < 80.5, 'a one-day spike barely moves the trend');
  assert.ok(t[2].trendKg < t[1].trendKg);
});

test('macrosForCalories is what calculateTargets uses', () => {
  const c = calculateTargets({ ...body, weightKg: 80, objective: 'lose' });
  assert.deepEqual({ proteinG: c.proteinG, carbsG: c.carbsG, fatG: c.fatG }, macrosForCalories(c.calorieTarget, 80, 'lose'));
});

test('under 18 and manual targets get no suggestions', () => {
  assert.equal(analyzeAdaptive(make({ age: 16 })).status, 'not_eligible');
  const m = analyzeAdaptive(make({ manual: true }));
  assert.equal(m.status, 'manual'); assert.equal(m.suggestion, null);
});

test('too few weigh-ins or too short a span: says exactly what is missing', () => {
  let r = analyzeAdaptive(make({ weighIns: weights(80, 0, 3, 5) }));
  assert.equal(r.status, 'insufficient_data'); assert.equal(r.suggestion, null);
  assert.match(r.missing.join(' '), /at least 4 times/);
  r = analyzeAdaptive(make({ weighIns: weights(80, 0, 5, 1) }));
  assert.match(r.missing.join(' '), /span at least 10 days/);
  assert.equal(r.confidence, 'none');
});

test('too few logged days, and near-empty days count as incomplete, not as intake', () => {
  let r = analyzeAdaptive(make({ intake: intakeDays(2200, 21, 2) }));
  assert.equal(r.status, 'insufficient_data');
  assert.match(r.missing.join(' '), /at least 14 of the last 21 days/);
  const sparse = Array.from({ length: 21 }, (_, i) => ({ date: addDays(TODAY, -i), kcal: 300, entries: 1 }));
  r = analyzeAdaptive(make({ intake: sparse }));
  assert.equal(r.status, 'insufficient_data');
  assert.equal(r.logging.loggedDays, 0); assert.equal(r.logging.incompleteDays, 21);
  assert.match(r.missing.join(' '), /treated as incomplete/);
});

test('data outside the window is ignored', () => {
  const old = Array.from({ length: 21 }, (_, i) => ({ date: addDays(TODAY, -40 - i), kcal: 2200, entries: 4 }));
  assert.equal(analyzeAdaptive(make({ intake: old })).status, 'insufficient_data');
});

test('on track: weight falling about as expected -> steady, nothing to accept', () => {
  const tdee = formula(80);
  const target = Math.round((tdee * 0.8) / 10) * 10;
  // eating the target for weeks while losing what the formula predicts
  const r = analyzeAdaptive(make({ currentTarget: target, intake: intakeDays(target), weighIns: weights(80, -((tdee - target) * 7) / 7700) }));
  assert.equal(r.status, 'steady');
  assert.equal(r.suggestion, null);
});

test('stalled weight on a deficit target -> a small step down, with the reasons and never more than 100 kcal', () => {
  const r = analyzeAdaptive(make({ weighIns: weights(80, 0, 8, 3, 0.05), intake: intakeDays(2200), currentTarget: 2200 }));
  assert.equal(r.status, 'suggest');
  assert.ok(r.suggestion!.change < 0 && r.suggestion!.change >= -MAX_STEP_KCAL, JSON.stringify(r.suggestion));
  assert.equal(r.suggestion!.newTarget % 10, 0);
  assert.equal(r.suggestion!.newTarget, 2200 + r.suggestion!.change);
  assert.ok(r.explanation.join(' ').includes('Nothing changes unless you accept'));
  assert.ok(r.estimate.observedWeight <= 0.5);
  assert.ok(Math.abs(r.estimate.blendedTdee - r.estimate.formulaTdee) <= r.estimate.formulaTdee * 0.2);
  assert.deepEqual({ p: r.suggestion!.proteinG, c: r.suggestion!.carbsG, f: r.suggestion!.fatG }, (({ proteinG, carbsG, fatG }) => ({ p: proteinG, c: carbsG, f: fatG }))(macrosForCalories(r.suggestion!.newTarget, r.trend.weightKg!, 'lose')));
});

test('losing faster than 1% of body weight a week -> eased up, with a caution', () => {
  const r = analyzeAdaptive(make({ weighIns: weights(80, -1.2, 8, 3, 0.05), intake: intakeDays(1900), currentTarget: 1900 }));
  assert.equal(r.status, 'suggest');
  assert.ok(r.suggestion!.change > 0 && r.suggestion!.change <= MAX_STEP_KCAL);
  assert.match(r.cautions.join(' '), /faster than about 1%/);
});

test('gaining too fast on a gain goal -> eased down', () => {
  const r = analyzeAdaptive(make({ objective: 'gain', currentTarget: 3200, weighIns: weights(80, 0.9, 8, 3, 0.05), intake: intakeDays(3200) }));
  assert.equal(r.status, 'suggest');
  assert.ok(r.suggestion!.change < 0);
  assert.match(r.cautions.join(' '), /faster than about 0.5%/);
});

test('implausible weight swings are not acted on', () => {
  const r = analyzeAdaptive(make({ weighIns: weights(80, -3.5, 8, 3, 0.05) }));
  assert.equal(r.status, 'steady'); assert.equal(r.suggestion, null);
  assert.match(r.cautions.join(' '), /unusually fast/);
});

test('never below the calorie floor, and a low eater is never pushed lower', () => {
  const f = floorKcal('female');
  const r = analyzeAdaptive(make({ sex: 'female', heightCm: 160, objective: 'lose', baselineWeightKg: 60, currentTarget: f, weighIns: weights(60, 0.1, 8, 3, 0.05), intake: intakeDays(f) }));
  assert.ok(r.suggestion === null || r.suggestion.newTarget >= f);
  const low = analyzeAdaptive(make({ currentTarget: 1500, weighIns: weights(80, 0, 8, 3, 0.05), intake: intakeDays(1000) }));
  assert.match(low.cautions.join(' '), /below the 1500 kcal minimum/);
  assert.ok(low.suggestion === null || low.suggestion.change >= 0);
});

test('a recent change or a "not now" pauses suggestions, and says when they resume', () => {
  const data = { weighIns: weights(80, 0, 8, 3, 0.05), intake: intakeDays(2200), currentTarget: 2200 };
  const recent = analyzeAdaptive(make({ ...data, lastAdjustedDate: addDays(TODAY, -2) }));
  assert.equal(recent.status, 'steady'); assert.equal(recent.nextChangeOn, addDays(TODAY, -2 + COOLDOWN_DAYS)); assert.equal(recent.suggestion, null);
  const old = analyzeAdaptive(make({ ...data, lastAdjustedDate: addDays(TODAY, -COOLDOWN_DAYS - 1) }));
  assert.equal(old.status, 'suggest');
  const snoozed = analyzeAdaptive(make({ ...data, snoozeUntil: addDays(TODAY, 5) }));
  assert.equal(snoozed.status, 'steady'); assert.equal(snoozed.nextChangeOn, addDays(TODAY, 5));
  assert.equal(analyzeAdaptive(make({ ...data, snoozeUntil: addDays(TODAY, -1) })).status, 'suggest');
});

test('noisy weight data lowers confidence and the weight given to the logs', () => {
  const clean = analyzeAdaptive(make({ weighIns: weights(80, -0.5, 10, 2, 0.05) }));
  const noisy = analyzeAdaptive(make({ weighIns: weights(80, -0.1, 10, 2, 1.5) }));
  assert.ok(noisy.estimate.observedWeight <= clean.estimate.observedWeight);
  assert.notEqual(noisy.confidence, 'high');
});

test('weigh-ins on the same day count once; absurd weights are ignored', () => {
  const w = [...weights(80, 0, 8, 3), { date: TODAY, weightKg: 80.2 }, { date: TODAY, weightKg: 10 }];
  const r = analyzeAdaptive(make({ weighIns: w }));
  assert.ok(r.trend.weighIns <= 8); assert.ok(r.trend.weightKg! > 70);
});

test('same inputs, same answer', () => {
  const i = make({ weighIns: weights(80, 0, 8, 3, 0.05), currentTarget: 2200 });
  assert.deepEqual(analyzeAdaptive(i), analyzeAdaptive(i));
});

test('always carries the not-medical-advice note', () => {
  assert.match(analyzeAdaptive(make()).disclaimer, /not medical advice/);
});
