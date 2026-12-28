import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, BADGE_BY_ID } from '../data/badges.ts';
import { CHALLENGE_TEMPLATES, dailyKeys } from '../data/challengeCatalog.ts';
import { SEASONAL_EVENTS } from '../data/seasonalEvents.ts';
import { GLYPHS } from '../data/badgeGlyphs.ts';
import { realRecordCounts, badgeStats, challengeProgress, countComebacks, eventInstances, indexActivity, isFullBodySession, nutritionDays, officialInstances, unlockedBadgeIds, weightIncreases, type CardioLite, type SessionLite } from './engagement.ts';
import { impliedWeeklyWorkouts, personLevel, recommend, type RecCandidate, type RecContext } from './recommend.ts';

const set = (reps = 8, weightKg = 50, type = 'normal') => ({ completed: true, reps, weightKg, type });
const sess = (date: string, o: Partial<SessionLite> = {}): SessionLite => ({
  completedAt: `${date}T10:00:00Z`, durationSec: 2400, totalSets: 12, totalReps: 100, totalVolumeKg: 3000, prCount: 0,
  exercises: [{ exerciseId: 'bench', muscleGroup: 'Chest', sets: [set(), set(), set()] }], ...o,
});
const cardio = (date: string, o: Partial<CardioLite> = {}): CardioLite => ({ startedAt: `${date}T06:00:00Z`, date, durationSec: 1800, distanceKm: 5, verified: true, ...o });

// ---------- CATALOGUE INTEGRITY ----------
test('the badge catalogue is large, unique and every badge is verifiable', () => {
  assert.ok(BADGES.length >= 70, `only ${BADGES.length} badges`);
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length, 'ids unique');
  assert.equal(new Set(BADGES.map((b) => b.name)).size, BADGES.length, 'names unique');
  const stats = Object.keys(badgeStats([], [], 0, 'UTC'));
  for (const b of BADGES) {
    assert.ok(stats.includes(b.stat), `${b.id} measures unknown stat ${b.stat}`);
    assert.ok(b.target > 0 && b.description && b.requirement, b.id);
    assert.ok(b.xp > 0 && b.points > 0, b.id);
    assert.ok(GLYPHS[b.icon], `${b.id} uses missing glyph ${b.icon}`);
  }
  for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary']) assert.ok(BADGES.some((b) => b.rarity === r), `no ${r} badge`);
});

test('every collection the brief asks for has badges, and ids that existed before are kept', () => {
  for (const c of ['consistency', 'strength', 'endurance', 'volume', 'muscle', 'nutrition', 'mobility', 'steps', 'progress', 'community', 'special']) assert.ok(BADGES.some((b) => b.category === c), c);
  for (const id of ['first-workout', 'workouts-10', 'workouts-50', 'workouts-100', 'streak-7', 'streak-30', 'first-pr', 'strength-50t', 'strength-250t', 'first-cardio', 'cardio-50km', 'cardio-250km', 'challenge-first', 'challenge-champion', 'consistency-award', 'early-riser']) {
    assert.ok(BADGE_BY_ID.has(id), `${id} was removed`);
  }
  assert.equal(BADGE_BY_ID.get('workouts-10')!.name, 'Getting Started');
  assert.equal(BADGE_BY_ID.get('first-workout')!.name, 'First Session');
});

test('tier ladders rise in target and rarity never falls', () => {
  const rank = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;
  const fam = new Map<string, typeof BADGES>();
  for (const b of BADGES) if (b.family) fam.set(b.family, [...(fam.get(b.family) ?? []), b]);
  assert.ok(fam.size >= 15);
  for (const [name, list] of fam) {
    const sorted = [...list].sort((a, b) => a.tier! - b.tier!);
    assert.deepEqual(sorted.map((b) => b.tier), sorted.map((_, i) => i + 1), name);
    for (let i = 1; i < sorted.length; i++) {
      assert.ok(sorted[i].target > sorted[i - 1].target, `${name} targets`);
      assert.ok(rank[sorted[i].rarity] >= rank[sorted[i - 1].rarity], `${name} rarity`);
    }
  }
});

