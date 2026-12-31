import test from 'node:test';
import assert from 'node:assert/strict';
import { isLaunchDestination } from '../../mobile/src/lib/launch.ts';

test('the native splash only hands over on a screen the person belongs on', () => {
  for (const p of ['/login', '/signup', '/forgot', '/legal/terms']) assert.equal(isLaunchDestination(p, 'guest'), true, p);
  for (const p of ['/', '/auth', '/welcome', '/onboarding']) assert.equal(isLaunchDestination(p, 'guest'), false, p);
  assert.equal(isLaunchDestination('/onboarding', 'new'), true);
  for (const p of ['/', '/auth', '/login']) assert.equal(isLaunchDestination(p, 'new'), false, p);
  for (const p of ['/', '/workout/abc', '/checkout', '/community']) assert.equal(isLaunchDestination(p, 'member'), true, p);
  for (const p of ['/auth', '/login', '/onboarding']) assert.equal(isLaunchDestination(p, 'member'), false, p);
});
