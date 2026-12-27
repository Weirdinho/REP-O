import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePlates, describePerSide } from './plateCalc.ts';

test('exact loads on a 20 kg bar', () => {
  const r = calculatePlates(100, 20);
  assert.equal(r.exact, true);
  assert.equal(r.achievedKg, 100);
  assert.deepEqual(r.perSide, [{ plateKg: 25, count: 1 }, { plateKg: 15, count: 1 }]);
  assert.equal(describePerSide(r.perSide), '25 + 15');
});

test('fractional plates and repeated plates', () => {
  const r = calculatePlates(62.5, 20);
  assert.equal(r.exact, true);
  assert.deepEqual(r.perSide, [{ plateKg: 20, count: 1 }, { plateKg: 1.25, count: 1 }]);
  const heavy = calculatePlates(140, 20);
  assert.deepEqual(heavy.perSide, [{ plateKg: 25, count: 2 }, { plateKg: 10, count: 1 }]);
  assert.equal(describePerSide(heavy.perSide), '25 ×2 + 10');
});

test('different bar weights', () => {
  assert.deepEqual(calculatePlates(35, 15).perSide, [{ plateKg: 10, count: 1 }]);
  assert.deepEqual(calculatePlates(20, 10).perSide, [{ plateKg: 5, count: 1 }]);
});

test('target equal to the bar and below the bar', () => {
  const bar = calculatePlates(20, 20);
  assert.equal(bar.exact, true);
  assert.deepEqual(bar.perSide, []);
  const below = calculatePlates(12, 20);
  assert.equal(below.belowBar, true);
  assert.equal(below.exact, false);
  assert.equal(below.achievedKg, 20);
  assert.equal(calculatePlates(0, 20).belowBar, true);
  assert.equal(calculatePlates(NaN, 20).achievedKg, 20);
});

test('non-achievable weight shows the nearest loadable weight', () => {
  const r = calculatePlates(61, 20); // 20.5 per side; loadable: 60 or 62.5
  assert.equal(r.exact, false);
  assert.equal(r.achievedKg, 60);
  assert.equal(r.lowerKg, 60);
  assert.equal(r.upperKg, 62.5);
  assert.equal(r.diffKg, -1);
  const up = calculatePlates(62, 20); // 62 is nearer 62.5
  assert.equal(up.achievedKg, 62.5);
  assert.equal(up.diffKg, 0.5);
  const tie = calculatePlates(61.25, 20); // exactly between 60 and 62.5 -> lighter
  assert.equal(tie.achievedKg, 60);
});

test('achieved weight always equals bar + 2 x plates', () => {
  for (const target of [21, 33.3, 47.7, 87.5, 101.1, 222]) {
    const r = calculatePlates(target, 20);
    const sum = r.perSide.reduce((a, p) => a + p.plateKg * p.count, 0);
    assert.ok(Math.abs(20 + 2 * sum - r.achievedKg) < 1e-9);
    assert.ok(Math.abs(r.diffKg) <= 1.25 + 1e-9);
  }
});

test('custom plate set without small plates', () => {
  const r = calculatePlates(52.5, 20, [20, 10]);
  assert.equal(r.exact, false);
  assert.equal(r.achievedKg, 60);
  assert.equal(r.lowerKg, 40);
  assert.equal(r.upperKg, 60);
});