test('limited-edition badges have real windows and only count activity inside them', () => {
  const ev = SEASONAL_EVENTS.find((e) => e.id === 'newyear-2027')!;
  const badge = BADGE_BY_ID.get('event-newyear-2027')!;
  assert.deepEqual(badge.limited, { start: '2027-01-01', end: '2027-01-31', label: 'New Year' });
  const inside = Array.from({ length: 10 }, (_, i) => sess(`2027-01-${String(i + 2).padStart(2, '0')}`));
  const outside = Array.from({ length: 10 }, (_, i) => sess(`2027-02-${String(i + 2).padStart(2, '0')}`));
  assert.equal(badgeStats(inside, [], 0, 'UTC')[badge.stat], 10);
  assert.ok(unlockedBadgeIds(badgeStats(inside, [], 0, 'UTC')).includes(badge.id));
  assert.equal(badgeStats(outside, [], 0, 'UTC')[badge.stat], 0);
  assert.ok(ev.start < ev.end);
  for (const e of SEASONAL_EVENTS) assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(e.start) && e.end > e.start, e.id);
});

test('the challenge catalogue covers daily, weekly, monthly and all three difficulties', () => {
  assert.ok(CHALLENGE_TEMPLATES.length >= 35);
  assert.equal(new Set(CHALLENGE_TEMPLATES.map((t) => t.key)).size, CHALLENGE_TEMPLATES.length);
  for (const p of ['day', 'week', 'month']) assert.ok(CHALLENGE_TEMPLATES.some((t) => t.period === p), p);
  for (const d of ['beginner', 'intermediate', 'advanced']) assert.ok(CHALLENGE_TEMPLATES.some((t) => t.difficulty === d), d);
  for (const t of CHALLENGE_TEMPLATES) assert.ok(t.xp > 0 && t.target > 0, t.key);
  // Harder always pays more within the same kind.
  const w = ['week-workouts-3', 'week-workouts-4', 'week-workouts-5'].map((k) => CHALLENGE_TEMPLATES.find((t) => t.key === k)!.xp);
  assert.deepEqual([...w].sort((a, b) => a - b), w);
});

test('nothing asks for more than five workouts a week', () => {
  for (const i of officialInstances('2026-12-28')) assert.ok(impliedWeeklyWorkouts({ ...i }) <= 5.01, `${i.slug} asks for ${impliedWeeklyWorkouts(i)}/week`);
});

test('each day offers three daily challenges: training, cardio and nutrition', () => {
  const keys = dailyKeys('2026-12-28');
  assert.equal(keys.length, 3);
  assert.equal(keys[1], 'daily-cardio');
  assert.ok(['daily-meals', 'daily-protein'].includes(keys[2]));
  const list = officialInstances('2026-12-28');
  assert.equal(list.filter((i) => i.period === 'day' && !i.tags.includes('needs-steps')).length, 3, 'three everyday challenges');
  assert.equal(list.filter((i) => i.period === 'day' && i.tags.includes('needs-steps')).length, 2, 'plus the two step challenges, shown only to people with step data');
  assert.ok(list.filter((i) => i.period === 'day').every((i) => i.startDate === '2026-12-28' && i.endDate === '2026-12-28'));
});

test('upcoming windows and seasonal events appear with proper dates', () => {
  const list = officialInstances('2026-12-28');
  const next = list.find((i) => i.templateKey === 'week-workouts-3' && i.startDate > '2026-12-28')!;
  assert.equal(next.startDate, '2027-01-04');
  const monthly = list.filter((i) => i.templateKey === 'workouts-12');
  assert.deepEqual(monthly.map((m) => [m.startDate, m.endDate]), [['2026-12-01', '2026-12-31'], ['2027-01-01', '2027-01-31']]);
  const ev = list.find((i) => i.period === 'event')!;
  assert.equal(ev.startDate, '2027-01-01');
  assert.ok(ev.tags.includes('limited') && ev.rewardBadgeId === 'event-newyear-2027');
  assert.equal(eventInstances('2027-03-01').some((i) => i.slug.includes('summer-2027')), false, 'summer is more than 45 days away');
  assert.equal(new Set(list.map((i) => i.slug)).size, list.length);
});

