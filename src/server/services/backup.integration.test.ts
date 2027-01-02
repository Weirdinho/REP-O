/** A backup counts only once it was brought back. Makes one from a real database, restores it into another and compares. Skipped unless TEST_MONGODB_URI is set. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountDeletionModel, ALL_MODELS, FoodEntryModel, UserModel, WorkoutSessionModel } from '../models/index.ts';
import { deleteAccount, resumePendingDeletions } from './account.ts';
import { checkBackup, expired, keyFrom, nameFor, restoreBackup, writeBackup } from './backup.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri, tag = Math.random().toString(36).slice(2, 8), key = crypto.randomBytes(32);
const from = `repwise_test_bk_${tag}`, to = `${from}_restored`, folder = fs.mkdtempSync(path.join(os.tmpdir(), 'repwise-bk-')), file = path.join(folder, nameFor());
const client = () => mongoose.connection.getClient() as unknown as mongoose.mongo.MongoClient;
before(async () => {
  if (skip) return;
  await mongoose.connect(uri!, { dbName: from });
  await Promise.all(ALL_MODELS.map((m) => m.init()));
  for (const n of ['stays', 'leaves']) {
    await UserModel.create({ _id: `usr-${n}`, name: n, email: `${n}@example.com`, passwordHash: '$scrypt$x', profile: { name: n } });
    await FoodEntryModel.insertMany(Array.from({ length: 700 }, (_, i) => ({ userId: `usr-${n}`, date: '2026-12-01', meal: 'lunch', name: `Rice ${i} "é" 🍚`, servingLabel: '100 g', servingGrams: 100, quantity: 1, grams: 100, kcal: 130.5, proteinG: 2.7, carbsG: 28, fatG: 0.3 })));
    await WorkoutSessionModel.create({ userId: `usr-${n}`, title: 'Push', durationSec: 600, exercises: [], completedAt: new Date('2026-12-01T10:00:00.123Z') });
  }
  await mongoose.connection.collection('ratelimits').insertOne({ count: 1 });
});
after(async () => {
  if (!skip) { await client().db(from).dropDatabase(); await client().db(to).dropDatabase(); await mongoose.disconnect(); }
  for (const f of fs.readdirSync(folder)) fs.unlinkSync(path.join(folder, f));
  fs.rmdirSync(folder);
});

test('everything comes back exactly as it was, with its rules', { skip }, async () => {
  const a = client().db(from), b = client().db(to), made = await writeBackup(a, file, key);
  assert.ok(made.documents >= 1404);
  assert.deepEqual(fs.readdirSync(folder), [path.basename(file)], 'nothing half-written is left');
  const r = await restoreBackup(file, key, b);
  assert.equal(r.documents, made.documents);
  for (const name of Object.keys(made.collections)) {
    const all = (d: mongoose.mongo.Db) => d.collection(name).find().sort({ _id: 1 }).toArray();
    assert.deepEqual(await all(b), await all(a), name);
  }
  assert.ok((await b.collection('workoutsessions').findOne())!.completedAt instanceof Date, 'dates are dates, not text');
  await assert.rejects(b.collection('users').insertOne({ email: 'stays@example.com' } as any), /duplicate key/, 'an address is still unique');
  assert.equal(await b.collection('ratelimits').countDocuments(), 0);
});
test('the file shows nothing without the key, and a changed one is refused', { skip }, async () => {
  const raw = fs.readFileSync(file);
  for (const s of ['stays@example.com', 'scrypt', 'Rice', 'users']) assert.ok(!raw.includes(Buffer.from(s)), s);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0, 'only its owner can read it');
  await assert.rejects(checkBackup(file, crypto.randomBytes(32)), /key is not the right one/);
  const bad = path.join(folder, 'bad.rwb');
  for (const change of [(b: Buffer) => { b[b.length >> 1] ^= 1; return b; }, (b: Buffer) => b.subarray(0, b.length - 1000), (b: Buffer) => { b[6] ^= 1; return b; }]) { fs.writeFileSync(bad, change(Buffer.from(raw))); await assert.rejects(checkBackup(bad, key), /cannot be read/); }
  fs.writeFileSync(bad, 'hello'); await assert.rejects(checkBackup(bad, key), /not a REPWISE backup/);
});
test('it never writes over a database that has something in it', { skip }, async () => {
  await assert.rejects(restoreBackup(file, key, client().db(from)), /is not empty/);
});
test('somebody who deleted their account after the backup does not come back', { skip }, async () => {
  await deleteAccount('usr-leaves');
  const hashes = new Set((await AccountDeletionModel.find({ subjectHash: { $type: 'string' } }).lean()).map((d) => String(d.subjectHash)));
  const b = client().db(to); await b.dropDatabase();
  assert.equal((await restoreBackup(file, key, b, hashes)).forgotten, 1);
  await mongoose.disconnect(); await mongoose.connect(uri!, { dbName: to }); // what the server does when it starts on the restored database
  await Promise.all(ALL_MODELS.map((m) => m.init()));
  assert.equal(await resumePendingDeletions(), 1);
  assert.equal(await UserModel.countDocuments({ _id: 'usr-leaves' }), 0);
  assert.equal(await FoodEntryModel.countDocuments({ userId: 'usr-leaves' }), 0);
  assert.equal(await FoodEntryModel.countDocuments({ userId: 'usr-stays' }), 700);
});
test('copies are kept for seven days and four weeks; other files are left alone', () => {
  const names = Array.from({ length: 60 }, (_, i) => nameFor(new Date(Date.UTC(2026, 11, 31, 3) - i * 86_400_000))), gone = expired([...names, 'photo.jpg', 'repwise-notes.txt']), kept = names.filter((n) => !gone.includes(n));
  assert.ok(kept.length >= 9 && kept.length <= 11, String(kept.length));
  assert.deepEqual(kept.slice(0, 7), names.slice(0, 7));
  assert.ok(!gone.some((g) => /photo|notes/.test(g)));
  assert.deepEqual(expired([names[40]]), [], 'the only copy is never removed');
});
test('a key that is too short is refused', () => { for (const k of [undefined, '', 'secret', Buffer.alloc(16).toString('base64')]) assert.throws(() => keyFrom(k), /32 random bytes/); assert.equal(keyFrom(key.toString('base64')).length, 32); });
