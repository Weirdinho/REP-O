import test from 'node:test';
import assert from 'node:assert/strict';
import { hasValidCheckDigit, normalizeBarcode, normalizeOffProduct, upcEToUpcA } from './barcode.ts';

test('check digits: valid EAN-13, EAN-8 and UPC-A are accepted, typos rejected', () => {
  assert.equal(normalizeBarcode('3017620422003')?.format, 'EAN-13'); // Nutella
  assert.equal(normalizeBarcode('5449000000996')?.format, 'EAN-13'); // Coca-Cola
  assert.equal(normalizeBarcode('96385074')?.format, 'EAN-8');
  assert.deepEqual(normalizeBarcode('036000291452'), { code: '0036000291452', format: 'UPC-A' });
  assert.equal(normalizeBarcode('3017620422004'), null);
  assert.equal(normalizeBarcode('12345'), null);
  assert.equal(normalizeBarcode('abc'), null);
  assert.equal(normalizeBarcode(' 3017 6204 22003 ')?.code, '3017620422003');
});

test('UPC-E expands to UPC-A and is canonicalised to 13 digits', () => {
  assert.equal(upcEToUpcA('01234565'), '012345000065');
  assert.equal(hasValidCheckDigit('012345000065'), true);
  // This code is valid both ways: the scanner's reported format decides.
  assert.equal(normalizeBarcode('01234565')?.format, 'EAN-8');
  assert.deepEqual(normalizeBarcode('01234565', 'upc_e'), { code: '0012345000065', format: 'UPC-E' });
});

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
