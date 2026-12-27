import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWeeklyDigest, hasDigestContent } from './weeklyDigest.ts';
import type { WeekStats } from './weeklyDigest.ts';

const stats = (over: Partial<WeekStats> = {}): WeekStats => ({ name: 'Ada', weekStart: '2026-12-21', weekEnd: '2026-12-27', workouts: 3, totalSets: 30, volumeKg: 12345.6, cardioSessions: 1, cardioKm: 5.04, activeDays: 4, prNames: ['Squat'], plannedDays: ['Mon', 'Wed'], ...over });
const links = { unsubscribeUrl: 'https://x.test/u?token=abc', appUrl: 'https://x.test' };

test('digest reports only real numbers and always carries an unsubscribe link', () => {
  const { subject, body } = buildWeeklyDigest(stats(), links);
  assert.equal(subject, 'Your REPWISE week: 4 sessions logged');
  assert.match(body, /Hi Ada,/);
  assert.match(body, /21 Dec to 27 Dec/);
  assert.match(body, /3 \(30 sets, 12,346 kg total volume\)/);
  assert.match(body, /Cardio sessions: 1 \(5\.0 km\)/);
  assert.match(body, /Active days: 4 of 7/);
  assert.match(body, /On your schedule this week: Mon, Wed\./);
  assert.match(body, /Stop these emails: https:\/\/x\.test\/u\?token=abc/);
});

test('sections with nothing to say are left out, and the wording is neutral', () => {
  const { body } = buildWeeklyDigest(stats({ cardioSessions: 0, cardioKm: 0, prNames: [], plannedDays: [], name: '' }), links);
  assert.doesNotMatch(body, /Cardio|personal|schedule/i);
  assert.match(body, /^Hi,/);
  assert.doesNotMatch(body, /miss|behind|only|!|streak/i);
  const many = buildWeeklyDigest(stats({ prNames: ['A', 'B', 'C', 'D', 'E'] }), links).body;
  assert.match(many, /records: A, B, C and 2 more/);
});

test('a week without any training produces no digest', () => {
  assert.equal(hasDigestContent(stats({ workouts: 0, cardioSessions: 0 })), false);
  assert.equal(hasDigestContent(stats({ workouts: 0, cardioSessions: 1 })), true);
});
