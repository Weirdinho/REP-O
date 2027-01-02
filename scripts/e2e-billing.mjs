// End-to-end checks for store billing: webhook authentication, entitlement from events, cancel rules, app sync.
// Usage: REVENUECAT_WEBHOOK_SECRET=whsec-e2e BASE=http://127.0.0.1:3055 node scripts/e2e-billing.mjs  (server needs the same secret; throwaway DB)
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
const SECRET = process.env.REVENUECAT_WEBHOOK_SECRET ?? 'whsec-e2e-1234567890';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
const mk = () => {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { s: r.status, j };
  };
};
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const A = mk(), B = mk(), anon = mk();
let r = await A('POST', '/auth/signup', { name: 'Billing A', email: `ba${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
const idA = r.j.user.id;
r = await B('POST', '/auth/signup', { name: 'Billing B', email: `bb${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B', r.j);
const idB = r.j.user.id;

const now = Date.now();
const event = (o) => ({ api_version: '1.0', event: { id: `e2e-${sfx}-${Math.random().toString(36).slice(2)}`, type: 'INITIAL_PURCHASE', app_user_id: idA, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'SANDBOX', period_type: 'TRIAL', entitlement_ids: ['pro'], event_timestamp_ms: now, purchased_at_ms: now - 1000, expiration_at_ms: now + 7 * 864e5, ...o } });

// --- authentication of the webhook
r = await anon('POST', '/webhooks/revenuecat', event({})); ok(r.s === 401, 'no Authorization header is refused', r.s);
r = await anon('POST', '/webhooks/revenuecat', event({}), { Authorization: 'Bearer wrong-secret-value' }); ok(r.s === 401, 'wrong secret is refused', r.s);
r = await A('GET', '/subscriptions/me'); ok(r.j.entitlement.active === false && r.j.store.enabled === true, 'refused events grant nothing', r.j?.entitlement);

// --- the app cannot grant itself Pro
r = await A('POST', '/subscriptions/native/sync', { entitlement: { active: true }, planTier: 'pro', customerInfo: { entitlements: { active: { pro: {} } } } });
ok(r.s === 200 && r.j.verified === false && r.j.entitlement.active === false && r.j.user.planTier === 'free', 'client-supplied entitlement is ignored', r.j);
r = await anon('POST', '/subscriptions/native/sync', {}); ok(r.s === 401, 'sync needs sign-in', r.s);

// --- a verified purchase (free trial on Google Play)
r = await anon('POST', '/webhooks/revenuecat', event({}), { Authorization: `Bearer ${SECRET}` }); ok(r.s === 200 && r.j.outcome === 'applied', 'trial purchase applied', r.j);
r = await anon('POST', '/webhooks/revenuecat', { event: { ...event({}).event, id: 'same-id-' + sfx } }, { Authorization: SECRET });
const first = r.j?.outcome;
r = await anon('POST', '/webhooks/revenuecat', { event: { ...event({}).event, id: 'same-id-' + sfx } }, { Authorization: SECRET });
ok(r.s === 200 && r.j.outcome === 'duplicate', 'the same event twice is harmless', { first, second: r.j });
r = await A('GET', '/subscriptions/me');
ok(r.j.entitlement.active && r.j.entitlement.status === 'trial' && r.j.entitlement.source === 'play_store' && r.j.entitlement.sandbox === true, 'entitlement shows a Google Play trial', r.j.entitlement);
ok(/play\.google\.com/.test(r.j.entitlement.manageUrl ?? ''), 'manage link points to Google Play');
r = await A('GET', '/auth/me'); ok(r.j.user.planTier === 'pro' && r.j.user.subscriptionStatus === 'trial', 'the account itself is Pro', r.j.user);
r = await B('GET', '/auth/me'); ok(r.j.user.planTier === 'free', 'other accounts are unaffected');

// --- cancel rules: store subscriptions are cancelled in the store
r = await A('POST', '/subscriptions/cancel'); ok(r.s === 409 && /Google Play/.test(r.j?.error ?? '') && r.j.manageUrl, 'cancelling a store subscription points to the store', r.j);
r = await A('GET', '/auth/me'); ok(r.j.user.planTier === 'pro', 'access is untouched by the refused cancel');

// --- turning off renewal keeps access
r = await anon('POST', '/webhooks/revenuecat', event({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', event_timestamp_ms: now + 1000 }), { Authorization: `Bearer ${SECRET}` }); ok(r.s === 200, 'cancellation event accepted', r.j);
r = await A('GET', '/subscriptions/me'); ok(r.j.entitlement.active && r.j.entitlement.status === 'cancelled' && r.j.entitlement.willRenew === false, 'cancelled but still active until the end', r.j.entitlement);

// --- refund ends access at once
r = await anon('POST', '/webhooks/revenuecat', event({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', event_timestamp_ms: now + 2000 }), { Authorization: `Bearer ${SECRET}` });
r = await A('GET', '/auth/me'); ok(r.j.user.planTier === 'free', 'refund ends Pro', r.j.user);
r = await A('GET', '/subscriptions/me'); ok(!r.j.entitlement.active && r.j.entitlement.status === 'refunded', 'status says refunded', r.j.entitlement);

// --- unknown user and anonymous ids are accepted (so the provider stops retrying) but grant nothing
r = await anon('POST', '/webhooks/revenuecat', event({ app_user_id: '$RCAnonymousID:zzz', original_app_user_id: '$RCAnonymousID:zzz', aliases: [] }), { Authorization: `Bearer ${SECRET}` }); ok(r.s === 200 && r.j.outcome === 'unknown_user', 'anonymous purchaser grants nothing', r.j);

// --- sign-in is required for the subscription endpoints
r = await anon('GET', '/subscriptions/me'); ok(r.s === 401, 'subscription status needs sign-in', r.s);
console.log(`e2e-billing: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