// ---------- METRICS ----------
test('volume, PR, working-set and exercise-variety metrics come from verified sessions only', () => {
  const sessions = [
    sess('2026-12-02', { totalVolumeKg: 4000, prCount: 2, exercises: [{ exerciseId: 'a', muscleGroup: 'Chest', sets: [set(), set(), set(5, 20, 'warmup')] }, { exerciseId: 'b', muscleGroup: 'Back', sets: [set(), set()] }] }),
    sess('2026-12-03', { totalVolumeKg: 5000, prCount: 1 }),
    sess('2026-12-04', { durationSec: 30, totalVolumeKg: 99999, prCount: 9 }), // too short to count
  ];
  const idx = indexActivity(sessions, [], 'UTC');
  const win = { startDate: '2026-12-01', endDate: '2026-12-31' };
  assert.equal(challengeProgress({ ...win, metric: 'volume_kg' }, idx, '2026-12-01'), 9000);
  assert.equal(challengeProgress({ ...win, metric: 'pr_count' }, idx, '2026-12-01'), 3);
  assert.equal(challengeProgress({ ...win, metric: 'working_sets' }, idx, '2026-12-01'), 7); // warm-up excluded
  assert.equal(challengeProgress({ ...win, metric: 'distinct_exercises' }, idx, '2026-12-02'), 3);
  assert.equal(challengeProgress({ ...win, metric: 'workouts' }, idx, '2026-12-03'), 1);
});

test('weight increases need earlier history and a heavier working weight, and ignore warm-ups', () => {
  const s = (date: string, kg: number, type = 'normal') => sess(date, { exercises: [{ exerciseId: 'squat', muscleGroup: 'Quadriceps', sets: [set(5, kg, type)] }] });
  const idx = indexActivity([s('2026-11-10', 100), s('2026-12-05', 105), s('2026-12-12', 200, 'warmup')], [], 'UTC');
  assert.equal(weightIncreases(idx.workouts, '2026-12-01', '2026-12-31'), 1);
  const first = indexActivity([s('2026-12-05', 105)], [], 'UTC');
  assert.equal(weightIncreases(first.workouts, '2026-12-01', '2026-12-31'), 0, 'no earlier lift to beat');
  const same = indexActivity([s('2026-11-10', 100), s('2026-12-05', 100)], [], 'UTC');
  assert.equal(weightIncreases(same.workouts, '2026-12-01', '2026-12-31'), 0);
});

test('a full-body session trains four areas with at least two working sets each', () => {
  const g = (muscleGroup: string, n: number) => ({ exerciseId: muscleGroup, muscleGroup, sets: Array.from({ length: n }, () => set()) });
  assert.equal(isFullBodySession(sess('2026-12-01', { exercises: [g('Chest', 2), g('Back', 2), g('Quadriceps', 3), g('Shoulders', 2)] })), true);
  assert.equal(isFullBodySession(sess('2026-12-01', { exercises: [g('Chest', 2), g('Back', 2), g('Quadriceps', 1), g('Shoulders', 2)] })), false);
});

