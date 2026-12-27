import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { gtinKey, normalizeUsdaProduct, offV3ToV2, normalizeOffProduct } from '../../utils/barcode.ts';
import { lookupProduct, searchOffByName } from './productLookup.ts';

// A tiny stand-in for the two real services, speaking their documented response shapes.
const OFF_V3: Record<string, unknown> = {
  '3017620422003': { status: 'success', product: { product_name: 'Hazelnut spread', brands: 'Acme, Other', categories: 'en:Spreads', serving_size: '15 g', serving_quantity: 15, nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, 'saturated-fat_100g': 10.6, sugars_100g: 56.3, sodium_100g: 0.0428 } } },
  // present in Open Food Facts but with almost nothing recorded: USDA should be tried
  '0012345678905': { status: 'success', product: { product_name: 'Crackers', nutriments: { 'energy-kcal_100g': 430 } } },
};
const USDA_FOOD = { description: 'SALTED CRACKERS', brandOwner: 'Cracker Co', gtinUpc: '012345678905', servingSize: 30, servingSizeUnit: 'g', householdServingFullText: '6 crackers', foodCategory: 'Crackers', foodNutrients: [
  { nutrientNumber: '208', value: 430 }, { nutrientNumber: '203', value: 9 }, { nutrientNumber: '205', value: 71 }, { nutrientNumber: '204', value: 11.5 }, { nutrientNumber: '291', value: 2.9 }, { nutrientNumber: '307', value: 800 },
] };
let server: http.Server; let offDown = false; const hits: string[] = [];
before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x'); hits.push(url.pathname);
    res.setHeader('content-type', 'application/json');
    if (url.pathname.startsWith('/off/api/v3/product/')) {
      if (offDown) { res.statusCode = 503; return res.end('{}'); }
      const hit = OFF_V3[url.pathname.split('/').pop()!];
      if (!hit) { res.statusCode = 404; return res.end(JSON.stringify({ status: 'failure', result: { id: 'product_not_found' } })); }
      return res.end(JSON.stringify(hit));
    }
    if (url.pathname.startsWith('/off/api/v2/product/')) { // v2 fallback
      const code = url.pathname.split('/').pop()!.replace('.json', ''); const hit = OFF_V3[code] as { product?: unknown } | undefined;
      if (!hit) { res.statusCode = 404; return res.end('{"status":0}'); }
      return res.end(JSON.stringify({ status: 1, product: hit.product }));
    }
    if (url.pathname === '/off/cgi/search.pl') return res.end(JSON.stringify({ products: [{ code: '3017620422003', ...(OFF_V3['3017620422003'] as { product: object }).product }, { code: 'bad', product_name: 'x' }] }));
    if (url.pathname === '/usda/foods/search') {
      assert.equal(url.searchParams.get('api_key'), 'k');
      const q = url.searchParams.get('query');
      return res.end(JSON.stringify({ foods: q === '12345678905' ? [{ ...USDA_FOOD, gtinUpc: '999999999999' }, USDA_FOOD] : [] }));
    }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as AddressInfo).port;
  process.env.OPENFOODFACTS_URL = `http://127.0.0.1:${port}/off`;
  process.env.USDA_URL = `http://127.0.0.1:${port}/usda`;
  process.env.USDA_API_KEY = 'k';
});
after(() => { server.close(); delete process.env.USDA_API_KEY; });

test('Open Food Facts v3: a complete record is returned with source, category and extras', async () => {
  const o = await lookupProduct('3017620422003');
  assert.equal(o.product?.name, 'Hazelnut spread');
  assert.equal(o.product?.brand, 'Acme');
  assert.equal(o.product?.category, 'Spreads');
  assert.equal(o.product?.quality, 'complete');
  assert.equal(o.product?.source, 'openfoodfacts');
  assert.equal(o.product?.provenance, 'database');
  assert.equal(o.product?.extras.sodiumMg, 43);
  assert.equal(o.product?.servingGrams, 15);
  assert.deepEqual(o.sourcesTried, ['Open Food Facts'], 'a complete record does not need a second source');
});

test('an incomplete Open Food Facts record is completed by USDA, matched on the exact GTIN', async () => {
  const o = await lookupProduct('0012345678905');
  assert.equal(o.product?.source, 'usda');
  assert.equal(o.product?.quality, 'complete');
  assert.equal(o.product?.name, 'Salted Crackers');
  assert.equal(o.product?.servingLabel, '6 crackers (30 g)');
  assert.equal(o.product?.extras.sodiumMg, 800);
  assert.deepEqual(o.sourcesTried, ['Open Food Facts', 'USDA FoodData Central']);
});

test('unknown barcode: both sources answer not found, which is a definite miss', async () => {
  const o = await lookupProduct('4006381333931');
  assert.equal(o.product, undefined);
  assert.equal(o.definitiveMiss, true);
  assert.equal(o.unavailable, false);
});

test('v3 outage falls back to v2; total outage is "unavailable", never a cached miss', async () => {
  offDown = true;
  try {
    const viaV2 = await lookupProduct('3017620422003');
    assert.equal(viaV2.product?.name, 'Hazelnut spread');
    assert.ok(hits.some((h) => h.includes('/api/v2/product/3017620422003')));
  } finally { offDown = false; }
  const saved = process.env.OPENFOODFACTS_URL; const savedUsda = process.env.USDA_API_KEY;
  process.env.OPENFOODFACTS_URL = 'http://127.0.0.1:1'; delete process.env.USDA_API_KEY;
  try {
    const o = await lookupProduct('3017620422003');
    assert.equal(o.unavailable, true);
    assert.equal(o.definitiveMiss, false);
  } finally { process.env.OPENFOODFACTS_URL = saved; process.env.USDA_API_KEY = savedUsda; }
});

test('without a USDA key only Open Food Facts is asked', async () => {
  const k = process.env.USDA_API_KEY; delete process.env.USDA_API_KEY;
  try {
    const o = await lookupProduct('0012345678905');
    assert.equal(o.product?.source, 'openfoodfacts');
    assert.equal(o.product?.quality, 'insufficient');
    assert.deepEqual(o.sourcesTried, ['Open Food Facts']);
  } finally { process.env.USDA_API_KEY = k; }
});

test('name search returns only usable candidates with valid barcodes', async () => {
  const r = await searchOffByName('hazelnut spread');
  assert.equal(r.length, 1);
  assert.equal(r[0].barcode, '3017620422003');
  assert.deepEqual(await searchOffByName('a'), []);
});

test('pure mappers: v3 failure, USDA near-miss GTIN, impossible values', () => {
  assert.equal(normalizeOffProduct(offV3ToV2({ status: 'failure' }), '3017620422003'), null);
  assert.equal(normalizeUsdaProduct({ foods: [{ ...USDA_FOOD, gtinUpc: '012345678906' }] }, '0012345678905'), null, 'a near match is a different product');
  assert.equal(gtinKey('0012345678905'), gtinKey('12345678905'));
  const bad = normalizeUsdaProduct({ foods: [{ ...USDA_FOOD, foodNutrients: [{ nutrientNumber: '208', value: 5000 }, { nutrientNumber: '203', value: 9 }, { nutrientNumber: '205', value: 71 }, { nutrientNumber: '204', value: 11.5 }] }] }, '0012345678905');
  assert.deepEqual(bad?.missing, ['kcal']);
  assert.equal(bad?.quality, 'partial');
});
