import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summariseFeedback } from './feedback.ts';
import { buildWeeklyReview, reviewToText } from './weeklyReview.ts';
import type { ReviewInput } from './weeklyReview.ts';

const base = (over: Partial<ReviewInput> = {}): ReviewInput => ({
  weekStart: '2026-12-21', weekEnd: '2026-12-27', today: '2026-12-28', targetDays: 3, targetMuscles: ['Chest', 'Back'],
  sessions: [
    { date: '2026-12-21', totalSets: 12, totalVolumeKg: 4000, prNames: ['Bench Press'] },
    { date: '2026-12-23', totalSets: 14, totalVolumeKg: 5000, prNames: [] },
    { date: '2026-12-25', totalSets: 10, totalVolumeKg: 3000, prNames: [] },
  ],
  previousSessions: [{ date: '2026-12-15', totalSets: 30, totalVolumeKg: 10000, prNames: [] }],
  cardio: [], hardSets: [{ muscle: 'Chest', hardSets: 12 }, { muscle: 'Back', hardSets: 10 }],
  feedback: summariseFeedback([]), checkIns: [], progression: { ready: 0, stalled: 0, deload: 0 }, ...over,
});

test('a good, complete week: facts only, no nagging', () => {
  const r = buildWeeklyReview(base());
  assert.equal(r.complete, true);
  assert.equal(r.consistency.metTarget, true);
  assert.equal(r.volume.sets, 36);
  assert.equal(r.volume.setsChangePct, 20);
  assert.deepEqual(r.personalRecords, ['Bench Press']);
  assert.equal(r.focus.length, 0);
  assert.match(r.highlights.join(' '), /3 days against a plan of 3/);
  assert.match(r.highlights.join(' '), /rose 20%/);
});

test('missing the plan is stated neutrally with a practical next step', () => {
  const r = buildWeeklyReview(base({ sessions: base().sessions.slice(0, 1) }));
  const f = r.focus.find((x) => x.id === 'consistency')!;
  assert.match(f.text, /1 of 3 planned days/);
  assert.doesNotMatch(f.text, /fail|lazy|behind|disappoint|miss(ed)? out/i);
});

test('a week with nothing logged has no judgement and no focus items', () => {
  const r = buildWeeklyReview(base({ sessions: [], hardSets: [], previousSessions: [] }));
  assert.equal(r.hasData, false);
  assert.equal(r.focus.length, 0);
  assert.match(r.dataNotes.join(' '), /Nothing was logged/);
});

test('hard-feeling sessions suggest holding steady; easy ones point to progression only when a lift is ready', () => {
  const hard = buildWeeklyReview(base({ feedback: summariseFeedback([{ effort: 5, painAreas: [] }, { effort: 4, painAreas: [] }, { effort: 5, painAreas: [] }]) }));
  assert.ok(hard.focus.some((f) => f.id === 'effort_high'));
  const easyNoRecs = buildWeeklyReview(base({ feedback: summariseFeedback([{ effort: 2, painAreas: [] }, { effort: 1, painAreas: [] }]) }));
  assert.ok(!easyNoRecs.focus.some((f) => f.id === 'effort_low'), 'no claim about progressing when nothing is ready');
  const easy = buildWeeklyReview(base({ feedback: summariseFeedback([{ effort: 2, painAreas: [] }, { effort: 1, painAreas: [] }]), progression: { ready: 2, stalled: 0, deload: 0 } }));
  assert.match(easy.focus.find((f) => f.id === 'effort_low')!.text, /2 lifts are ready/);
  const oneRating = buildWeeklyReview(base({ feedback: summariseFeedback([{ effort: 5, painAreas: [] }]) }));
  assert.ok(!oneRating.focus.some((f) => f.id === 'effort_high'), 'one rating is not a pattern');
});

test('pain is reported without diagnosing, with a referral line', () => {
  const r = buildWeeklyReview(base({ feedback: summariseFeedback([{ effort: 3, painAreas: ['Knee'] }, { effort: 3, painAreas: ['Knee', 'Lower back'] }]) }));
  const f = r.focus.find((x) => x.id === 'pain')!;
  assert.match(f.text, /knee, lower back/);
  assert.match(f.text, /qualified professional/);
  assert.doesNotMatch(f.text, /injur|tear|strain|diagnos/i);
});

test('low and high weekly volume are flagged only for sensible muscles', () => {
  const r = buildWeeklyReview(base({ hardSets: [{ muscle: 'Chest', hardSets: 4 }, { muscle: 'Quadriceps', hardSets: 3 }, { muscle: 'Back', hardSets: 26 }] }));
  const status = Object.fromEntries(r.muscles.map((m) => [m.muscle, m.status]));
  assert.equal(status.Chest, 'low'); // targeted and under 6
  assert.equal(status.Quadriceps, 'on_track'); // not a target muscle: not flagged
  assert.equal(status.Back, 'high');
  assert.ok(r.focus.some((f) => f.id === 'low_volume' && /Chest \(4\)/.test(f.text) && !/Quadriceps/.test(f.text)));
  assert.ok(r.focus.some((f) => f.id === 'high_volume'));
});

test('a targeted muscle with no sets at all is shown as low, not hidden', () => {
  const r = buildWeeklyReview(base({ hardSets: [{ muscle: 'Chest', hardSets: 12 }] }));
  assert.deepEqual(r.muscles.find((m) => m.muscle === 'Back'), { muscle: 'Back', hardSets: 0, status: 'low' });
});

test('big volume jumps and tight recovery are called out; at most 4 focus items', () => {
  const r = buildWeeklyReview(base({
    previousSessions: [{ date: '2026-12-15', totalSets: 20, totalVolumeKg: 8000, prNames: [] }],
    checkIns: [{ fatigue: 5, severeSoreness: 1 }, { fatigue: 4, severeSoreness: 1 }],
    feedback: summariseFeedback([{ effort: 5, painAreas: ['Hip'] }, { effort: 5, painAreas: [] }]),
    progression: { ready: 3, stalled: 1, deload: 1 }, hardSets: [{ muscle: 'Chest', hardSets: 30 }],
  }));
  assert.ok(r.focus.length <= 4);
  assert.ok(r.focus.some((f) => f.id === 'pain'));
  assert.ok(r.focus.some((f) => f.id === 'effort_high'));
  assert.ok(r.focus.some((f) => f.id === 'recovery'));
});

test('an in-progress week says so and the text version only carries numbers from the review', () => {
  const r = buildWeeklyReview(base({ today: '2026-12-24' }));
  assert.equal(r.complete, false);
  assert.match(r.dataNotes.join(' '), /still in progress/);
  const t = reviewToText(r);
  assert.match(t, /Workouts 3 of 3 planned/);
  assert.match(t, /Sets 36 \(previous week 30\)/);
});