test('nutrition days need real logging, and macro days need every macro near target', () => {
  const goal = { calorieTarget: 2000, proteinG: 150, carbsG: 200, fatG: 70 };
  const rows = [
    { date: 'd1', meals: 1, kcal: 2000, proteinG: 150, carbsG: 200, fatG: 70 }, // one meal: not enough to mean anything
    { date: 'd2', meals: 2, kcal: 900, proteinG: 140, carbsG: 60, fatG: 20 }, // logged + protein, but calories far under
    { date: 'd3', meals: 3, kcal: 2050, proteinG: 150, carbsG: 210, fatG: 66 }, // everything on target
    { date: 'd4', meals: 3, kcal: 2900, proteinG: 200, carbsG: 330, fatG: 100 }, // overshoot is not rewarded either
    { date: 'd5', meals: 2, kcal: 1500, proteinG: 100, carbsG: 150, fatG: 50 }, // protein too low
  ];
  const n = nutritionDays(rows, goal);
  assert.deepEqual([...n.logged].sort(), ['d2', 'd3', 'd4', 'd5']);
  assert.deepEqual([...n.protein].sort(), ['d2', 'd3', 'd4']);
  assert.deepEqual([...n.macro], ['d3']);
  assert.equal(nutritionDays(rows, null).protein.size, 0, 'no goal, no protein days');
});

test('nutrition challenges use the nutrition index', () => {
  const nutrition = { logged: new Set(['2026-12-02', '2026-12-03', '2026-12-09']), protein: new Set(['2026-12-03']), macro: new Set<string>() };
  const idx = indexActivity([], [], 'UTC', nutrition);
  const win = { startDate: '2026-12-01', endDate: '2026-12-07' };
  assert.equal(challengeProgress({ ...win, metric: 'nutrition_days' }, idx, '2026-12-01'), 2);
  assert.equal(challengeProgress({ ...win, metric: 'protein_days' }, idx, '2026-12-01'), 1);
});

test('comebacks need a 14+ day gap then three active days inside a week', () => {
  assert.equal(countComebacks(['2026-10-01', '2026-10-02', '2026-11-01', '2026-11-03', '2026-11-05']), 1);
  assert.equal(countComebacks(['2026-10-01', '2026-11-01', '2026-11-20']), 0);
  assert.equal(countComebacks(['2026-10-01', '2026-10-05', '2026-10-09', '2026-10-13']), 0);
});

