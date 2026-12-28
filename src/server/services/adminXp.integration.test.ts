/** Admin XP ledger: append-only rows, audited adjustments, reversals, filters. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { AdminAuditModel, UserModel, XpEventModel } from '../models/index.ts';
import { adjustXp, listAudit, listLedger, reverseXp, suspicious, userProgression } from './adminXp.ts';
import { awardXp, totalXp } from './gamification.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const U = `usr-ax${Math.random().toString(36).slice(2, 7)}`;
const W = `usr-aw${Math.random().toString(36).slice(2, 7)}`;
const admin = { role: 'admin' as const, ip: '127.0.0.1' };
const base = { operator: 'Test Admin', confirm: true };
let rid = 0;
const req = () => `req-${Date.now()}-${rid++}-abcdefgh`;

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await Promise.all([XpEventModel.init(), AdminAuditModel.init()]);
  await UserModel.collection.insertMany([{ _id: U as any, name: 'Ada Admin Target', email: `${U}@example.test` }, { _id: W as any, name: 'Wale Other', email: `${W}@example.test` }]);
  await awardXp(U, [{ key: 'workout:2026-02-01', source: 'workout', amount: 50, label: 'Workout', date: '2026-02-01' }, { key: 'nutrition:2026-02-01', source: 'nutrition', amount: 10, label: 'Nutrition', date: '2026-02-01' }]);
});
after(async () => {
  if (skip) return;
  await Promise.all([XpEventModel.deleteMany({ userId: { $in: [U, W] } }), AdminAuditModel.deleteMany({ userId: { $in: [U, W] } }), UserModel.collection.deleteMany({ _id: { $in: [U, W] } as any })]);
  await mongoose.disconnect();
});

test('ledger rows cannot be edited or removed one at a time', { skip }, async () => {
  const row: any = await XpEventModel.findOne({ userId: U, key: 'workout:2026-02-01' });
  row.amount = 1999;
  await assert.rejects(row.save(), /append-only/);
  await assert.rejects(Promise.resolve().then(() => XpEventModel.updateOne({ _id: row._id }, { $set: { amount: 1 } })), /append-only/);
  await assert.rejects(Promise.resolve().then(() => XpEventModel.findOneAndUpdate({ _id: row._id }, { $set: { amount: 1 } })), /append-only/);
  await assert.rejects(Promise.resolve().then(() => XpEventModel.deleteOne({ _id: row._id })), /append-only/);
  assert.equal(await totalXp(U), 60);
});

test('an adjustment needs full admin, a reason, a name and a confirmation, and is audited', { skip }, async () => {
  await assert.rejects(adjustXp({ userId: U, amount: 20, reason: 'Lost workout after outage', requestId: req(), ...base }, { role: 'content_manager' }), /full administrators/);
  await assert.rejects(adjustXp({ userId: U, amount: 20, reason: 'short', requestId: req(), ...base }, admin), /reason/);
  await assert.rejects(adjustXp({ userId: U, amount: 20, reason: 'Lost workout after outage', requestId: req(), ...base, operator: '' }, admin), /name/);
  await assert.rejects(adjustXp({ userId: U, amount: 20, reason: 'Lost workout after outage', requestId: req(), ...base, confirm: false }, admin), /Confirm/);
  await assert.rejects(adjustXp({ userId: U, amount: 20, reason: 'Lost workout after outage', requestId: 'x', ...base }, admin), /request id/);
  await assert.rejects(adjustXp({ userId: U, amount: 5000, reason: 'Way too much for one go', requestId: req(), ...base }, admin), /at most/);
  await assert.rejects(adjustXp({ userId: U, amount: 0, reason: 'Nothing to change here', requestId: req(), ...base }, admin), /whole number/);
  assert.equal(await totalXp(U), 60, 'rejected requests changed nothing');

  const id = req();
  const r = await adjustXp({ userId: U, amount: 25, reason: 'Lost workout after outage', requestId: id, ...base }, admin);
  assert.equal(r.duplicate, false);
  assert.equal(r.totalBefore, 60);
  assert.equal(r.totalAfter, 85);
  assert.equal(r.entry?.type, 'adjustment');
  assert.equal(r.entry?.operator, 'Test Admin');
  const again = await adjustXp({ userId: U, amount: 25, reason: 'Lost workout after outage', requestId: id, ...base }, admin);
  assert.equal(again.duplicate, true, 'the same request id never applies twice');
  assert.equal(await totalXp(U), 85);
  const audit = await listAudit({ userId: U });
  assert.equal(audit.total, 1);
  assert.equal(audit.rows[0].totalAfter, 85);
  await assert.rejects(AdminAuditModel.updateOne({ userId: U }, { $set: { reason: 'edited' } }), /append-only/);
});

test('cannot go below zero, and the daily limit stops runaway adjustments', { skip }, async () => {
  await assert.rejects(adjustXp({ userId: U, amount: -500, reason: 'Removing far more than they have', requestId: req(), ...base }, admin), /below 0/);
  await adjustXp({ userId: U, amount: -10, reason: 'Correcting a double credit', requestId: req(), ...base }, admin);
  await adjustXp({ userId: U, amount: 5, reason: 'Small goodwill credit applied', requestId: req(), ...base }, admin);
  await assert.rejects(adjustXp({ userId: U, amount: 5, reason: 'A fourth change in one day', requestId: req(), ...base }, admin), /already has 3/);
  assert.equal(await totalXp(U), 80);
});

test('a reversal adds an opposite row, leaves the original alone, and works once', { skip }, async () => {
  const orig: any = await XpEventModel.findOne({ userId: U, key: 'nutrition:2026-02-01' }).lean();
  await assert.rejects(reverseXp(String(orig._id), { reason: 'x', operator: 'Test Admin', confirm: true }, admin), /reason/);
  const r = await reverseXp(String(orig._id), { reason: 'Logged food was not real', operator: 'Test Admin', confirm: true }, admin);
  assert.equal(r.entry.type, 'reversal');
  assert.equal(r.entry.amount, -10);
  const after: any = await XpEventModel.findById(orig._id).lean();
  assert.equal(after.amount, 10, 'the original row is untouched');
  assert.equal(await totalXp(U), 70);
  await assert.rejects(reverseXp(String(orig._id), { reason: 'Trying a second time', operator: 'Test Admin', confirm: true }, admin), /already been reversed/);
  await assert.rejects(reverseXp(r.entry.id, { reason: 'Reversing the reversal', operator: 'Test Admin', confirm: true }, admin), /cannot itself/);
  const list = await listLedger({ userId: U, limit: 50 });
  assert.equal(list.rows.find((x) => x.id === String(orig._id))?.status, 'reversed');
  assert.ok(list.rows.find((x) => x.id === String(orig._id))?.flags.includes('reversed'));
});

test('filters, search and pagination', { skip }, async () => {
  assert.equal((await listLedger({ q: 'Ada Admin' })).rows.every((r) => r.userId === U), true);
  assert.equal((await listLedger({ q: 'nobody-matches-this' })).total, 0);
  assert.equal((await listLedger({ q: `${W}@example.test` })).total, 0);
  const adj = await listLedger({ userId: U, type: 'adjustment' });
  assert.ok(adj.rows.length >= 3 && adj.rows.every((r) => r.type === 'adjustment'));
  const rev = await listLedger({ userId: U, type: 'reversal' });
  assert.equal(rev.rows.length, 1);
  const awards = await listLedger({ userId: U, type: 'award' });
  assert.ok(awards.rows.every((r) => r.type === 'award'));
  assert.equal((await listLedger({ userId: U, source: 'workout' })).total, 1);
  assert.equal((await listLedger({ userId: U, from: '2026-02-02' })).rows.filter((r) => r.date < '2026-02-02').length, 0);
  const p1 = await listLedger({ userId: U, limit: 2, page: 1 });
  const p2 = await listLedger({ userId: U, limit: 2, page: 2 });
  assert.equal(p1.rows.length, 2);
  assert.notEqual(p1.rows[0].id, p2.rows[0].id);
  assert.ok(p1.pages >= 3);
});

test('progression view and the suspicious list', { skip }, async () => {
  const p = await userProgression(U);
  assert.equal(p.totalXp, 70);
  assert.ok(p.adjustments.length >= 3);
  await assert.rejects(userProgression('usr-nope'), /not found/);
  // A day with a very large amount of earned XP, and a repeat adjustment pattern, show up for review.
  await awardXp(W, [{ key: 'workout:2026-03-01', source: 'workout', amount: 200, label: 'Workout', date: '2026-03-01' }, { key: 'cardio:2026-03-01', source: 'cardio', amount: 150, label: 'Cardio', date: '2026-03-01' }]);
  const s = await suspicious();
  assert.ok(s.highDays.some((h) => h.userId === W && h.xp === 350));
  assert.ok(s.repeatAdjustments.some((h) => h.userId === U));
  const flagged = await listLedger({ userId: W, flagged: '1' });
  assert.ok(flagged.rows.every((r) => r.flags.includes('high-day')) && flagged.rows.length === 2);
});
