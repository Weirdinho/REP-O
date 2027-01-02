import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCsp, securityHeaders } from './securityHeaders.ts';

function run(opts: any, req: any = {}) {
  const headers: Record<string, string> = {};
  const res: any = { setHeader: (k: string, v: string) => (headers[k] = v) };
  securityHeaders(opts)({ path: '/', headers: {}, secure: true, ...req } as any, res, () => undefined);
  return headers;
}

test('production pages get an enforcing CSP that blocks framing, inline scripts and plugins', () => {
  const h = run({ production: true });
  const csp = h['Content-Security-Policy'];
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp) && !/unsafe-eval/.test(csp));
  assert.match(csp, /object-src 'none'/);
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.match(h['Strict-Transport-Security'], /max-age=\d+/);
});

test('report-only mode and off mode, no page policy or HSTS in development', () => {
  assert.ok(run({ production: true, cspMode: 'report-only' })['Content-Security-Policy-Report-Only']);
  assert.ok(!run({ production: true, cspMode: 'off' })['Content-Security-Policy']);
  const dev = run({ production: false });
  assert.ok(!dev['Content-Security-Policy'] && !dev['Strict-Transport-Security']);
  assert.ok(!run({ production: true }, { secure: false, headers: {} })['Strict-Transport-Security']);
});

test('API answers run nothing, cannot be framed and are not kept', () => {
  for (const production of [true, false]) {
    const h = run({ production, cspMode: 'off' }, { path: '/api/workouts' });
    assert.match(h['Content-Security-Policy'], /^default-src 'none'/);
    assert.ok(!/script-src/.test(h['Content-Security-Policy']));
    assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
    assert.equal(h['Cache-Control'], 'private, no-store');
  }
  assert.ok(!run({ production: true })['Cache-Control'], 'pages decide for themselves');
});

test('the policy lists the monitoring hosts for connections only', () => {
  const csp = buildCsp(['https://*.ingest.sentry.io']);
  assert.match(csp, /connect-src 'self' https:\/\/\*\.ingest\.sentry\.io/);
  assert.ok(!/script-src[^;]*sentry/.test(csp));
});
