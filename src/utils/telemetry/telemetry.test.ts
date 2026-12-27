import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAnalytics } from './analytics.ts';
import { parseConsent } from './consent.ts';
import { EVENTS, isEventName, sanitizeProps } from './events.ts';
import { REDACTED, scrubSentryEvent, scrubString } from './scrub.ts';

function harness(opts: { consent?: boolean; apiKey?: string; ok?: boolean } = {}) {
  const calls: Array<{ url: string; body: any }> = [];
  let consent = opts.consent ?? true;
  const a = createAnalytics({
    apiKey: opts.apiKey ?? 'phc_test',
    host: 'https://eu.i.posthog.com/',
    environment: 'test',
    platform: 'web',
    appVersion: '1.0.0',
    hasConsent: () => consent,
    anonymousId: () => 'anon-1',
    fetch: (async (url: string, init: any) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return { ok: opts.ok ?? true } as Response;
    }) as unknown as typeof fetch,
    now: () => Date.parse('2026-12-27T12:00:00Z'),
  });
  return { a, calls, setConsent: (v: boolean) => { consent = v; } };
}

test('event names follow the object_past_tense snake_case convention', () => {
  for (const name of Object.keys(EVENTS)) {
    assert.match(name, /^[a-z]+(_[a-z]+)+$/, name);
    for (const prop of Object.keys(EVENTS[name as keyof typeof EVENTS].props)) assert.match(prop, /^[a-z]+(_[a-z]+)*$/, `${name}.${prop}`);
  }
});

test('the catalogue contains no property that could carry health data or free text', () => {
  const banned = /weight|height|kcal|calorie|fat|protein|note|message|text|comment|email|name_|password|limitation|injur/;
  for (const [name, spec] of Object.entries(EVENTS)) for (const p of Object.keys(spec.props)) assert.ok(!banned.test(p), `${name}.${p}`);
});

test('sanitizeProps drops undeclared, mistyped and free-text values', () => {
  const out = sanitizeProps('workout_completed', {
    kind: 'strength', duration_min: 42.46, total_sets: 18, exercise_count: 5, new_pr_count: 1,
    notes: 'felt great', weight_kg: 80, email: 'a@b.com',
  });
  assert.deepEqual(out, { kind: 'strength', duration_min: 42.5, total_sets: 18, exercise_count: 5, new_pr_count: 1 });
  assert.deepEqual(sanitizeProps('exercise_viewed', { exercise_id: 'x@y.com', muscle_group: 'This is a long sentence with, punctuation!' }), {});
  assert.deepEqual(sanitizeProps('workout_started', { kind: 5, exercise_count: Number.NaN }), {});
});

test('nothing is sent without consent, and withdrawing consent stops sending immediately', async () => {
  const h = harness({ consent: false });
  assert.equal(h.a.track('session_started', { plan_tier: 'free' }), false);
  await h.a.flush();
  assert.equal(h.calls.length, 0);
  h.setConsent(true);
  assert.equal(h.a.track('session_started', { plan_tier: 'free' }), true);
  h.setConsent(false); // withdrawn before the batch is sent
  await h.a.flush();
  assert.equal(h.calls.length, 0);
  assert.equal(h.a.pending, 0, 'queued events are discarded');
});

test('nothing is sent when analytics is not configured', async () => {
  const h = harness({ apiKey: '' });
  assert.equal(h.a.track('session_started'), false);
  await h.a.flush();
  assert.equal(h.calls.length, 0);
});

test('events go to the batch endpoint with only sanitised properties and the opaque id', async () => {
  const h = harness();
  h.a.identify('usr-abc');
  h.a.track('workout_completed', { kind: 'strength', duration_min: 30, notes: 'private' });
  await h.a.flush();
  const batchCall = h.calls.find((c) => c.body.batch.some((e: any) => e.event === 'workout_completed'))!;
  assert.equal(batchCall.url, 'https://eu.i.posthog.com/batch/');
  const ev = batchCall.body.batch[0];
  assert.equal(ev.distinct_id, 'usr-abc');
  assert.equal(ev.properties.notes, undefined);
  assert.equal(ev.properties.platform, 'web');
  assert.equal(ev.properties.$geoip_disable, true);
  assert.equal(ev.properties.$process_person_profile, false);
  const identify = h.calls.find((c) => c.body.batch.some((e: any) => e.event === '$identify'));
  assert.equal(identify?.body.batch[0].properties.$anon_distinct_id, 'anon-1');
});

test('server-sourced events cannot be sent from a client, and unknown events are rejected', () => {
  const h = harness();
  assert.equal(h.a.track('subscription_payment_completed' as any), false);
  assert.equal(h.a.track('made_up_event' as any), false);
  assert.equal(isEventName('made_up_event'), false);
});

test('a failed send keeps events for a retry but stays bounded', async () => {
  const h = harness({ ok: false });
  for (let i = 0; i < 9; i++) h.a.track('session_started');
  await h.a.flush();
  assert.equal(h.a.pending, 9);
  for (let i = 0; i < 100; i++) h.a.track('session_started');
  assert.ok(h.a.pending <= 50 + 10);
  h.a.reset();
});

test('parseConsent only accepts the two stored values', () => {
  assert.equal(parseConsent('granted'), 'granted');
  assert.equal(parseConsent('denied'), 'denied');
  assert.equal(parseConsent('yes'), null);
  assert.equal(parseConsent(undefined), null);
});

test('Sentry scrubbing removes credentials, emails, cookies, bodies and query strings', () => {
  const evt: any = scrubSentryEvent({
    user: { id: 'usr-1', email: 'me@example.com', ip_address: '1.2.3.4', username: 'me' },
    request: { url: 'https://app.example/api/auth/reset?token=abc123&code=999', headers: { Authorization: 'Bearer abcdefghijkl', Cookie: 'repwise_session=xyz' }, cookies: { a: 1 }, data: { password: 'hunter2' }, method: 'POST' },
    message: 'Failed for me@example.com with Bearer abcdefghijklmnop',
    exception: { values: [{ value: 'card 4242424242424242 declined for jane@x.io' }] },
    breadcrumbs: [{ message: 'GET /x', data: { url: 'https://a.b/c?token=1', password: 'p', note: 'felt sore' } }],
    extra: { weightKg: 80, plan: 'pro', nested: { Authorization: 'x', ok: 'fine' } },
  });
  const json = JSON.stringify(evt);
  for (const leak of ['me@example.com', 'jane@x.io', 'hunter2', 'abc123', 'xyz', '4242424242424242', 'abcdefghijkl', '1.2.3.4', 'felt sore']) assert.ok(!json.includes(leak), `leaked ${leak}`);
  assert.deepEqual(evt.user, { id: 'usr-1' });
  assert.equal(evt.request.url, 'https://app.example/api/auth/reset');
  assert.equal(evt.extra.plan, 'pro');
  assert.equal(evt.extra.nested.ok, 'fine');
});

test('scrubString handles JWT-shaped tokens', () => {
  assert.equal(scrubString('x eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop y'), `x ${REDACTED} y`);
});
