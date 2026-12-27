import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DuplicateGuard,
  buildManualProduct,
  classifyCameraError,
  defaultMealForHour,
  describeLookupError,
  scanSaveBody,
  validateBarcodeInput,
  type ManualForm,
} from './barcodeClient.ts';

test('validateBarcodeInput: states', () => {
  assert.equal(validateBarcodeInput('').status, 'empty');
  assert.equal(validateBarcodeInput('3017a').status, 'invalid');
  assert.equal(validateBarcodeInput('301762').status, 'typing');
  assert.equal(validateBarcodeInput('301762', true).status, 'invalid');
  assert.equal(validateBarcodeInput('30176204220031').status, 'invalid');
  const bad = validateBarcodeInput('3017620422004');
  assert.equal(bad.status, 'invalid');
  assert.match(bad.message!, /check digit/i);
  const ok = validateBarcodeInput('3017 6204 22003');
  assert.equal(ok.status, 'valid');
  assert.equal(ok.barcode?.code, '3017620422003');
  assert.equal(validateBarcodeInput('036000291452').barcode?.code, '0036000291452');
});

test('DuplicateGuard ignores repeats within 1.5 s only', () => {
  const g = new DuplicateGuard(1500);
  assert.equal(g.accept('a', 0), true);
  assert.equal(g.accept('a', 1000), false);
  assert.equal(g.accept('b', 1100), true);
  assert.equal(g.accept('b', 2700), true);
  assert.equal(g.accept('b', 2800), false);
});

test('classifyCameraError', () => {
  assert.equal(classifyCameraError({ name: 'NotAllowedError' }), 'denied');
  assert.equal(classifyCameraError({ name: 'NotFoundError' }), 'no-camera');
  assert.equal(classifyCameraError({ name: 'NotReadableError' }), 'in-use');
  assert.equal(classifyCameraError(new Error('x')), 'other');
});

test('describeLookupError', () => {
  assert.equal(describeLookupError({ status: 400 }).kind, 'invalid');
  assert.equal(describeLookupError({ status: 503 }).offerManual, true);
  assert.equal(describeLookupError({ status: 429 }).kind, 'rate-limit');
  assert.equal(describeLookupError(new TypeError('Failed to fetch'), false).kind, 'offline');
});

const form = (o: Partial<ManualForm> = {}): ManualForm => ({
  barcode: '4006381333931',
  name: 'Oat bar',
  brand: '',
  servingLabel: '1 bar (40 g)',
  servingGrams: '40',
  basis: 'perServing',
  kcal: '160',
  proteinG: '4',
  carbsG: '24',
  fatG: '5',
  ...o,
});

test('buildManualProduct converts per-serving to per-100 g and never defaults blanks', () => {
  const r = buildManualProduct(form());
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.product.per100g, { kcal: 400, proteinG: 10, carbsG: 60, fatG: 12.5 });
    assert.equal(r.product.source, 'manual');
  }
  const blank = buildManualProduct(form({ proteinG: '' }));
  assert.equal(blank.ok, false);
  if (!blank.ok) assert.match(blank.errors.proteinG!, /required/);
  const tooMuch = buildManualProduct(form({ basis: 'per100g', kcal: '1000' }));
  assert.equal(tooMuch.ok, false);
  const sum = buildManualProduct(form({ basis: 'per100g', proteinG: '50', carbsG: '50', fatG: '20' }));
  assert.equal(sum.ok, false);
});

test('scanSaveBody marks edited values as manual', () => {
  const r = buildManualProduct(form());
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(scanSaveBody({ ...r.product, source: 'cache', quality: 'partial' }, false).source, 'openfoodfacts');
  const e = scanSaveBody({ ...r.product, source: 'openfoodfacts', quality: 'partial' }, true);
  assert.equal(e.source, 'manual');
  assert.equal(e.quality, 'complete');
});

test('defaultMealForHour', () => {
  assert.equal(defaultMealForHour(8), 'breakfast');
  assert.equal(defaultMealForHour(13), 'lunch');
  assert.equal(defaultMealForHour(19), 'dinner');
  assert.equal(defaultMealForHour(2), 'snack');
});
