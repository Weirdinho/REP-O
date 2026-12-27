/** Runs against a real MongoDB; skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { RecognitionCacheModel, RecognitionUsageModel } from '../models/index.ts';
import { dailyLimit, recogniseMeal, recognisePackage, refundAllowance, sniffImage, takeAllowance } from './recognition.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const tag = Math.random().toString(36).slice(2, 8);
before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
});
after(async () => { if (!skip) await mongoose.disconnect(); });

const jpeg = (seed: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(seed.padEnd(200, 'x'))]).toString('base64');

test('image type is checked from the bytes, not the claim', { skip }, () => {
  assert.equal(sniffImage(jpeg('a')), 'image/jpeg');
  assert.equal(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]).toString('base64')), 'image/png');
  assert.equal(sniffImage(Buffer.from('RIFF1234WEBPVP8 ').toString('base64')), 'image/webp');
  assert.equal(sniffImage(Buffer.from('<svg onload=alert(1)>').toString('base64')), null);
  assert.equal(sniffImage(Buffer.from('GIF89a......').toString('base64')), null);
});

test('the same package photo is analysed once; the cached record holds text only', { skip }, async () => {
  let calls = 0;
  const vision = async () => { calls++; return { legible: true, name: 'Test Crackers', brand: 'TestCo', basis: 'per100g', kcal: 430, proteinG: 9, carbsG: 71, fatG: 11.5, sugarG: 3 }; };
  const img = jpeg(`pkg-${tag}`);
  const first = await recognisePackage(img, 'image/jpeg', vision as never);
  const second = await recognisePackage(img, 'image/jpeg', vision as never);
  assert.equal(calls, 1);
  assert.equal(first.fromCache, false);
  assert.equal(second.fromCache, true);
  assert.equal(first.result.draft?.source, 'label');
  assert.equal(first.result.draft?.provenance, 'label');
  assert.equal(first.result.draft?.per100g.kcal, 430);
  const stored = JSON.stringify(await RecognitionCacheModel.find().lean());
  assert.ok(!stored.includes(img.slice(10, 80)), 'the image itself is never stored');
});

test('a label that gives only per-serving values without a serving weight is not turned into per-100 g numbers', { skip }, async () => {
  const vision = async () => ({ legible: true, name: `Mystery ${tag}`, basis: 'perServing', kcal: 120, proteinG: 3, carbsG: 20, fatG: 3 });
  const r = await recognisePackage(jpeg(`ps-${tag}`), 'image/jpeg', vision as never);
  assert.equal(r.result.label.needsCheck, true);
  assert.equal(r.result.draft?.quality, 'insufficient');
});

test('meal photo: Nigerian dish is grounded in the local table and carries the approximation notice', { skip }, async () => {
  const vision = async () => ({ isFood: true, items: [{ name: 'Jollof rice', estimatedGrams: 300, confidence: 'high' }, { name: 'Fried plantain', estimatedGrams: 80, confidence: 'medium' }] });
  const r = await recogniseMeal(jpeg(`meal-${tag}`), 'image/jpeg', vision as never);
  assert.equal(r.result.items.length, 2);
  assert.equal(r.result.items[0].basis, 'database');
  assert.ok((r.result.items[0].totals?.kcal ?? 0) > 100);
  assert.match(r.result.disclaimer, /approximations/);
});

test('daily allowance counts, stops at the limit and refunds', { skip }, async () => {
  const uid = `usr-rec-${tag}`;
  const day = '2099-01-01';
  const limit = dailyLimit(false);
  const results = [];
  for (let i = 0; i < limit + 1; i++) results.push((await takeAllowance(uid, false, day)).ok);
  assert.deepEqual(results, [...Array(limit).fill(true), false]);
  await refundAllowance(uid, day); // the refused attempt was counted; refunding returns it
  assert.equal((await takeAllowance(uid, false, day)).ok, false, 'still at the limit after the refund');
  assert.equal((await takeAllowance(uid, true, day)).limit, dailyLimit(true));
  await RecognitionUsageModel.deleteMany({ userId: uid });
});
