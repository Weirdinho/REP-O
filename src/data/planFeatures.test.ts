import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { SEED_EXERCISES } from './exercises.ts';
import { DEFAULT_PLAN_LIMITS, LOCKED_KEY_FEATURE, findPlanFeature, isDifferent, planCategories } from './planFeatures.ts';

const cats = planCategories(DEFAULT_PLAN_LIMITS);
const all = cats.flatMap((c) => c.features);
const serverFiles = (readdirSync('src/server', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.includes('.test.')).map((f) => readFileSync(`src/server/${f}`, 'utf8'));

test('every row says what each plan gets, and every difference says why it matters', () => {
  assert.equal(new Set(all.map((f) => f.id)).size, all.length, 'ids are unique');
  for (const f of all) {
    assert.ok(f.name && f.free.text && f.pro.text, f.id);
    assert.equal(f.pro.access, 'full', `${f.id}: Pro is never the smaller plan`);
    if (f.free.access !== 'full') assert.ok(isDifferent(f) && f.why && f.free.text !== f.pro.text, `${f.id} needs a reason and two different texts`);
    else assert.equal(f.free.text, f.pro.text, `${f.id}: the same access must read the same`);
    assert.doesNotMatch(`${f.free.text} ${f.pro.text} ${f.why ?? ''}`, /more features|enhanced|coming soon|and more\b|barcode/i, f.id);
  }
});

test('numbers in the comparison come from the limits', () => {
  const text = JSON.stringify(planCategories({ savedPlans: 91, strengthLifts: 92, mealIdeas: { free: 93, pro: 94 }, mealPlanDays: { free: 95, pro: 96 }, foodPhotosPerDay: { free: 97, pro: 98 }, recoveryDays: 99, aiRequestsPerHour: 191 }));
  for (const n of [91, 92, 93, 94, 95, 96, 97, 98, 99, 191]) assert.ok(text.includes(String(n)), `limit ${n} is shown`);
});

test('no exercise is locked: not in the data, and there is no rule left that could lock one', () => {
  assert.equal(SEED_EXERCISES.some((e) => 'isPro' in e), false);
  assert.doesNotMatch(serverFiles.join('\n'), /\be(?:x)?\.isPro\b|pro_exercises/);
  assert.equal(findPlanFeature('exercise_library')?.feature.free.access, 'full');
});

test('every gate on the server is a Pro row, and every Pro row is enforced on the server', () => {
  const src = serverFiles.join('\n');
  const gates = new Set([...src.matchAll(/(?:requirePro|proRequired)\('(\w+)'/g)].map((m) => m[1]));
  assert.ok(gates.size >= 10);
  for (const g of gates) assert.notEqual(findPlanFeature(g)?.feature.free.access ?? 'full', 'full', `${g} is gated but the comparison says Free has it`);
  const lockedKeys = new Set([...src.matchAll(/proLocked: isPro \? \[\] : \[([^\]]*)\]|PRO_(?:LOCKED_\w+|ONLY_FEATURES) = \[([^\]]*)\]/g)].flatMap((m) => [...(m[1] ?? m[2]).matchAll(/'(\w+)'/g)].map((x) => x[1])));
  assert.ok(lockedKeys.size > 15);
  for (const k of lockedKeys) assert.ok(findPlanFeature(LOCKED_KEY_FEATURE[k]), `${k} has no comparison row`);
  // Rows shaped inside a response rather than refused: each is checked against the running server in scripts/e2e-entitlements.mjs.
  const e2e = readFileSync('scripts/e2e-entitlements.mjs', 'utf8');
  for (const f of all.filter((x) => x.free.access !== 'full')) assert.ok(e2e.includes(`'${f.id}'`), `${f.id} is not verified against the server`);
});
