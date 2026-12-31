import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLD_MS, beginGesture, holdGesture, isTap, moveGesture, ownsTouch } from './fabGesture.ts';
import { anchorToEdge, computeBounds, lastStretch } from './fabPosition.ts';

const touch = () => beginGesture(1, true, 100, 100), mouse = () => beginGesture(1, false, 100, 100);
test('a wobbling thumb is still a tap, however long it rests', () => {
  assert.equal(isTap(moveGesture(touch(), 106, 107)), true); assert.equal(isTap(moveGesture(holdGesture(touch()), 106, 107)), true); assert.ok(HOLD_MS < 250);
});
test('a quick swipe up or down belongs to the page and stays with it', () => {
  const g = moveGesture(touch(), 103, 80); assert.equal(g.phase, 'scrolling'); assert.equal(isTap(g), false); assert.equal(ownsTouch(g), false);
  assert.equal(moveGesture(g, 300, 80).phase, 'scrolling'); assert.equal(holdGesture(g).phase, 'scrolling', 'a late hold cannot turn a scroll into a drag');
});
test('resting first, or pulling sideways, picks the button up', () => {
  assert.equal(moveGesture(holdGesture(touch()), 100, 80).phase, 'dragging'); assert.equal(moveGesture(touch(), 80, 104).phase, 'dragging'); assert.equal(ownsTouch(holdGesture(touch())), true);
});
test('a drag is measured from where it began, so nothing jumps', () => {
  const g = moveGesture(holdGesture(touch()), 100, 88); assert.deepEqual([g.fromX, g.fromY], [100, 88]); assert.deepEqual(moveGesture(g, 40, 20), g);
});
test('a mouse drags after a few pixels in any direction', () => {
  assert.equal(isTap(moveGesture(mouse(), 102, 102)), true); assert.equal(moveGesture(mouse(), 100, 94).phase, 'dragging');
});
test('when a toolbar changes the height, the button keeps its distance to the nearer edge', () => {
  const inset = { top: 60, right: 0, bottom: 70, left: 0 }, tall = computeBounds({ width: 390, height: 800 }, 52, 10, inset), short = computeBounds({ width: 390, height: 716 }, 52, 10, inset);
  assert.deepEqual(anchorToEdge({ x: 328, y: tall.maxY - 30 }, tall, short), { x: 328, y: short.maxY - 30 });
  assert.deepEqual(anchorToEdge({ x: 328, y: tall.minY + 30 }, tall, short), { x: 328, y: tall.minY + 30 });
});
test('the end of a drag decides its direction, not the way it started', () => {
  const up = Array.from({ length: 20 }, (_, i) => ({ x: 100, y: 400 - i * 10 })), right = Array.from({ length: 10 }, (_, i) => ({ x: 100 + i * 10, y: 210 }));
  const end = lastStretch([...up, ...right]); assert.equal(end[0].y, 210); assert.ok(end.at(-1)!.x - end[0].x >= 40);
  assert.deepEqual(lastStretch([{ x: 1, y: 1 }]), [{ x: 1, y: 1 }]);
});
