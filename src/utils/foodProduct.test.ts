import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOffProduct } from './foodProduct.ts';
import { buildManualProduct, type ManualForm } from './productForm.ts';
import { defaultMealForHour } from './nutritionMath.ts';

const complete = {
  status: 1,
  product: {
    product_name: 'Hazelnut spread', brands: 'Acme, Other', serving_size: '15 g', serving_quantity: 15,
    nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, sugars_100g: 56.3, salt_100g: 0.107, sodium_100g: 0.0428, 'saturated-fat_100g': 10.6 },
  },
};

test('complete OFF record is normalised with extras and the real serving', () => {
  const p = normalizeOffProduct(complete, '3017620422003')!;
  assert.equal(p.quality, 'complete');
  assert.deepEqual(p.per100g, { kcal: 539, proteinG: 6.3, carbsG: 57.5, fatG: 30.9 });
  assert.equal(p.brand, 'Acme');
  assert.equal(p.servingGrams, 15);
  assert.equal(p.servingAssumed, false);
  assert.equal(p.extras.sodiumMg, 43);
  assert.deepEqual(p.missing, []);
});

test('kJ-only energy is converted; missing serving falls back to 100 g and says so', () => {
  const p = normalizeOffProduct({ status: 1, product: { product_name: 'Crackers', nutriments: { energy_100g: 1800, proteins_100g: 9, carbohydrates_100g: 70, fat_100g: 10 } } }, '5449000000996')!;
  assert.equal(p.per100g.kcal, 430.2);
  assert.equal(p.servingGrams, 100);
  assert.equal(p.servingAssumed, true);
  assert.ok(p.warnings.some((w) => /100 g/.test(w)));
});

test('missing macros are listed, not invented', () => {
  const p = normalizeOffProduct({ status: 1, product: { product_name: 'Mystery', nutriments: { 'energy-kcal_100g': 200 } } }, '96385074')!;
  assert.equal(p.quality, 'insufficient');
  assert.deepEqual(p.missing, ['proteinG', 'carbsG', 'fatG']);
  const partial = normalizeOffProduct({ status: 1, product: { product_name: 'Half', nutriments: { 'energy-kcal_100g': 200, proteins_100g: 10, carbohydrates_100g: 20 } } }, '96385074')!;
  assert.equal(partial.quality, 'partial');
  assert.deepEqual(partial.missing, ['fatG']);
});

test('inconsistent and impossible records are flagged', () => {
  const bad = normalizeOffProduct({ status: 1, product: { product_name: 'Odd', nutriments: { 'energy-kcal_100g': 100, proteins_100g: 40, carbohydrates_100g: 50, fat_100g: 30 } } }, '96385074')!;
  assert.equal(bad.quality, 'partial');
  assert.ok(bad.warnings.length > 0);
  const impossible = normalizeOffProduct({ status: 1, product: { product_name: 'X', nutriments: { 'energy-kcal_100g': 5000, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: 1 } } }, '96385074')!;
  assert.deepEqual(impossible.missing, ['kcal']);
});

test('unknown products return null', () => {
  assert.equal(normalizeOffProduct({ status: 0 }, '3017620422003'), null);
  assert.equal(normalizeOffProduct(null, '3017620422003'), null);
});

const form = (o: Partial<ManualForm> = {}): ManualForm => ({ name: 'Oat bar', brand: '', servingLabel: '1 bar (40 g)', servingGrams: '40', basis: 'perServing', kcal: '160', proteinG: '4', carbsG: '24', fatG: '5', ...o });

test('buildManualProduct converts per-serving to per-100 g and never defaults blanks', () => {
  const r = buildManualProduct(form());
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual([r.product.per100g, r.product.source], [{ kcal: 400, proteinG: 10, carbsG: 60, fatG: 12.5 }, 'manual']);
  const blank = buildManualProduct(form({ proteinG: '' }));
  assert.equal(blank.ok, false);
  if (!blank.ok) assert.match(blank.errors.proteinG!, /required/);
  assert.equal(buildManualProduct(form({ basis: 'per100g', kcal: '1000' })).ok, false);
  assert.equal(buildManualProduct(form({ basis: 'per100g', proteinG: '50', carbsG: '50', fatG: '20' })).ok, false);
});

test('defaultMealForHour', () => {
  assert.deepEqual([8, 13, 19, 2].map(defaultMealForHour), ['breakfast', 'lunch', 'dinner', 'snack']);
});
