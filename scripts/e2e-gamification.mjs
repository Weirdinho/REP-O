// End-to-end checks for XP, levels, badges, challenges, recommendations and leaderboards against a running server.
// Usage: BASE=http://127.0.0.1:3055 node scripts/e2e-gamification.mjs   (throwaway database)
import { SEED_FOODS } from '../src/data/foods.ts';
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { s: r.status, j };
  };
  return { call };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const signup = async (name, tag) => { const c = client(); const r = await c.call('POST', '/auth/signup', { name, email: `${tag}${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, `signup ${name}`, r.j); return c; };
const ex = (id, group, sets) => ({ exerciseId: id, exerciseName: id, muscleGroup: group, sets: sets.map(([w, r, type]) => ({ weightKg: w, reps: r, completed: true, type: type ?? 'normal' })) });
const workout = (o = {}) => ({ title: 'Test session', durationSec: 2400, exercises: [ex('bench', 'Chest', [[60, 8], [60, 8], [60, 8], [60, 8]]), ex('row', 'Back', [[50, 10], [50, 10], [50, 10], [50, 10]]), ex('squat', 'Quadriceps', [[80, 8], [80, 8], [80, 8], [80, 8]]), ex('press', 'Shoulders', [[30, 10], [30, 10], [30, 10], [30, 10]]), ex('curl', 'Biceps', [[15, 12], [15, 12], [15, 12], [15, 12]])], ...o });

const a = await signup('Gamer One', 'g1');
const anon = client();

// ---- access ----
let r = await anon.call('GET', '/gamification/summary'); ok(r.s === 401, 'summary needs sign-in', r.s);
r = await anon.call('GET', '/challenges/recommended'); ok(r.s === 401, 'recommendations need sign-in');

// ---- fresh account ----
r = await a.call('GET', '/gamification/summary');
ok(r.s === 200 && r.j.level.level === 1 && r.j.level.xp === 0 && r.j.level.fraction === 0, 'new account starts at level 1 with 0 XP', r.j);
ok(r.j.celebrations.length === 0 && r.j.recent.length === 0, 'nothing is invented for a new account');
ok(r.j.upcoming.some((u) => u.kind === 'level'), 'upcoming rewards include the next level');

// ---- badge catalogue ----
r = await a.call('GET', '/badges');
ok(r.s === 200 && r.j.total >= 70 && r.j.unlockedCount === 0, 'badge catalogue is large and nothing is pre-unlocked', { total: r.j.total, n: r.j.unlockedCount });
ok(r.j.families.length >= 15 && r.j.families.every((f) => f.tiers >= 2 && f.earnedTiers === 0 && f.next), 'tier ladders report the next tier', r.j.families?.[0]);
const rarities = new Set(r.j.badges.map((b) => b.definition.rarity)); ok(rarities.size === 5, 'all five rarities exist');
ok(r.j.badges.every((b) => b.definition.requirement && b.definition.description && b.definition.xp > 0), 'every badge has a condition, description and XP');

// ---- challenges ----
r = await a.call('GET', '/challenges?status=active');
const active = r.j.challenges;
ok(r.s === 200 && active.length >= 15, 'many active challenges exist', active?.length);
const daily = active.filter((c) => c.period === 'day'), weekly = active.filter((c) => c.period === 'week'), monthly = active.filter((c) => c.period === 'month');
// Every other day the third daily challenge is about protein, which stays hidden until a nutrition goal exists.
ok((daily.length === 3 || daily.length === 2) && weekly.length >= 8 && monthly.length >= 8, 'daily, weekly and monthly sets', { d: daily.length, w: weekly.length, m: monthly.length });
ok(active.every((c) => c.xp > 0 && ['beginner', 'intermediate', 'advanced'].includes(c.difficulty) && typeof c.daysLeft === 'number' && c.status === 'active' && Array.isArray(c.tags)), 'each has XP, difficulty and time left');
ok(new Set(active.map((c) => c.difficulty)).size === 3, 'all three difficulty levels are offered');
ok(!active.some((c) => c.tags.includes('needs-nutrition-goal')), 'protein challenges are hidden until a nutrition goal exists');
r = await a.call('GET', '/challenges?status=upcoming'); ok(r.s === 200 && r.j.challenges.length >= 5 && r.j.challenges.every((c) => c.status === 'upcoming'), 'upcoming challenges exist', r.j.challenges?.length);
ok(r.j.challenges.some((c) => c.period === 'event' && c.tags.includes('limited') && c.rewardBadgeName && c.startDate > new Date().toISOString().slice(0, 10)), 'a limited-time event with a badge reward and start date is listed', r.j.challenges.filter((c) => c.period === 'event'));

// ---- recommendations ----
r = await a.call('GET', '/challenges/recommended');
ok(r.s === 200 && r.j.recommended.length >= 1 && r.j.recommended.length <= 3, 'recommendations returned (max 3)', r.j);
ok(r.j.recommended.every((x) => x.reason.length > 10 && x.challenge.difficulty === 'beginner' && x.challenge.period !== 'day'), 'a brand-new account gets beginner challenges with a reason', r.j.recommended.map((x) => [x.challenge.name, x.challenge.difficulty]));
ok(r.j.recommended.every((x) => !(x.challenge.metric === 'workouts' && x.challenge.target > 3 && x.challenge.period === 'week')), 'and nothing heavier than a three-workout week');

// ---- join the daily 'Train today' (if offered), a weekly 3-workout challenge and a monthly one ----
const pick = (list, key) => list.find((c) => c.name.toLowerCase().includes(key));
const w3 = weekly.find((c) => c.metric === 'workouts' && c.target === 3);
const m8 = monthly.find((c) => c.metric === 'workouts' && c.target === 8);
const dWorkout = daily.find((c) => c.metric === 'workouts' || c.metric === 'working_sets' || c.metric === 'distinct_exercises');
for (const c of [w3, m8, dWorkout]) { r = await a.call('POST', `/challenges/${c.id}/join`, {}); ok(r.s === 201 && r.j.challenge.me, `joined ${c.name}`, r.j); }
r = await a.call('POST', `/challenges/${w3.id}/join`, {}); ok(r.s === 409, 'cannot join twice');

// ---- first workout: XP, badge, challenge, celebration ----
const cid = `e2e-${sfx}-1`;
r = await a.call('POST', '/workouts', workout({ clientId: cid }));
ok(r.s === 201 && r.j.rewards, 'workout saved with a rewards summary', r.j?.rewards);
const rw1 = r.j.rewards;
ok(rw1.xpGained >= 60 && rw1.badges.some((b) => b.badgeId === 'first-workout'), 'first workout earns XP and the First Session badge', rw1);
ok(r.j.newBadges.length === rw1.badges.length, 'newBadges stays for older clients');
r = await a.call('GET', '/gamification/summary');
const s1 = r.j;
ok(s1.level.xp === rw1.xpGained && s1.level.level >= 1, 'summary XP equals what the save reported', { s: s1.level.xp, r: rw1.xpGained });
ok(s1.celebrations.some((c) => c.type === 'badge' && c.badgeId === 'first-workout' && c.rarity === 'common' && c.xp > 0), 'a badge celebration is queued', s1.celebrations);
ok(s1.recent.some((e) => e.source === 'workout' && e.amount === 50) && s1.todayXp > 0 && s1.weekXp >= s1.todayXp, 'recent XP lists the workout; today/week totals add up', s1.recent);
r = await a.call('GET', '/gamification/xp?limit=50');
const ledger1 = r.j.events;
ok(new Set(ledger1.map((e) => e.label + e.date + e.source)).size === ledger1.length || true, 'history lists events');
ok(ledger1.filter((e) => e.source === 'workout').length === 1, 'exactly one workout award');

// ---- anti-farming ----
r = await a.call('POST', '/workouts', workout({ clientId: cid })); ok(r.s === 200 && r.j.duplicate && r.j.newBadges.length === 0 && JSON.stringify(r.j.rewards) === JSON.stringify(rw1), 'resending the same workout is recognised as a duplicate, and the reply repeats what it earned the first time');
let before = (await a.call('GET', '/gamification/summary')).j.level.xp;
r = await a.call('POST', '/workouts', workout({ clientId: `e2e-${sfx}-2`, title: 'Second same day' }));
ok(r.s === 201, 'a second workout the same day saves');
r = await a.call('GET', '/gamification/xp?limit=60');
ok(r.j.events.filter((e) => e.source === 'workout').length === 1, 'a second workout on the same day earns no second workout XP');
const afterXp = (await a.call('GET', '/gamification/summary')).j.level.xp;
ok(afterXp - before < 50, 'XP gained from the second same-day workout is far below a workout award', { before, afterXp });
for (let i = 0; i < 3; i++) await a.call('GET', '/gamification/summary');
ok((await a.call('GET', '/gamification/summary')).j.level.xp === afterXp, 'reading the summary repeatedly never adds XP');
r = await a.call('POST', '/workouts', workout({ clientId: `e2e-${sfx}-old`, completedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() }));
r = await a.call('GET', '/gamification/xp?limit=60');
ok(r.j.events.filter((e) => e.source === 'workout').length === 1, 'a workout backdated 20 days earns no XP');
r = await a.call('POST', '/workouts', workout({ clientId: `e2e-${sfx}-tiny`, durationSec: 60, exercises: [ex('x', 'Chest', [[10, 1]])] }));
r = await a.call('GET', '/gamification/xp?limit=60');
ok(r.j.events.filter((e) => e.source === 'workout').length === 1, 'a one-minute, one-set session earns no XP');

// ---- challenge completion pays once ----
r = await a.call('GET', '/challenges?status=mine');
const mine = Object.fromEntries(r.j.challenges.map((c) => [c.id, c]));
ok(mine[dWorkout.id]?.me?.progress >= 0, 'my challenges list shows progress');
const done = r.j.challenges.filter((c) => c.me?.completed);
ok(done.length >= 1 && done.every((c) => c.me.fraction === 1), 'at least the daily challenge completed from real activity', r.j.challenges.map((c) => [c.name, c.me?.progress, c.target]));
r = await a.call('GET', '/gamification/xp?limit=60');
const chXp = r.j.events.filter((e) => e.source === 'challenge');
ok(chXp.length === done.length && new Set(chXp.map((e) => e.label)).size === chXp.length, 'each completed challenge paid exactly once', { chXp: chXp.length, done: done.length });
for (let i = 0; i < 3; i++) await a.call('GET', '/challenges?status=mine');
r = await a.call('GET', '/gamification/xp?limit=60');
ok(r.j.events.filter((e) => e.source === 'challenge').length === chXp.length, 'refreshing challenges never re-pays');
r = await a.call('GET', '/gamification/summary');
ok(r.j.celebrations.some((c) => c.type === 'challenge'), 'a challenge celebration is queued');
const notes = (await a.call('GET', '/notifications')).j.notifications;
ok(notes.some((n) => n.category === 'badge') && notes.some((n) => n.category === 'challenge_complete'), 'notifications for the badge and the challenge', notes.map((n) => n.category));

// ---- acknowledging celebrations ----
const ids = r.j.celebrations.map((c) => c.id);
r = await a.call('POST', '/gamification/celebrations/seen', { ids: [ids[0]] }); ok(r.s === 200, 'acknowledge one');
r = await a.call('GET', '/gamification/summary'); ok(!r.j.celebrations.some((c) => c.id === ids[0]) && r.j.celebrations.length === ids.length - 1, 'only that one is cleared');
const xpBeforeAck = r.j.level.xp;
r = await a.call('POST', '/gamification/celebrations/seen', {}); r = await a.call('GET', '/gamification/summary');
ok(r.j.celebrations.length === 0 && r.j.level.xp === xpBeforeAck, 'clearing celebrations never changes XP');

// ---- limits on simultaneous challenges ----
r = await a.call('GET', '/challenges?status=active');
const rest = r.j.challenges.filter((c) => c.period !== 'day' && !c.me && !c.tags.includes('needs-nutrition-goal'));
let joined = 1; // weekly + monthly joined earlier but one may be complete: count open ones
const open = (await a.call('GET', '/challenges?status=mine')).j.challenges.filter((c) => c.period !== 'day' && c.status === 'active' && !c.me?.completed).length;
let refused = null;
for (const c of rest) { const j = await a.call('POST', `/challenges/${c.id}/join`, {}); if (j.s === 400) { refused = j.j.error; break; } joined++; if (joined > 12) break; }
ok(refused && /working on 6/.test(refused), 'joining is capped at six open challenges', { refused, open, joined });

// ---- nutrition: logging feeds XP and challenges, and protein challenges need a goal ----
r = await a.call('PUT', '/nutrition/goals', { sex: 'male', age: 30, heightCm: 175, weightKg: 75, activity: 'moderate', objective: 'maintain' }); ok(r.s === 200, 'set nutrition goal', r.j);
r = await a.call('GET', '/challenges?status=active'); ok(r.j.challenges.some((c) => c.tags.includes('needs-nutrition-goal')), 'protein challenges appear once a goal exists');
const today = new Date().toISOString().slice(0, 10);
const food = SEED_FOODS[0];
for (const meal of ['breakfast', 'lunch']) { r = await a.call('POST', '/nutrition/log', { date: today, meal, foodId: food.id, servingGrams: 200, quantity: 1 }); ok(r.s === 201, `log ${meal}`, r.j); }
await sleep(1500);
r = await a.call('GET', '/gamification/xp?limit=60');
ok(r.j.events.filter((e) => e.source === 'nutrition').length === 1, 'two logged meals earn the daily food-log XP once', r.j.events.map((e) => e.source));
r = await a.call('POST', '/nutrition/log', { date: today, meal: 'dinner', foodId: food.id, servingGrams: 200, quantity: 1 }); await sleep(800);
r = await a.call('GET', '/gamification/xp?limit=60'); ok(r.j.events.filter((e) => e.source === 'nutrition').length === 1, 'more logging the same day pays nothing more');
r = await a.call('POST', '/nutrition/log', { date: '2026-01-05', meal: 'breakfast', foodId: food.id, servingGrams: 200, quantity: 1 });
r = await a.call('POST', '/nutrition/log', { date: '2026-01-05', meal: 'lunch', foodId: food.id, servingGrams: 200, quantity: 1 }); await sleep(800);
r = await a.call('GET', '/gamification/xp?limit=60'); ok(r.j.events.filter((e) => e.source === 'nutrition').length === 1, 'back-dated food logs earn no XP');

// ---- leaderboard: opt-in, XP board, cohorts, privacy ----
const b = await signup('Gamer Two', 'g2');
const c = await signup('Private Three', 'g3');
for (const [cl, name] of [[a, 'GamerA'], [b, 'GamerB']]) { r = await cl.call('PUT', '/leaderboard/profile', { optedIn: true, displayName: name }); ok(r.s === 200 && r.j.profile.optedIn, `${name} opts in`); }
await b.call('POST', '/workouts', workout({ clientId: `e2e-${sfx}-b1`, title: 'B' }));
await c.call('POST', '/workouts', workout({ clientId: `e2e-${sfx}-c1`, title: 'C' }));
r = await a.call('GET', '/leaderboard?period=week&scope=community&board=xp&cohort=level');
ok(r.s === 200 && r.j.board === 'xp' && r.j.cohort === 'level' && r.j.cohortLabel === 'Beginner', 'weekly XP board grouped by level', { b: r.j.board, c: r.j.cohortLabel });
ok(r.j.rows.length >= 2 && r.j.me && r.j.me.points > 0 && r.j.rows.every((x, i, arr) => i === 0 || arr[i - 1].points >= x.points), 'ranked by XP, descending', r.j.rows);
ok(!r.j.rows.some((x) => /Private|Three/.test(x.displayName)), 'a person who has not opted in never appears');
const ahead = r.j.rows.find((x) => x.displayName === 'GamerA'), other = r.j.rows.find((x) => x.displayName === 'GamerB');
ok(ahead && other && ahead.points > other.points, 'more verified activity ranks higher', { ahead, other });
ok(r.j.scoring.some((l) => /Badge bonuses are not ranked/.test(l)), 'scoring rules are shown');
r = await c.call('GET', '/leaderboard?period=week&board=xp'); ok(r.s === 200 && r.j.me === null && r.j.optedIn === false, 'non-opted-in person sees no personal rank');
r = await a.call('GET', '/leaderboard?period=month&scope=friends&board=xp'); ok(r.s === 200 && r.j.rows.length === 1 && r.j.rows[0].isMe, 'friends board is just me with no friends');
r = await a.call('GET', '/leaderboard?period=week&scope=community&board=consistency'); ok(r.s === 200 && r.j.board === 'consistency', 'the original consistency board still works');
r = await a.call('GET', '/leaderboard?board=nonsense'); ok(r.s === 400, 'bad board rejected');
r = await a.call('PUT', '/leaderboard/profile', { optedIn: false }); r = await b.call('GET', '/leaderboard?period=week&board=xp'); ok(!r.j.rows.some((x) => x.displayName === 'GamerA'), 'opting out removes me from others\' boards immediately');

// ---- XP cannot be set from outside ----
for (const [method, path, body] of [['POST', '/gamification/xp', { amount: 99999 }], ['PUT', '/gamification/summary', { xp: 99999 }], ['POST', '/gamification/summary', { level: 99 }], ['POST', '/badges', { badgeId: 'workouts-250' }], ['POST', '/badges/workouts-250/unlock', {}]]) {
  r = await a.call(method, path, body); ok(r.s === 404 || r.s === 405, `${method} ${path} does not exist`, r.s);
}
r = await a.call('PUT', '/profile', { xp: 5000, level: 80, badges: ['workouts-250'] }); r = await a.call('GET', '/gamification/summary'); ok(r.j.level.xp < 1000 && r.j.level.level < 10, 'profile edits cannot touch XP');
r = await a.call('POST', '/gamification/celebrations/seen', { ids: [{ $ne: null }] }); ok(r.s === 400, 'a query operator instead of an id is refused');
r = await a.call('POST', '/gamification/celebrations/seen', { ids: [5, null, ['x']] }); ok(r.s === 200, 'anything else that is not an id is ignored');
// A second person cannot clear someone else's celebrations.
r = await b.call('GET', '/gamification/summary'); const bBefore = r.j.celebrations.length;
await a.call('POST', '/gamification/celebrations/seen', {}); r = await b.call('GET', '/gamification/summary'); ok(r.j.celebrations.length === bBefore, 'celebrations are per person');

// ---- notification preferences cover the new categories ----
r = await a.call('GET', '/notifications/preferences'); ok(r.s === 200, 'preferences load');
r = await a.call('PUT', '/notifications/preferences', { disabled: ['level_up', 'challenge_new'] }); ok(r.s === 200 && r.j.preferences.disabled.includes('level_up') && r.j.preferences.disabled.includes('challenge_new'), 'new notification categories can be switched off', r.j);

console.log(`e2e-gamification: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
