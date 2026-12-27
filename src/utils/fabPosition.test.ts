import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPoint, computeBounds, DEFAULT_FAB_RATIO, fromRatio, isDrag, parseStoredRatio, snapToSide, stepWithKey, toRatio } from './fabPosition.ts';

const b = computeBounds({ width: 400, height: 800 }, 56, 8, { top: 52, right: 0, bottom: 64, left: 0 });

test('bounds keep the whole button inside the usable area', () => {
  assert.deepEqual(b, { minX: 8, maxX: 336, minY: 60, maxY: 672 });
});
test('clamping can never push the button off-screen', () => {
  assert.deepEqual(clampPoint({ x: -500, y: 9999 }, b), { x: 8, y: 672 });
  assert.deepEqual(clampPoint({ x: 9999, y: -5 }, b), { x: 336, y: 60 });
});
test('ratio round-trips and survives a resize', () => {
  const r = toRatio({ x: 172, y: 366 }, b);
  assert.ok(Math.abs(r.fx - 0.5) < 1e-9 && Math.abs(r.fy - 0.5) < 1e-9);
  const rotated = computeBounds({ width: 800, height: 400 }, 56, 8, { top: 0, right: 0, bottom: 0, left: 220 });
  const p = fromRatio(r, rotated);
  assert.ok(p.x >= rotated.minX && p.x <= rotated.maxX && p.y >= rotated.minY && p.y <= rotated.maxY);
});
test('default is the bottom-right corner', () => {
  assert.deepEqual(fromRatio(DEFAULT_FAB_RATIO, b), { x: 336, y: 672 });
});
test('snap goes to the nearer side and keeps y', () => {
  assert.deepEqual(snapToSide({ x: 100, y: 300 }, b), { x: 8, y: 300 });
  assert.deepEqual(snapToSide({ x: 250, y: 300 }, b), { x: 336, y: 300 });
});
test('tiny viewports collapse to a valid single point', () => {
  const tiny = computeBounds({ width: 40, height: 40 }, 56, 8, { top: 0, right: 0, bottom: 0, left: 0 });
  assert.deepEqual(clampPoint({ x: 100, y: 100 }, tiny), { x: 8, y: 8 });
  assert.deepEqual(toRatio({ x: 8, y: 8 }, tiny), { fx: 1, fy: 1 });
});
test('drag threshold separates taps from drags', () => {
  assert.equal(isDrag(2, 3), false);
  assert.equal(isDrag(6, 6), true);
});
test('stored position is validated', () => {
  assert.deepEqual(parseStoredRatio('{"fx":0.2,"fy":0.9}'), { fx: 0.2, fy: 0.9 });
  assert.deepEqual(parseStoredRatio('{"fx":5,"fy":-2}'), { fx: 1, fy: 0 });
  assert.equal(parseStoredRatio('nope'), null);
  assert.equal(parseStoredRatio('{"fx":"a","fy":1}'), null);
  assert.equal(parseStoredRatio(null), null);
});
test('arrow keys move the button', () => {
  assert.deepEqual(stepWithKey({ x: 10, y: 10 }, 'ArrowRight', 16), { x: 26, y: 10 });
  assert.equal(stepWithKey({ x: 10, y: 10 }, 'a', 16), null);
});
