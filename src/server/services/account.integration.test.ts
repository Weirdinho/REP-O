/**
 * Runs against a real MongoDB. Skipped unless TEST_MONGODB_URI is set (CI provides one).
 * The database name must contain "test": the suite refuses to touch anything else.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountDeletionModel, ChallengeModel, ChallengeParticipantModel, FriendModel, PaymentModel, UserModel, WorkoutSessionModel } from '../models/index.ts';
import { USER_DATA, buildCsv, buildUserExport, deleteAccount, resumePendingDeletions } from './account.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const tag = Math.random().toString(36).slice(2, 8);
const A = `usr-a${tag}`;
const B = `usr-b${tag}`;

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i, 'TEST_MONGODB_URI must point at a database with "test" in its name');
  await mongoose.connect(uri!);
  for (const [id, name] of [[A, 'Alice A'], [B, 'Bob B']] as const) {
    await UserModel.create({ _id: id, name, email: `${id}@example.test`, profile: { name } });
    for (const c of USER_DATA) {
      if (c.ownerField === '_id') await c.model.collection.insertOne({ _id: id } as any);
      else await c.model.collection.insertOne({ _id: `${c.key}-${id}`, userId: id, ...(c.key === 'pushDevices' ? { token: `ExponentPushToken[fixture-${id}]` } : {}), ...(c.key === 'pushDeliveries' ? { notificationId: `ntf-fixture-${id}` } : {}), ...(c.key === 'shareLinks' ? { tokenHash: `hash-fixture-${id}`, sessionId: `s-${id}` } : {}), ...(c.key === 'programmes' ? { status: 'ended' } : {}) } as any); // unique-indexed fields need distinct values
    }
    await PaymentModel.create({ userId: id, userName: name, provider: 'paystack', reference: `ref-${id}`, amount: 9500, currency: 'NGN', interval: 'monthly', status: 'succeeded', planLabel: 'Pro monthly' });
  }
  await FriendModel.collection.insertOne({ _id: `fr-ba-${tag}`, userId: B, friendId: A } as any);
  await ChallengeModel.collection.insertMany([
    { _id: `chal-shared-${tag}`, name: 'Shared', kind: 'custom', createdBy: A, participantCount: 2, invitedUserIds: [A] },
    { _id: `chal-solo-${tag}`, name: 'Solo', kind: 'custom', createdBy: A, participantCount: 1, invitedUserIds: [] },
  ] as any);
  await ChallengeParticipantModel.collection.insertMany([
    { _id: `cp-a1-${tag}`, challengeId: `chal-shared-${tag}`, userId: A },
    { _id: `cp-b1-${tag}`, challengeId: `chal-shared-${tag}`, userId: B },
    { _id: `cp-a2-${tag}`, challengeId: `chal-solo-${tag}`, userId: A },
  ] as any);
});

after(async () => {
  if (skip) return;
  for (const c of USER_DATA) await c.model.collection.deleteMany({ $or: [{ userId: { $in: [A, B] } }, { _id: { $in: [A, B] } }] } as any);
  await UserModel.deleteMany({ _id: { $in: [A, B] } });
  await PaymentModel.deleteMany({ reference: { $in: [`ref-${A}`, `ref-${B}`] } });
  await ChallengeModel.deleteMany({ _id: { $in: [`chal-shared-${tag}`, `chal-solo-${tag}`] } });
  await FriendModel.deleteMany({ friendId: { $in: [A, B] } });
  await AccountDeletionModel.deleteMany({});
  await mongoose.disconnect();
});

test('export contains only the requester and no secrets', { skip }, async () => {
  const data = await buildUserExport(A);
  const json = JSON.stringify(data);
  assert.ok(json.includes(A));
  assert.ok(!json.includes(B), 'export leaked another user id');
  assert.ok(!json.includes('Bob B'));
  assert.ok(!/passwordHash|tokenVersion|codeHash/.test(json));
  assert.equal((data.account as any).email, `${A}@example.test`);
  assert.equal((data.payments as any[]).length, 1);
  assert.equal(data.friendsCount, 1);
  assert.ok(typeof data.workoutSessions !== 'undefined');
});

test('csv export is scoped to the requester', { skip }, async () => {
  await WorkoutSessionModel.collection.insertOne({ _id: `sess-csv-a-${tag}`, userId: A, title: '=EVIL()', durationSec: 60, completedAt: new Date(), exercises: [{ exerciseId: 'x', exerciseName: 'Bench', muscleGroup: 'Chest', sets: [{ setNumber: 1, reps: 5, weightKg: 50, completed: true }] }] } as any);
  await WorkoutSessionModel.collection.insertOne({ _id: `sess-csv-b-${tag}`, userId: B, title: 'Bob private', durationSec: 60, completedAt: new Date(), exercises: [{ exerciseId: 'x', exerciseName: 'Squat', muscleGroup: 'Quadriceps', sets: [{ setNumber: 1, reps: 5, weightKg: 90, completed: true }] }] } as any);
  const csv = await buildCsv(A, 'workouts');
  assert.ok(csv.includes('Bench'));
  assert.ok(!csv.includes('Bob private') && !csv.includes('Squat'));
  assert.ok(csv.includes("'=EVIL()"), 'formula must be neutralised');
});

test('deleting A removes all of A, keeps all of B', { skip }, async () => {
  const report = await deleteAccount(A);
  assert.equal(report.status, 'completed');
  assert.equal(await UserModel.countDocuments({ _id: A }), 0);
  for (const c of USER_DATA) assert.equal(await c.model.countDocuments({ [c.ownerField]: A }), 0, `${c.key} still has data for A`);
  for (const c of USER_DATA) assert.ok((await c.model.countDocuments({ [c.ownerField]: B })) >= 1, `${c.key} lost data for B`);
  assert.equal(await UserModel.countDocuments({ _id: B }), 1);
  assert.equal(await FriendModel.countDocuments({ friendId: A }), 0, "others' friend rows pointing at A are removed");

  const shared: any = await ChallengeModel.findById(`chal-shared-${tag}`).lean();
  assert.equal(shared.participantCount, 1);
  assert.deepEqual(shared.invitedUserIds, []);
  assert.equal(shared.createdBy, undefined);
  assert.equal(await ChallengeModel.countDocuments({ _id: `chal-solo-${tag}` }), 0);
  assert.equal(await ChallengeParticipantModel.countDocuments({ userId: B }), 2, 'B keeps all participations');
});

test('payments are anonymised and retained, not deleted', { skip }, async () => {
  const p: any = await PaymentModel.findOne({ reference: `ref-${A}` }).lean();
  assert.ok(p, 'payment record must remain');
  assert.notEqual(p.userId, A);
  assert.equal(p.userName, 'Deleted account');
  assert.ok(p.retainUntil > new Date());
  const b: any = await PaymentModel.findOne({ reference: `ref-${B}` }).lean();
  assert.equal(b.userId, B);
  assert.equal(b.userName, 'Bob B');
});

test('deletion record keeps no user id once completed', { skip }, async () => {
  const rec: any = await AccountDeletionModel.findOne({ subjectHash: { $exists: true } }).lean();
  assert.ok(rec);
  assert.equal(rec.status, 'completed');
  assert.equal(rec.userId, undefined);
  assert.ok(rec.expiresAt > new Date());
});

test('an interrupted deletion is finished on restart', { skip }, async () => {
  const C = `usr-c${tag}`;
  await UserModel.create({ _id: C, name: 'Cara', email: `${C}@example.test`, profile: { name: 'Cara' } });
  await WorkoutSessionModel.collection.insertOne({ _id: `sess-c-${tag}`, userId: C, title: 't', durationSec: 60, completedAt: new Date(), exercises: [] } as any);
  await AccountDeletionModel.create({ userId: C, status: 'processing' });
  assert.equal(await resumePendingDeletions(), 1);
  assert.equal(await UserModel.countDocuments({ _id: C }), 0);
  assert.equal(await WorkoutSessionModel.countDocuments({ userId: C }), 0);
  assert.equal(await resumePendingDeletions(), 0);
});
