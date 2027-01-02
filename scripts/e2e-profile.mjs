// End-to-end checks for profile editing: partial updates, validation, persistence and protected fields.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
let cookie = '';
const call = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
};
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
let r = await call('POST', '/auth/signup', { name: 'Edit Tester', email: `ep${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup', r.j);
const before = r.j.user;
r = await call('PUT', '/profile', { age: 30, heightCm: 170, weightKg: 65, goal: 'Strength', daysPerWeek: 4, sessionDurationMin: 45, availableEquipment: ['Dumbbells'], limitations: 'Left knee', targetWeightKg: 60 });
ok(r.s === 200 && r.j.user.profile.age === 30, 'baseline profile saved', r.j);

// Partial update touches only what is sent
r = await call('PUT', '/profile', { name: 'Edit Renamed' });
let u = r.j.user;
ok(r.s === 200 && u.name === 'Edit Renamed' && u.profile.name === 'Edit Renamed', 'name updates both name fields');
ok(u.profile.age === 30 && u.profile.goal === 'Strength' && u.profile.limitations === 'Left knee' && u.profile.targetWeightKg === 60 && u.profile.availableEquipment.join() === 'Dumbbells', 'other fields are untouched by a partial update', u.profile);

// Clearing the optional target weight
r = await call('PUT', '/profile', { targetWeightKg: null }); ok(r.s === 200 && r.j.user.profile.targetWeightKg === undefined, 'target weight can be cleared', r.j?.user?.profile);

// Validation
const bad = [[{ name: 'A' }, /name/i], [{ age: 12 }, /Age/], [{ age: 'abc' }, /Age/], [{ heightCm: 300 }, /Height/], [{ weightKg: 10 }, /Weight/], [{ daysPerWeek: 9 }, /days/i], [{ sessionDurationMin: 5 }, /Session/], [{ goal: 'Become a wizard' }, /goal/i], [{ experience: 'God' }, /experience/i], [{ location: 'Moon' }, /location/i]];
for (const [body, re] of bad) { r = await call('PUT', '/profile', body); ok(r.s === 400 && re.test(r.j?.error ?? ''), `rejects ${JSON.stringify(body)}`, r); }
r = await call('GET', '/auth/me'); ok(r.j.user.profile.age === 30 && r.j.user.name === 'Edit Renamed', 'rejected edits change nothing');

// Protected fields cannot be changed through profile editing
const attack = { name: 'Edit Renamed', role: 'admin', planTier: 'pro', subscriptionStatus: 'active', proUntil: '2099-01-01T00:00:00.000Z', billingInterval: 'yearly', canAccessAdmin: true, emailVerified: true, isSample: true, email: 'hijack@t.com', passwordHash: 'x', id: 'someone-else', createdAt: '2000-01-01T00:00:00.000Z', profile: { onboardingCompleted: false, role: 'admin' }, 'profile.name': 'x' };
r = await call('PUT', '/profile', attack); ok(r.s === 200, 'request with extra fields is ignored, not an error', r);
r = await call('GET', '/auth/me'); u = r.j.user;
ok(u.role === before.role && u.role === 'consumer', 'role unchanged', u.role);
ok(u.planTier === before.planTier && u.planTier === 'free' && !u.proUntil && u.subscriptionStatus === before.subscriptionStatus, 'plan and entitlements unchanged', { p: u.planTier, s: u.subscriptionStatus, pu: u.proUntil });
ok(!u.canAccessAdmin && !u.isSample, 'admin access / sample flag unchanged');
ok(u.email === before.email && u.id === before.id && u.emailVerified === before.emailVerified, 'email, id and verification unchanged', u);
ok(u.createdAt === before.createdAt, 'createdAt unchanged');
r = await call('GET', '/admin/overview'); ok(r.s === 401 || r.s === 403, 'still no admin access', r.s);
r = await call('POST', '/ai/workout-plan', {}); ok(r.s === 402 || r.s === 403 || r.s === 503 || r.s === 400, 'still not Pro (Pro-only route refuses)', r.s);

// Equipment limit / sanitising
r = await call('PUT', '/profile', { availableEquipment: Array.from({ length: 40 }, (_, i) => `Item ${i}`) }); ok(r.s === 200 && r.j.user.profile.availableEquipment.length === 20, 'equipment list is capped at 20');
r = await call('PUT', '/profile', { limitations: 'x'.repeat(5000) }); ok(r.s === 200 && r.j.user.profile.limitations.length === 1000, 'notes are capped at 1000 characters');

// Persistence after logging in again
cookie = '';
r = await call('POST', '/auth/login', { email: `ep${sfx}@t.com`, password: pw }); ok(r.s === 200 && r.j.user.name === 'Edit Renamed' && r.j.user.profile.age === 30, 'edits persist across sessions', r.j?.user?.profile);
// Anonymous / header-less
r = await fetch(BASE + '/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"name":"No Header"}' }); ok(r.status === 401 || r.status === 403, 'profile edit needs authentication', r.status);
console.log(`e2e-profile: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
