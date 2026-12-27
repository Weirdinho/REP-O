import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREFERENCES, isEligible, pantryMatches, recommendMeals, slotTarget } from './mealRecommender.ts';
import type { Meal } from '../types/meals.ts';

const meal = (id: string, o: Partial<Meal> & { kcal?: number; p?: number } = {}): Meal => ({
  id, name: id, summary: '', mealTypes: ['lunch'], region: 'nigerian', diets: ['halal'], allergens: [], costTier: 1, prepMinutes: 30,
  ingredients: [{ foodId: 'food-x', name: 'Rice', grams: 150, amount: '1 cup', keywords: ['rice'] }], steps: [], servingLabel: '1 plate', isEstimate: true,
  perServing: { kcal: o.kcal ?? 600, proteinG: o.p ?? 30, carbsG: 70, fatG: 15 }, ...o,
});
const base = (meals: Meal[], extra: Partial<Parameters<typeof recommendMeals>[0]> = {}) => ({
  meals, mealType: 'lunch' as const, date: '2026-12-27', goal: 'maintain' as const,
  remaining: { kcal: 1800, proteinG: 120, carbsG: 200, fatG: 60 }, loggedTypes: ['breakfast' as const], prefs: DEFAULT_PREFERENCES,
  favorites: new Set<string>(), lastShownDaysAgo: new Map(), shownCount: new Map(), exclude: new Set<string>(), personalised: true, limit: 3, ...extra,
});

test('slot target splits the remaining allowance across meals still to come', () => {
  const t = slotTarget('lunch', { kcal: 1800, proteinG: 120, carbsG: 200, fatG: 60 }, ['breakfast'], 'maintain');
  // lunch .35 of (.35+.30+.10)=.4667 => 840 kcal
  assert.equal(t.kcal, 840);
  assert.equal(slotTarget('snack', null, [], 'lose').kcal, 170);
});

test('allergens, diets, dislikes and budget are hard filters', () => {
  const m = meal('a', { allergens: ['peanut'], diets: ['vegetarian'] });
  assert.equal(isEligible(m, { ...DEFAULT_PREFERENCES, allergens: ['peanut'] }), false);
  assert.equal(isEligible(m, { ...DEFAULT_PREFERENCES, diets: ['vegan'] }), false);
  assert.equal(isEligible(m, { ...DEFAULT_PREFERENCES, diets: ['vegetarian'] }), true);
  assert.equal(isEligible(m, { ...DEFAULT_PREFERENCES, dislikes: ['rice'] }), false);
  assert.equal(isEligible(meal('b', { costTier: 3 }), { ...DEFAULT_PREFERENCES, maxCostTier: 2 }), false);
  assert.equal(isEligible(meal('c', { mealTypes: ['dinner'] }), DEFAULT_PREFERENCES, 'lunch'), false);
});

test('never recommends an excluded meal or one containing a chosen allergen', () => {
  const meals = [meal('safe', { kcal: 800 }), meal('nutty', { allergens: ['peanut'], kcal: 840 }), meal('skip', { kcal: 840 })];
  const r = recommendMeals(base(meals, { prefs: { ...DEFAULT_PREFERENCES, allergens: ['peanut'] }, exclude: new Set(['skip']) }));
  assert.deepEqual(r.recommendations.map((x) => x.meal.id), ['safe']);
});

test('servings are scaled toward the slot target and recently shown meals drop', () => {
  const a = meal('a', { kcal: 420 });
  const b = meal('b', { kcal: 420 });
  const r = recommendMeals(base([a, b], { lastShownDaysAgo: new Map([['a', 1]]), limit: 2 }));
  assert.equal(r.recommendations[0].meal.id, 'b');
  assert.equal(r.recommendations[0].servings, 2); // 840 target / 420
  assert.equal(r.recommendations[0].scaled.kcal, 840);
});

test('pantry matches boost meals only for personalised requests', () => {
  const rice = meal('rice', { kcal: 840 });
  const beans = meal('beans', { kcal: 840, ingredients: [{ foodId: 'f', name: 'Beans', grams: 100, amount: '', keywords: ['beans'] }] });
  const prefs = { ...DEFAULT_PREFERENCES, pantry: ['beans'] };
  assert.equal(recommendMeals(base([rice, beans], { prefs })).recommendations[0].meal.id, 'beans');
  assert.deepEqual(pantryMatches(beans, ['bean', 'yam']), ['bean']);
  const free = recommendMeals(base([rice, beans], { prefs, personalised: false }));
  assert.ok(free.recommendations.every((r) => r.pantryMatches.length === 0));
});

test('fat loss favours protein density', () => {
  const lean = meal('lean', { kcal: 840, p: 80 });
  const heavy = meal('heavy', { kcal: 840, p: 15 });
  const r = recommendMeals(base([heavy, lean], { goal: 'lose' }));
  assert.equal(r.recommendations[0].meal.id, 'lean');
});
