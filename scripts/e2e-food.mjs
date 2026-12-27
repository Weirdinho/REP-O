// End-to-end checks for barcode lookup, photo-recognition guards and batch food logging against a running server.
// Usage: BASE=http://127.0.0.1:3055 MOCK=http://127.0.0.1:3999 node scripts/e2e-food.mjs  (throwaway DB; mock Open Food Facts on MOCK)
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
const MOCK = process.env.MOCK;
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text };
  };
  return { call };
}
const sfx = Date.now().toString().slice(-7);
const a = client(), anon = client();
const pw = 'Passw0rd123';
let r = await a.call('POST', '/auth/signup', { name: 'Food Tester', email: `food${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup', r.j);
const today = new Date().toISOString().slice(0, 10);

// barcode lookup (free account)
r = await anon.call('GET', '/food/barcode/3017620422003'); ok(r.s === 401, 'lookup needs sign-in');
r = await a.call('GET', '/food/barcode/3017620422003');
ok(r.s === 200 && r.j.found && r.j.product.name === 'Hazelnut spread', 'found product, free account', r.j);
ok(['openfoodfacts', 'cache'].includes(r.j.product.source) && /Open Food Facts/.test(r.j.product.sourceName) && r.j.product.provenance === 'database' && r.j.product.category === 'Spreads' && r.j.product.extras.saturatedFatG === 10.6, 'source, provenance, category and extras present', r.j.product);
ok(r.j.product.quality === 'complete' && r.j.product.servingGrams === 15, 'quality and serving', r.j.product);
if (MOCK) {
  const h0 = Number(await (await fetch(MOCK + '/__hits')).text());
  r = await a.call('GET', '/food/barcode/3017620422003'); ok(r.s === 200 && r.j.found, 'second lookup ok');
  const h1 = Number(await (await fetch(MOCK + '/__hits')).text());
  ok(h1 === h0, 'second lookup served from our cache, no upstream call', { h0, h1 });
}
r = await a.call('GET', '/food/barcode/4006381333931'); ok(r.s === 200 && r.j.found === false, 'unknown barcode is a clean not-found, not an error', r.j);
r = await a.call('GET', '/food/barcode/5449000000996'); ok(r.s === 200 && r.j.found && r.j.product.quality === 'insufficient' && r.j.product.missing.join() === 'proteinG,carbsG,fatG', 'thin record is flagged with exactly the missing macros, none invented', r.j);
r = await a.call('GET', '/food/barcode/1234567890123'); ok(r.s === 400, 'bad check digit rejected', r.s);

// recognition guards (Gemini is not configured in the test server, validation runs before that)
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1)]).toString('base64');
r = await anon.call('POST', '/food/recognize', { mode: 'meal', image: jpeg }); ok(r.s === 401, 'recognize needs sign-in');
r = await a.call('POST', '/food/recognize', { mode: 'banana', image: jpeg }); ok(r.s === 400, 'bad mode');
r = await a.call('POST', '/food/recognize', { mode: 'meal' }); ok(r.s === 400, 'no image');
r = await a.call('POST', '/food/recognize', { mode: 'meal', image: 'data:image/jpeg;base64,' + jpeg }); ok(r.s === 400, 'data: prefix rejected');
r = await a.call('POST', '/food/recognize', { mode: 'meal', image: Buffer.from('<svg onload=alert(1)>'.padEnd(300, ' ')).toString('base64') }); ok(r.s === 415, 'non-image bytes rejected by magic number', r.s);
r = await a.call('POST', '/food/recognize', { mode: 'meal', image: 'A'.repeat(1_600_000) }); ok(r.s === 413, 'oversize photo rejected', r.s);
r = await a.call('POST', '/food/recognize', { mode: 'package', image: jpeg });
ok(r.s === 503 && r.j.code === 'RECOGNITION_UNAVAILABLE' && /search|by hand/i.test(r.j.error), 'unconfigured recognition gives a clear message with alternatives', r.j);

// batch logging
r = await a.call('GET', '/nutrition/foods?q=jollof&limit=3'); const jollof = r.j.foods[0]; ok(Boolean(jollof), 'jollof in the food table');
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [
  { foodId: jollof.id, grams: 250 },
  { name: 'Mystery stew', grams: 150, per100g: { kcal: 120, proteinG: 8, carbsG: 6, fatG: 7 } },
] });
ok(r.s === 201 && r.j.added.length === 2, 'batch logged two items on a free account', r.j);
ok(r.j.added[0].foodId === jollof.id && r.j.added[1].name === 'Mystery stew' && !r.j.added[1].foodId, 'database item keeps its food id, estimate has none');
ok(/photo estimate/.test(r.j.added[1].servingLabel), 'estimate is labelled', r.j.added[1]);
ok(r.j.added[1].kcal === 180 && r.j.added[1].proteinG === 12, 'estimate scaled by grams', r.j.added[1]);
ok(r.j.entries.length === 2, 'day log includes both');
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [{ name: 'x', grams: 100, per100g: { kcal: 100, proteinG: 80, carbsG: 80, fatG: 10 } }] }); ok(r.s === 400, 'impossible macros rejected', r.j);
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [] }); ok(r.s === 400, 'empty batch rejected');
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [{ name: 'a', grams: 0, per100g: { kcal: 1, proteinG: 0, carbsG: 0, fatG: 0 } }] }); ok(r.s === 400, 'zero grams rejected');
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [{ foodId: 'does-not-exist', grams: 50 }] }); ok(r.s === 404, 'unknown food id', r.s);
r = await anon.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [] }); ok(r.s === 401, 'batch needs sign-in');
r = await a.call('POST', '/nutrition/log/batch', { date: today, meal: 'lunch', items: [{ name: 'n', grams: 10, per100g: { kcal: 1, proteinG: 0, carbsG: 0, fatG: 0 } }] }); ok(r.s === 201, 'one-item batch ok');
// a photo-estimate entry can be edited and deleted like any other
r = await a.call('GET', `/nutrition/log?date=${today}`); const est = r.j.entries.find((e) => e.name === 'Mystery stew');
r = await a.call('PUT', `/nutrition/log/${est.id}`, { servingGrams: 300 }); ok(r.s === 200 && r.j.entry.kcal === 360, 'estimate entry can be rescaled', r.j);
r = await a.call('DELETE', `/nutrition/log/${est.id}`); ok(r.s === 200, 'estimate entry can be deleted');

// account export includes entries; recognition usage is user data too
r = await a.call('GET', '/account/export'); ok(r.s === 200 && r.text.includes('Mystery') === false, 'export ok and deleted entry gone', r.s);
console.log(`e2e-food: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
