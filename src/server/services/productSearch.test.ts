import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { searchOffByName } from './productSearch.ts';

// A tiny stand-in for Open Food Facts, speaking its documented response shape.
const SPREAD = { code: '3017620422003', product_name: 'Hazelnut spread', brands: 'Acme, Other', categories: 'en:Spreads', serving_size: '15 g', serving_quantity: 15, nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9 } };
let server: http.Server; let down = false;
before(async () => {
  server = http.createServer((_req, res) => {
    if (down) { res.statusCode = 503; return res.end('{}'); }
    res.end(JSON.stringify({ products: [SPREAD, { code: '1', product_name: 'Almost nothing recorded' }] }));
  });
  await new Promise<void>((r) => server.listen(0, r));
  process.env.OPENFOODFACTS_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); delete process.env.OPENFOODFACTS_URL; });

test('name search returns only products with usable nutrition', async () => {
  const r = await searchOffByName('hazelnut spread');
  assert.deepEqual(r.map((p) => [p.id, p.name, p.brand, p.category, p.provenance, p.per100g.kcal]), [['3017620422003', 'Hazelnut spread', 'Acme', 'Spreads', 'database', 539]]);
  assert.deepEqual(await searchOffByName('a'), []);
});

test('an outage gives no candidates instead of an error', async () => {
  down = true;
  try { assert.deepEqual(await searchOffByName('hazelnut spread'), []); } finally { down = false; }
});
