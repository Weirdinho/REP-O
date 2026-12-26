import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_FOODS, searchFoods } from '../data/foods.ts';
import { calculateBmr, calculateTargets, macrosForPortion, shiftDate, sumMacros } from './nutritionMath.ts';

test('Mifflin–St Jeor BMR matches hand calculation', () => {
  // 10*80 + 6.25*178 - 5*27 + 5 = 1782.5
  assert.equal(Math.round(calculateBmr('male', 27, 178, 80)), 1783);
  assert.equal(Math.round(calculateBmr('female', 30, 165, 60)), 1320);
});

test('targets: deficit, maintenance and surplus', () => {
  const base = { sex: 'male', age: 27, heightCm: 178, weightKg: 80, activity: 'moderate' } as const;
  const lose = calculateTargets({ ...base, objective: 'lose' });
  const keep = calculateTargets({ ...base, objective: 'maintain' });
  const gain = calculateTargets({ ...base, objective: 'gain' });
  assert.ok(lose.calorieTarget < keep.calorieTarget && keep.calorieTarget < gain.calorieTarget);
  assert.equal(lose.proteinG, 160);
  // macro calories add back up to the target (within rounding)
  const total = gain.proteinG * 4 + gain.carbsG * 4 + gain.fatG * 9;
  assert.ok(Math.abs(total - gain.calorieTarget) < 40);
});

test('calorie floor protects against unsafe targets', () => {
  const t = calculateTargets({ sex: 'female', age: 40, heightCm: 150, weightKg: 45, activity: 'sedentary', objective: 'lose' });
  assert.ok(t.calorieTarget >= 1200);
});

test('portion maths scales per-100 g values', () => {
  const m = macrosForPortion({ per100g: { kcal: 160, proteinG: 3, carbsG: 28, fatG: 4 } }, 300, 1.5);
  assert.deepEqual(m, { kcal: 720, proteinG: 13.5, carbsG: 126, fatG: 18 });
  assert.deepEqual(sumMacros([m, m]), { kcal: 1440, proteinG: 27, carbsG: 252, fatG: 36 });
});

test('date shifting and food search', () => {
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.ok(searchFoods(SEED_FOODS, 'moin moin', 5).some((f) => /moi/i.test(f.name)));
  assert.ok(SEED_FOODS.some((f) => f.region === 'nigerian'));
});
