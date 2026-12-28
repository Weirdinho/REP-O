import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isExpectedClientError, maskText, scrubEvent, scrubValue } from './sentryScrub.ts';

const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c3ItMSJ9.abcdEFGH1234';

test('emails, JWTs and bearer tokens are masked in text', () => {
  const out = maskText(`user a.b+c@example.com sent ${jwt} with Bearer abcdefghijkl123456`);
  assert.ok(!out.includes('example.com') && !out.includes('eyJ') && !out.includes('abcdefghijkl'));
});

test('events lose cookies, headers, bodies, query strings and personal fields', () => {
  const ev = scrubEvent({
    request: { method: 'POST', url: 'https://x.test/api/auth/login?email=a@b.co&token=abc', headers: { cookie: 'repwise_session=zzz', authorization: 'Bearer abcdefgh1234' }, data: { password: 'hunter2' }, cookies: { a: 'b' } },
    user: { id: 'usr-1', email: 'a@b.co', ip_address: '1.2.3.4', username: 'sam' },
    message: `failed for a@b.co ${jwt}`,
    extra: { weightKg: 80, plan: 'x', nested: { apiKey: 'k', fine: 'ok' } },
    breadcrumbs: [{ category: 'fetch', message: 'GET /api?token=1 a@b.co', data: { password: 'p', status: 200 } }],
    contexts: { os: { name: 'iOS' }, custom: { secret: 'x' } },
    server_name: 'host-1',
  });
  const text = JSON.stringify(ev);
  assert.deepEqual(ev.user, { id: 'usr-1' });
  assert.equal(ev.request.url, 'https://x.test/api/auth/login');
  assert.ok(!('headers' in ev.request) && !('data' in ev.request) && !('cookies' in ev.request));
  for (const secret of ['hunter2', 'a@b.co', 'repwise_session', 'abcdefgh1234', '1.2.3.4', 'eyJ', 'host-1']) assert.ok(!text.includes(secret), `leaked ${secret}`);
  assert.equal((ev.extra as any).weightKg, '[redacted]');
  assert.equal((ev.extra as any).nested.fine, 'ok');
  assert.ok((ev.contexts as any).os && !('custom' in (ev.contexts as any)));
  assert.equal((ev.breadcrumbs as any)[0].data.status, 200);
});

test('a user without an id is dropped entirely, and depth is bounded', () => {
  assert.equal(scrubEvent({ user: { email: 'a@b.co' } }).user, undefined);
  let deep: any = { v: 1 };
  for (let i = 0; i < 10; i++) deep = { a: deep };
  assert.ok(JSON.stringify(scrubValue(deep)).includes('[redacted]'));
});

test('4xx errors are expected and not reported; 5xx and unknown errors are', () => {
  assert.equal(isExpectedClientError({ status: 400 }), true);
  assert.equal(isExpectedClientError({ status: 404 }), true);
  assert.equal(isExpectedClientError({ status: 500 }), false);
  assert.equal(isExpectedClientError(new Error('boom')), false);
});
