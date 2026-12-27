import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEED_FOODS, searchFoods } from '../data/foods.ts';
import { parseLabelRead, parseMealRead } from './recognition.ts';

const match = (n: string) => searchFoods(SEED_FOODS, n, 1)[0];

test('label: per-100 g values pass through, nothing is invented for missing fields', () => {
  const r = parseLabelRead({ legible: true, name: 'Oat Biscuit', basis: 'per100g', kcal: 480, proteinG: 7, carbsG: 65, fatG: 20, sugarG: null });
  assert.equal(r.per100g.kcal, 480);
  assert.equal(r.extras.sugarG, undefined);
  assert.equal(r.extras.fiberG, undefined);
  assert.equal(r.needsCheck, false);
});

test('label: per-serving values are converted only when the serving weight was read', () => {
  const ok = parseLabelRead({ legible: true, basis: 'perServing', servingGrams: 25, kcal: 100, proteinG: 2, carbsG: 15, fatG: 4 });
  assert.equal(ok.per100g.kcal, 400);
  assert.equal(ok.per100g.fatG, 16);
  const noServing = parseLabelRead({ legible: true, basis: 'perServing', kcal: 100, proteinG: 2, carbsG: 15, fatG: 4 });
  assert.deepEqual(noServing.per100g, {});
  assert.equal(noServing.needsCheck, true);
  assert.ok(noServing.warnings.length > 0);
  assert.equal(parseLabelRead({ legible: true, basis: 'unknown', kcal: 100 }).needsCheck, true);
});

test('label: impossible numbers and bad barcodes are dropped, text is sanitised', () => {
  const r = parseLabelRead({ legible: true, basis: 'per100g', kcal: 99999, proteinG: -3, carbsG: 'abc', fatG: 5, name: '<b>Bad</b>\nname', barcodeDigits: '1234567890123' });
  assert.equal(r.per100g.kcal, undefined);
  assert.equal(r.per100g.proteinG, undefined);
  assert.equal(r.per100g.carbsG, undefined);
  assert.equal(r.name, 'b Bad /b name');
  assert.equal(r.barcode, undefined);
  assert.ok(r.warnings.some((w) => /check digit/.test(w)));
  assert.equal(parseLabelRead({ barcodeDigits: '3017620422003', basis: 'unknown' }).barcode, '3017620422003');
});

test('label: an unreadable photo says so', () => {
  const r = parseLabelRead({ legible: false, basis: 'unknown' });
  assert.equal(r.legible, false);
  assert.ok(r.warnings[0].includes('hard to read'));
  assert.equal(parseLabelRead(null).legible, true);
});

test('meal: items matching a REPWISE food use its published values, others are flagged as estimates', () => {
  const r = parseMealRead({ isFood: true, items: [
    { name: 'jollof rice', estimatedGrams: 250, confidence: 'high', per100g: { kcal: 1, proteinG: 1, carbsG: 1, fatG: 1 } },
    { name: 'zzzunknownthing', estimatedGrams: 100, confidence: 'medium', per100g: { kcal: 200, proteinG: 10, carbsG: 20, fatG: 8 } },
    { name: 'mystery', estimatedGrams: 100, confidence: 'low' },
    { name: 'impossible', estimatedGrams: 100, confidence: 'low', per100g: { kcal: 50, proteinG: 90, carbsG: 90, fatG: 90 } },
    { name: 'toosmall', estimatedGrams: 1, confidence: 'high' },
  ] }, (n) => (n === 'jollof rice' ? match('jollof') : undefined));
  const [a, b, c, d] = r.items;
  assert.equal(r.items.length, 4, 'the 1 g item is rejected');
  assert.equal(a.basis, 'database');
  assert.ok(a.matchedFoodId);
  assert.notEqual(a.per100g?.kcal, 1, 'the model numbers are ignored when a database food matches');
  assert.equal(b.basis, 'estimated');
  assert.equal(b.totals?.kcal, 200);
  assert.equal(c.basis, 'unknown');
  assert.equal(c.totals, null);
  assert.equal(d.basis, 'unknown', 'values that do not add up are not trusted');
  assert.ok(r.warnings.length > 0);
});

test('meal: not food, malformed output and item cap', () => {
  assert.equal(parseMealRead({ isFood: false }, () => undefined).isFood, false);
  assert.equal(parseMealRead('nonsense', () => undefined).items.length, 0);
  const many = { isFood: true, items: Array.from({ length: 12 }, (_, i) => ({ name: `f${i}`, estimatedGrams: 50, confidence: 'low' })) };
  assert.equal(parseMealRead(many, () => undefined).items.length, 8);
});

test('Nigerian dishes resolve from the local table', () => {
  for (const dish of ['jollof rice', 'moi moi', 'egusi soup', 'pounded yam']) assert.ok(match(dish), dish);
});
