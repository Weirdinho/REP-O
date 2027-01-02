/** Every API route needs a signed-in person or an administrator unless it is listed here. A new public route has to be added on purpose. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listRoutes } from '../routes/walk.ts';

const PUBLIC = new Set([
  // signing in and account recovery
  'POST /api/auth/signup', 'POST /api/auth/login', 'POST /api/auth/forgot-password', 'POST /api/auth/reset-password', 'GET /api/auth/verify-email', 'GET /api/auth/google',
  'POST /api/auth/google/exchange', 'GET /api/auth/google/callback', 'GET /api/auth/me', 'POST /api/auth/logout', 'GET /api/account/contact',
  // the public library and videos (views are counted for visitors too)
  'GET /api/exercises', 'GET /api/content', 'POST /api/content/:id/view', 'POST /api/content/:id/complete', 'POST /api/content/:id/click',
  // whether there is an administrator session, and ending it
  'GET /api/admin/status', 'POST /api/admin/logout',
  // payment providers prove themselves with a signature or secret
  'GET /api/app-return', 'POST /api/webhooks/stripe', 'POST /api/webhooks/paystack', 'POST /api/webhooks/revenuecat',
]);
/** The steps of signing in as an administrator: for people who are signed in, checked further in services/adminAccess.ts. */
const ADMIN_SIGN_IN = new Set(['POST /api/admin/claim', 'POST /api/admin/login', 'POST /api/admin/second-step']);
const routes = listRoutes();
const name = (r: { method: string; path: string }) => `${r.method} ${r.path}`;

test('only the listed routes work without signing in', () => {
  assert.ok(routes.length > 150);
  assert.deepEqual(routes.filter((r) => !r.user && !r.admin && !PUBLIC.has(name(r))).map(name), []);
  assert.deepEqual([...PUBLIC].filter((p) => !routes.some((r) => name(r) === p)), [], 'the list has no leftovers');
});
test('administrator routes check the administrator session', () => {
  assert.deepEqual(routes.filter((r) => /^\/api\/(admin|ai\/studio)\//.test(r.path) && !r.admin && !PUBLIC.has(name(r)) && !ADMIN_SIGN_IN.has(name(r))).map(name), []);
  assert.deepEqual([...ADMIN_SIGN_IN].filter((p) => !routes.some((r) => name(r) === p && r.user)), [], 'the passcode page needs an account too');
});
test('people, experience points and settings need a full administrator', () => {
  const sensitive = routes.filter((r) => /^\/api\/admin\/(users|xp|settings|actions|security)/.test(r.path));
  assert.ok(sensitive.length >= 11);
  assert.deepEqual(sensitive.filter((r) => !r.fullAdmin).map(name), []);
});
test('no route is defined twice', () => {
  const seen = routes.map(name);
  assert.deepEqual(seen.filter((x, i) => seen.indexOf(x) !== i), []);
});
