import test from 'node:test';
import assert from 'node:assert/strict';
import { exitMs, pullIntent, releaseVelocity, sheetOffset, shouldDismiss } from './sheetGesture.ts';

const body = { grip: false, atTop: true, sinceScroll: 9999, control: false }, grip = { ...body, grip: true, atTop: false };
test('the handle always drags, content drags only down and only from a resting top', () => {
  assert.equal(pullIntent(grip, 0, 3), 'wait'); assert.equal(pullIntent(grip, 1, 9), 'drag');
  assert.equal(pullIntent(body, 0, 9), 'drag'); assert.equal(pullIntent(body, 0, -9), 'leave'); assert.equal(pullIntent({ ...body, atTop: false }, 0, 40), 'leave'); assert.equal(pullIntent({ ...body, sinceScroll: 40 }, 0, 40), 'leave');
});
test('sideways movement, sliders and text fields keep the finger', () => {
  assert.equal(pullIntent(body, 12, 5), 'leave'); assert.equal(pullIntent(grip, 12, 5), 'leave'); assert.equal(pullIntent({ ...body, control: true }, 0, 40), 'leave');
});
test('closing needs distance or a flick, and pulling back cancels', () => {
  assert.equal(shouldDismiss(60, 600, 0), false); assert.equal(shouldDismiss(200, 600, 0), true); assert.equal(shouldDismiss(80, 200, 0), true); assert.equal(shouldDismiss(230, 2000, 0), true);
  assert.equal(shouldDismiss(40, 600, 0.8), true); assert.equal(shouldDismiss(10, 600, 2), false); assert.equal(shouldDismiss(400, 600, -0.3), false);
});
test('offset follows down one to one and resists up', () => { assert.equal(sheetOffset(120), 120); assert.ok(sheetOffset(-20) < 0 && sheetOffset(-500) > -19); });
test('a pause before release counts as standing still', () => {
  const moving = [0, 16, 32, 48].map((t) => ({ t, y: t })); assert.ok(Math.abs(releaseVelocity(moving, 48) - 1) < 0.01); assert.equal(releaseVelocity(moving, 400), 0); assert.equal(releaseVelocity([], 5), 0);
  // The same finger on a slow device (50 ms between movements) is as fast as on a quick one; holding still is not.
  const slow = [0, 50, 100].map((t) => ({ t, y: t / 2 })); assert.ok(Math.abs(releaseVelocity(slow, 135) - 0.5) < 0.01); assert.equal(releaseVelocity(slow, 260), 0); assert.ok(releaseVelocity(moving, 120) < 0.5);
  assert.ok(exitMs(300, 3) < exitMs(300, 0)); assert.ok(exitMs(5000, 0.3) <= 280);
});