test('new badge stats: muscle sets, volume, consecutive 3-day weeks and strong months', () => {
  const days: string[] = [];
  for (const wk of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']) for (const off of [0, 2, 4]) days.push(new Date(Date.parse(`${wk}T00:00:00Z`) + off * 86_400_000).toISOString().slice(0, 10));
  const sessions = days.map((d) => sess(d, { totalVolumeKg: 2500, exercises: [{ exerciseId: 'x', muscleGroup: 'Chest', sets: [set(), set(), set(5, 20, 'warmup')] }] }));
  const s = badgeStats(sessions, [], 0, 'UTC');
  assert.equal(s.workouts, 12);
  assert.equal(s.weekStreak3, 4);
  assert.equal(s.strongWeeks, 4);
  assert.equal(s.strongMonths, 1);
  assert.equal(s.chestSets, 24);
  assert.equal(s.liftedKg, 30000);
  assert.equal(s.bestSessionKg, 2500);
  const ids = unlockedBadgeIds(s);
  for (const id of ['habit-4', 'first-week', 'month-1', 'volume-10t', 'workouts-10']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('habit-8') && !ids.includes('muscle-chest-100'));
});

test('community badges use the supplied counts', () => {
  const s = badgeStats([], [], 3, 'UTC', { challengesJoined: 2, socialChallenges: 1, hostedGuests: 3, friends: 3, level: 10 });
  const ids = unlockedBadgeIds(s);
  for (const id of ['challenge-join', 'challenge-champion', 'team-player', 'team-captain', 'squad', 'level-5', 'level-10']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('level-20') && !ids.includes('challenge-10'));
});

// ---------- RECOMMENDATIONS ----------
const cand = (id: string, o: Partial<RecCandidate> = {}): RecCandidate => ({ id, name: id, period: 'week', difficulty: 'beginner', category: 'workouts', metric: 'workouts', target: 3, tags: [], startDate: '2026-12-21', endDate: '2026-12-27', ...o });
const ctx = (o: Partial<RecContext> = {}): RecContext => ({ experience: 'Intermediate', goal: 'General fitness', totalWorkouts: 60, avgWeekly: 3, daysSinceActive: 1, hasNutritionGoal: false, recentLoggedDays: 0, ...o });

test('people returning after a break only get gentle restarts', () => {
  const list = [cand('hard', { difficulty: 'intermediate', metric: 'workouts', target: 4 }), cand('easy', { category: 'consistency', metric: 'active_days', tags: ['comeback'], target: 3 }), cand('vol', { category: 'volume', metric: 'volume_kg', target: 8000 })];
  const r = recommend(list, ctx({ daysSinceActive: 30 }));
  assert.deepEqual(r.map((x) => x.id), ['easy']);
  assert.match(r[0].reason, /30 days/);
});

test('newcomers are never offered advanced or heavy-schedule challenges', () => {
  const c = ctx({ experience: 'Beginner', totalWorkouts: 3, avgWeekly: 1, daysSinceActive: 2 });
  assert.equal(personLevel(c), 'beginner');
  const r = recommend([cand('w5', { difficulty: 'advanced', target: 5 }), cand('w4', { difficulty: 'intermediate', target: 4 }), cand('w3', { target: 3 }), cand('active3', { category: 'consistency', metric: 'active_days', target: 3 })], c);
  assert.ok(!r.some((x) => x.id === 'w5' || x.id === 'w4'));
  assert.ok(r.length > 0);
});

test('a challenge never asks for more than current weekly pace plus one session', () => {
  const four = cand('w4', { difficulty: 'intermediate', target: 4 });
  const five = cand('w5', { difficulty: 'advanced', target: 5 });
  assert.equal(recommend([four, five], ctx({ avgWeekly: 2, experience: 'Advanced' })).some((x) => x.id === 'w4'), false, 'at 2/week a 4-session week is too big a step');
  assert.equal(recommend([four, five], ctx({ avgWeekly: 3, experience: 'Advanced' })).some((x) => x.id === 'w4'), true);
  assert.equal(recommend([five], ctx({ avgWeekly: 4.5, experience: 'Advanced' })).some((x) => x.id === 'w5'), true);
  assert.equal(recommend([cand('w6', { difficulty: 'advanced', target: 6 })], ctx({ avgWeekly: 7, experience: 'Advanced' })).length, 0, 'six a week is never suggested');
});

test('goals steer the pick, nutrition needs logging, results are diverse and capped', () => {
  const list = [
    cand('str', { category: 'strength', metric: 'weight_increases', target: 1, difficulty: 'intermediate' }),
    cand('cardio', { category: 'cardio', metric: 'cardio_minutes', target: 60 }),
    cand('nut', { category: 'nutrition', metric: 'nutrition_days', target: 5 }),
    cand('str2', { category: 'strength', metric: 'pr_count', target: 1 }),
  ];
  const r = recommend(list, ctx({ goal: 'Strength' }));
  assert.equal(r[0].id, 'str');
  assert.match(r[0].reason, /strength goal/);
  assert.ok(!r.some((x) => x.id === 'nut'), 'no food-log history, so no nutrition suggestion');
  assert.equal(new Set(r.map((x) => list.find((l) => l.id === x.id)!.category)).size, r.length, 'one per category');
  assert.ok(r.length <= 3);
  assert.ok(recommend([cand('nut', { category: 'nutrition', metric: 'nutrition_days', target: 5 })], ctx({ recentLoggedDays: 8 })).length === 1);
});

test('daily challenges and protein challenges without a goal are never recommended', () => {
  const r = recommend([cand('d', { period: 'day' }), cand('p', { category: 'nutrition', metric: 'protein_days', tags: ['needs-nutrition-goal'] })], ctx({ hasNutritionGoal: false, recentLoggedDays: 10 }));
  assert.equal(r.length, 0);
});

test('the first log of an exercise is a baseline, not a personal record', () => {
  const s = (ids: string[], prs: string[]) => ({ exerciseIds: ids, prExerciseIds: prs });
  // Session 1 logs three new exercises (all "PRs" to the tracker); session 2 beats bench; session 3 has a brand-new lift.
  assert.deepEqual(realRecordCounts([s(['bench', 'row', 'squat'], ['bench', 'row', 'squat']), s(['bench'], ['bench']), s(['bench', 'curl'], ['curl'])]), [0, 1, 0]);
  assert.deepEqual(realRecordCounts([s(['bench'], ['bench'])], ['bench']), [1], 'history before the window counts');
  assert.deepEqual(realRecordCounts([s(['bench'], ['bench', 'bench'])], ['bench']), [1], 'one exercise counts once per session');
});

test('mobility metrics read only the verified mobility days; steps likewise', () => {
  const nutrition = { logged: new Set<string>(), protein: new Set<string>(), macro: new Set<string>(), mobility: [{ date: '2026-12-02', sessions: 1, minutes: 10 }, { date: '2026-12-03', sessions: 2, minutes: 25 }, { date: '2026-12-20', sessions: 1, minutes: 6 }], steps: [{ date: '2026-12-02', steps: 5000 }] };
  const idx = indexActivity([], [], 'UTC', nutrition);
  const win = { startDate: '2026-12-01', endDate: '2026-12-07' } as any;
  assert.equal(challengeProgress({ ...win, metric: 'mobility_sessions' }, idx, '2026-12-01'), 3);
  assert.equal(challengeProgress({ ...win, metric: 'mobility_minutes' }, idx, '2026-12-01'), 35);
  assert.equal(challengeProgress({ ...win, metric: 'mobility_days' }, idx, '2026-12-01'), 2);
  assert.equal(challengeProgress({ ...win, metric: 'mobility_streak_days' }, idx, '2026-12-01'), 2);
  assert.equal(challengeProgress({ ...win, metric: 'steps_total' }, idx, '2026-12-01'), 5000);
  const none = indexActivity([], [], 'UTC');
  assert.equal(challengeProgress({ ...win, metric: 'mobility_minutes' }, none, '2026-12-01'), 0);
});

test('step challenges and badges read verified platform steps and the personal goal', () => {
  const steps = [{ date: '2026-12-01', steps: 12000 }, { date: '2026-12-02', steps: 8000 }, { date: '2026-12-03', steps: 9000 }, { date: '2026-12-05', steps: 20500 }];
  const nutrition = { logged: new Set<string>(), protein: new Set<string>(), macro: new Set<string>(), steps, stepGoal: 8000 };
  const idx = indexActivity([], [], 'UTC', nutrition);
  const win = { startDate: '2026-12-01', endDate: '2026-12-07' } as any;
  assert.equal(challengeProgress({ ...win, metric: 'steps_best_day' }, idx, '2026-12-01'), 20500);
  assert.equal(challengeProgress({ ...win, metric: 'steps_total' }, idx, '2026-12-01'), 49500);
  assert.equal(challengeProgress({ ...win, metric: 'steps_goal_days' }, idx, '2026-12-01'), 4);
  assert.equal(challengeProgress({ ...win, metric: 'steps_goal_streak' }, idx, '2026-12-01'), 3, 'a missing day breaks the streak');
  assert.equal(challengeProgress({ ...win, metric: 'steps_goal_streak' }, idx, '2026-12-02'), 2, 'only days since joining count');
  const noGoal = indexActivity([], [], 'UTC', { ...nutrition, stepGoal: undefined });
  assert.equal(challengeProgress({ ...win, metric: 'steps_goal_streak' }, noGoal, '2026-12-01'), 0, 'no goal set, no goal streak');
  const stats = badgeStats([], [], 0, 'UTC', { nutrition });
  assert.equal(stats.stepsTotal, 49500);
  assert.equal(stats.stepsBestDay, 20500);
  assert.equal(stats.stepGoalStreak, 3);
  const none = badgeStats([], [], 0, 'UTC', {});
  assert.equal(none.stepsTotal, 0);
});
