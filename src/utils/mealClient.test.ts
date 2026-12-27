import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addTags, browsePath, recommendationPath, scaleMacros, slotFor, subtractLogged } from './mealClient.ts';
import { checkProductValues, extraRows, initialValues, parseLabelNumber, previewMacros, productEdited, productServings } from './productForm.ts';
import type { BarcodeProduct } from '../types/nutrition.ts';

const product = (over: Partial<BarcodeProduct> = {}): BarcodeProduct => ({
  barcode: '3017620422003', name: 'Spread', servingLabel: '15 g', servingGrams: 15, servingAssumed: false,
  per100g: { kcal: 539, proteinG: 6.3, carbsG: 57.5, fatG: 30.9 }, missing: [], extras: {}, quality: 'complete', warnings: [], source: 'openfoodfacts', ...over,
});

test('scaleMacros rounds like the server', () => {
  assert.deepEqual(scaleMacros({ kcal: 605, proteinG: 31.6, carbsG: 91.3, fatG: 11.9 }, 1.5), { kcal: 908, proteinG: 47.4, carbsG: 137, fatG: 17.9 });
});

test('recommendationPath keeps the last 60 excludes', () => {
  const ids = Array.from({ length: 70 }, (_, i) => `m${i}`);
  const p = recommendationPath({ mealType: 'lunch', date: '2026-12-27', limit: 3, exclude: ids });
  const ex = decodeURIComponent(p.split('exclude=')[1]).split(',');
  assert.equal(ex.length, 60);
  assert.equal(ex[0], 'm10');
  assert.equal(recommendationPath({ mealType: 'snack', date: '2026-12-27', limit: 1, exclude: [] }), '/api/meals/recommendations?mealType=snack&date=2026-12-27&limit=1');
});

test('browsePath only sends set filters', () => {
  assert.equal(browsePath({}), '/api/meals');
  assert.equal(browsePath({ mealType: 'dinner', q: ' egusi & rice ', diet: 'halal', maxCost: 2 }), '/api/meals?mealType=dinner&q=egusi%20%26%20rice&diet=halal&maxCost=2');
});

test('addTags splits, lowercases, dedupes and caps', () => {
  assert.deepEqual(addTags(['rice'], 'Eggs, RICE,\nbeans', 10), ['rice', 'eggs', 'beans']);
  assert.deepEqual(addTags([], ' , ,', 5), []);
  assert.deepEqual(addTags(['a'], 'b,c,d', 3), ['a', 'b', 'c']);
  assert.equal(addTags([], 'x'.repeat(60), 5)[0].length, 40);
});

test('slotFor prefers the requested slot when the meal suits it', () => {
  const m = { mealTypes: ['lunch', 'dinner'] as Array<'lunch' | 'dinner'> };
  assert.equal(slotFor(m, 'dinner', 8), 'dinner');
  assert.equal(slotFor(m, 'breakfast', 12), 'lunch');
  assert.equal(slotFor(m, '', 8), 'lunch');
});

test('subtractLogged floors at zero', () => {
  const r = subtractLogged({ kcal: 300, proteinG: 10, carbsG: 20, fatG: 5, hasGoals: true }, { kcal: 500, proteinG: 4.5, carbsG: 30, fatG: 1 });
  assert.deepEqual(r, { kcal: 0, proteinG: 5.5, carbsG: 0, fatG: 4, hasGoals: true });
});

test('parseLabelNumber never turns blanks into 0', () => {
  assert.ok(Number.isNaN(parseLabelNumber('')));
  assert.ok(Number.isNaN(parseLabelNumber('-1')));
  assert.ok(Number.isNaN(parseLabelNumber('abc')));
  assert.equal(parseLabelNumber('12,5'), 12.5);
  assert.equal(parseLabelNumber('0'), 0);
});

test('checkProductValues: missing macros are required inputs', () => {
  const p = product({ name: 'Fizzy', missing: ['proteinG', 'carbsG', 'fatG'], per100g: { kcal: 42, proteinG: 0, carbsG: 0, fatG: 0 } });
  const v = initialValues(p);
  assert.deepEqual(v, { kcal: '42', proteinG: '', carbsG: '', fatG: '' });
  const c = checkProductValues('Fizzy', v);
  assert.deepEqual(c.incomplete, ['proteinG', 'carbsG', 'fatG']);
  assert.match(c.problem, /protein, carbs, fat/);
  assert.equal(checkProductValues('Fizzy', { kcal: '42', proteinG: '0', carbsG: '10.6', fatG: '0' }).problem, '');
  assert.match(checkProductValues('F', { kcal: '42', proteinG: '0', carbsG: '10', fatG: '0' }).problem, /name/);
  assert.match(checkProductValues('Fizzy', { kcal: '950', proteinG: '0', carbsG: '10', fatG: '0' }).problem, /Calories per 100 g/);
  assert.match(checkProductValues('Fizzy', { kcal: '500', proteinG: '50', carbsG: '40', fatG: '30' }).problem, /add up/);
});

test('productEdited detects typed values', () => {
  const p = product();
  assert.equal(productEdited(p, 'Spread', initialValues(p)), false);
  assert.equal(productEdited(p, 'Spread', { ...initialValues(p), kcal: '500' }), true);
  assert.equal(productEdited(p, ' Spread ', initialValues(p)), false);
  assert.equal(productEdited(product({ missing: ['fatG'] }), 'Spread', initialValues(p)), true);
});

test('portion helpers', () => {
  assert.deepEqual(productServings(product()).map((s) => s.grams), [15, 100]);
  assert.equal(productServings(product({ servingLabel: '100 g', servingGrams: 100 })).length, 1);
  assert.deepEqual(previewMacros({ kcal: 539, proteinG: 6.3, carbsG: NaN, fatG: 30.9 }, 18.75), { kcal: 101, proteinG: 1.2, carbsG: 0, fatG: 5.8 });
  assert.deepEqual(extraRows({ sugarG: 56.3, sodiumMg: 400 }, 20), [['Sugar', '11.3 g'], ['Sodium', '80 mg']]);
  assert.deepEqual(extraRows({ saltG: 1, sodiumMg: 400 }, 100), [['Salt', '1 g']]);
});
