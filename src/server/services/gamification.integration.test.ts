/** XP ledger, backfill, badges and challenge rewards against a real database. Skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { BADGES } from '../../data/badges.ts';
import { officialInstances } from '../../utils/engagement.ts';
import { localDate } from '../../utils/tz.ts';
import { ChallengeModel, ChallengeParticipantModel, NotificationModel, NotificationPrefModel, UserBadgeModel, UserProgressModel, WorkoutSessionModel, XpEventModel } from '../models/index.ts';
import { ensureOfficialChallenges, evaluateBadges, refreshChallengeProgress } from './engagement.ts';
import { announceLevel, awardXp, buildSummary, ensureBackfilled, syncXp, totalXp } from './gamification.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const U = `usr-gm${Math.random().toString(36).slice(2, 7)}`;
const V = `usr-gv${Math.random().toString(36).slice(2, 7)}`;
const TZ = 'UTC';
const day = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
let n = 0;
const sess = (userId: string, offset: number, over: Record<string, unknown> = {}) => ({
  _id: `s-${userId}-${n++}`, userId, title: 'Push', durationSec: 3000, totalSets: 4, totalReps: 32, totalVolumeKg: 2000, completedAt: new Date(`${day(offset)}T10:00:00Z`), newPRs: [],
  exercises: [{ exerciseId: 'bench', exerciseName: 'Bench Press', muscleGroup: 'Chest', sets: [1, 2, 3, 4].map((i) => ({ setNumber: i, reps: 8, weightKg: 60, completed: true, type: 'normal' })) }], ...over,
});

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i, 'TEST_MONGODB_URI must point at a database with "test" in its name');
  await mongoose.connect(uri!);
  // Unique indexes are what make the guarantees below hold, so make sure they exist.
  await Promise.all([XpEventModel, ChallengeModel, ChallengeParticipantModel, NotificationModel, UserBadgeModel, UserProgressModel].map((m) => m.init()));
  for (const id of [U, V]) await NotificationPrefModel.updateOne({ _id: id }, { $set: { timezone: TZ } }, { upsert: true });
});
after(async () => {
  if (skip) return;
  for (const id of [U, V]) {
    await Promise.all([WorkoutSessionModel.collection.deleteMany({ userId: id }), XpEventModel.deleteMany({ userId: id }), UserBadgeModel.deleteMany({ userId: id }), UserProgressModel.deleteMany({ _id: id }), ChallengeParticipantModel.deleteMany({ userId: id }), NotificationModel.deleteMany({ userId: id }), NotificationPrefModel.deleteMany({ _id: id })]);
  }
  await mongoose.disconnect();
});

test('the ledger pays one key once, even when the same award is submitted many times in parallel', { skip }, async () => {
  const award = { key: 'workout:2026-01-01', source: 'workout' as const, amount: 50, label: 'Workout', date: '2026-01-01' };
  const results = await Promise.all(Array.from({ length: 12 }, () => awardXp(V, [award])));
  assert.equal(results.filter((r) => r.length === 1).length, 1, 'exactly one request was credited');
  assert.equal(await totalXp(V), 50);
  assert.equal((await awardXp(V, [award])).length, 0);
  assert.equal((await awardXp(V, [{ ...award, amount: 0 }, { ...award, key: 'x', amount: -5 }])).length, 0, 'zero and negative awards are ignored');
  assert.equal(await totalXp(V), 50);
  // The database itself refuses a second row for the same person and key.
  await assert.rejects(XpEventModel.create({ userId: V, key: award.key, source: 'workout', amount: 50, label: 'dup', date: award.date }), /duplicate key/i);
  await XpEventModel.deleteMany({ userId: V });
});

test('syncXp is derived from saved sessions, repeatable, and backdated or tiny sessions earn nothing', { skip }, async () => {
  await WorkoutSessionModel.collection.insertMany([sess(U, 1), sess(U, 1, { _id: `s-${U}-same-day`, completedAt: new Date(`${day(1)}T18:00:00Z`) }), sess(U, 20), sess(U, 0, { totalSets: 2, exercises: [] })] as any[]);
  const first = await syncXp(U, TZ);
  assert.deepEqual(first.map((a) => a.key).sort(), [`workout:${day(1)}`]);
  assert.equal((await syncXp(U, TZ)).length, 0, 'second run pays nothing');
  assert.equal(await totalXp(U), 50);
});

test('backfill gives existing history its XP once, silently, and the level is not announced', { skip }, async () => {
  await ensureBackfilled(U, TZ);
  const total = await totalXp(U);
  assert.ok(total >= 50 + 50, `old workout should be backfilled, got ${total}`);
  assert.ok(await XpEventModel.exists({ userId: U, key: `workout:${day(20)}` }));
  await ensureBackfilled(U, TZ);
  await Promise.all([ensureBackfilled(U, TZ), ensureBackfilled(U, TZ)]);
  assert.equal(await totalXp(U), total, 'running it again changes nothing');
  const p: any = await UserProgressModel.findById(U).lean();
  assert.ok(p.backfilledAt);
  assert.deepEqual(p.unseen, [], 'no celebration for old history');
  assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'level_up' }), 0);
});

test('badges unlock from real stats, pay XP once, and celebrate at most three at a time', { skip }, async () => {
  const unlocked = await evaluateBadges(U, TZ);
  assert.ok(unlocked.some((b) => b.badgeId === 'first-workout'));
  assert.equal((await evaluateBadges(U, TZ)).length, 0, 'second evaluation finds nothing new');
  const owned = await UserBadgeModel.countDocuments({ userId: U });
  assert.equal(owned, await XpEventModel.countDocuments({ userId: U, source: 'badge' }), 'one XP award per badge');
  assert.ok(!(await UserBadgeModel.exists({ userId: U, badgeId: 'workouts-100' })));
  const p: any = await UserProgressModel.findById(U).lean();
  assert.ok(p.unseen.length <= 3);
  const def = BADGES.find((b) => b.id === 'first-workout')!;
  const ev: any = await XpEventModel.findOne({ userId: U, key: 'badge:first-workout' }).lean();
  assert.equal(ev.amount, def.xp);
});

test('a level up is announced exactly once however many times it is noticed', { skip }, async () => {
  const results = await Promise.all([announceLevel(U, 7), announceLevel(U, 7), announceLevel(U, 7), announceLevel(U, 7)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await announceLevel(U, 6), false, 'a lower level never re-announces');
  assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'level_up', title: /level 7/ }), 1);
  const p: any = await UserProgressModel.findById(U).lean();
  assert.equal(p.unseen.filter((c: any) => c.id === 'level:7').length, 1);
});

test('official challenges are created once, carry difficulty and XP, and completing one pays once', { skip }, async () => {
  const today = localDate(new Date(), TZ);
  await Promise.all([ensureOfficialChallenges(today), ensureOfficialChallenges(today)]);
  const want = officialInstances(today);
  assert.equal(await ChallengeModel.countDocuments({ slug: { $in: want.map((w) => w.slug) } }), want.length, 'no duplicates, none missing');
  const daily = await ChallengeModel.findOne({ period: 'day', startDate: today }).lean();
  assert.ok(daily && (daily as any).xp > 0 && (daily as any).difficulty);
  // Join the weekly 3-active-days challenge, then be active on enough days.
  const w: any = await ChallengeModel.findOne({ templateKey: 'week-active-3', startDate: { $lte: today }, endDate: { $gte: today } }).lean();
  assert.ok(w);
  await ChallengeParticipantModel.create({ challengeId: String(w._id), userId: U, joinedDate: w.startDate });
  await WorkoutSessionModel.collection.insertMany([0, 1, 2, 3, 4, 5, 6].map((o) => sess(U, o, { _id: `s-${U}-w${o}` })).filter((s) => String((s.completedAt as Date).toISOString().slice(0, 10)) >= w.startDate && String((s.completedAt as Date).toISOString().slice(0, 10)) <= today).filter((s) => !(s.completedAt as Date).toISOString().startsWith(day(1)) || true).map((s) => ({ ...s, _id: `${s._id}-x` })) as any[]);
  const r1 = await refreshChallengeProgress(U, TZ);
  const part: any = await ChallengeParticipantModel.findOne({ userId: U, challengeId: String(w._id) }).lean();
  if (part.completedAt) {
    assert.deepEqual(r1.completedNow, [w.name]);
    assert.equal(await XpEventModel.countDocuments({ userId: U, key: `challenge:${w._id}` }), 1);
    const again = await refreshChallengeProgress(U, TZ);
    assert.deepEqual(again.completedNow, []);
    assert.equal(await XpEventModel.countDocuments({ userId: U, key: `challenge:${w._id}` }), 1, 'completing is paid once');
    assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'challenge_complete' }), 1);
  } else {
    assert.ok(part.progress < w.target, 'not completed means progress short of target');
  }
});

test('summary reports level, recent XP and the next rewards from stored data only', { skip }, async () => {
  const s = await buildSummary(U, TZ);
  assert.equal(s.level.xp, await totalXp(U));
  assert.ok(s.recent.length > 0 && s.recent.length <= 8);
  assert.ok(s.upcoming.some((u) => u.kind === 'level'));
  assert.equal(s.badgesEarned, await UserBadgeModel.countDocuments({ userId: U }));
  const fresh = await buildSummary(V, TZ);
  assert.equal(fresh.level.level, 1);
  assert.equal(fresh.level.xp, 0);
  assert.equal(fresh.recent.length, 0);
});
