import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { buildCalendar, buildConsistency, buildMilestones, type ActivityRow } from './consistency.ts';
import { pickInsightNote, type InsightNoteInput } from './insightNotes.ts';
import { normalizeWorkoutPrefs, plannedRest } from './preferences.ts';
import { missedSessionsEstimate, recommendProgression } from './progressionEngine.ts';
import { nextMilestone } from './strengthTrends.ts';
import { addDays } from './tz.ts';
import { emptyBarKg, fromLen, fromW, height, heightInput, localizeResponse, nudgeW, parseHeight, planW, setUnits, toLen, toW, vol, weightTextIn, wt, wtDelta } from './units.ts';

afterEach(() => setUnits(null));
const row = (date: string, o: Partial<ActivityRow> = {}): ActivityRow => ({ date, workouts: 1, cardio: 0, mobility: 0, minutes: 45, volumeKg: 1000, records: 0, ...o });

test('every whole and half pound survives being stored in kilograms', () => {
  setUnits({ weight: 'lb', length: 'in' });
  for (let lb = 1; lb <= 1500; lb++) assert.equal(toW(fromW(lb)), lb);
  for (const lb of [2.5, 7.5, 12.5, 27.5, 52.5, 187.5]) assert.equal(toW(fromW(lb)), lb);
  assert.equal(fromW(135), 61.23);
  assert.equal(wt(61.23), '135 lb'); assert.equal(vol(1000), '2,205 lb'); assert.equal(wtDelta(-1), '-2.2 lb');
  assert.equal(toW(nudgeW(fromW(135), 1)), 140); assert.equal(toW(nudgeW(fromW(135), -1, 'Dumbbells')), 130); assert.equal(nudgeW(1, -1), 0);
  assert.equal(toW(emptyBarKg()), 45);
  assert.equal(toW(planW(15)), 35); assert.equal(planW(fromW(137.5)), fromW(137.5)); assert.equal(planW(0), 0);
  assert.equal(toLen(fromLen(32.5)), 32.5);
});
test('kilograms and centimetres are the default and stay unchanged', () => {
  assert.equal(wt(62.5), '62.5 kg'); assert.equal(fromW(62.5), 62.5); assert.equal(nudgeW(60, 1), 62.5); assert.equal(nudgeW(20, 1, 'Dumbbells'), 22);
  assert.equal(planW(15), 15); assert.equal(height(178), '178 cm'); assert.equal(parseHeight('178'), 178); assert.ok(Number.isNaN(parseHeight("5'10")));
});
test('height in feet and inches, in the ways people write it', () => {
  setUnits({ length: 'in' });
  assert.equal(height(177.8), '5 ft 10 in'); assert.equal(heightInput(177.8), "5'10");
  for (const s of ["5'10", '5’10”', '5 ft 10 in', '5ft 10', '70']) assert.equal(parseHeight(s), 177.8, s);
  assert.equal(parseHeight('6ft'), 182.9);
  for (const s of ['', 'tall', "5'14"]) assert.ok(Number.isNaN(parseHeight(s)), s);
});
test('sentences written in kilograms are converted, rates and foods are not', () => {
  const f = (s: string) => weightTextIn(s, 'lb');
  assert.equal(f('Last working weight was 61.23 kg for 8 reps, so aim for 63.5 kg.'), 'Last working weight was 135 lb for 8 reps, so aim for 140 lb.');
  assert.equal(f('Protein is 1.8 g/kg a day'), 'Protein is 1.8 g/kg a day');
  assert.equal(f('about 0.25–0.5 kg per week'), 'about 0.6–1.1 lb per week');
  assert.equal(f('Lift 8,000 kg in total'), 'Lift 17,637 lb in total');
  assert.equal(f('-0.3 kg/week (±0.1).'), '-0.7 lb/week (±0.2).');
  assert.equal(weightTextIn('60 kg', 'kg'), '60 kg');
});
test('responses: only calculated text changes, never names, plans or food', () => {
  setUnits({ weight: 'lb' });
  const r = localizeResponse('/api/training/insights', { lifts: [{ name: '100 kg club', note: 'Best is 100 kg.', current: 100 }], sessions: [{ title: '60 kg day' }] });
  assert.deepEqual(r, { lifts: [{ name: '100 kg club', note: 'Best is 220.5 lb.', current: 100 }], sessions: [{ title: '60 kg day' }] });
  const food = { label: '1 kg rice' };
  assert.equal(localizeResponse('/api/nutrition/entries', food), food);
  assert.equal(localizeResponse('/api/plans', food), food);
});
test('suggestions land on five pound steps for people who train in pounds', () => {
  setUnits({ weight: 'lb' });
  const s = (date: string, lb: number, reps: number) => ({ date, sets: [1, 2, 3].map(() => ({ weightKg: fromW(lb), reps, completed: true, type: 'normal' as const, rpe: 7 })) });
  const r = recommendProgression({ exerciseId: 'b', exerciseName: 'Bench', equipment: 'Barbell', sessions: [s('2026-12-01', 135, 12), s('2026-12-04', 135, 12)], repRange: { min: 8, max: 12 }, today: '2026-12-06', unit: 'lb' });
  assert.equal(r.action, 'increase_weight'); assert.equal(toW(r.nextWeightKg!), 140);
  assert.equal(toW(nextMilestone(fromW(210), [], 'lb')!.target), 225);
  assert.equal(toW(nextMilestone(fromW(225), [], 'lb')!.target), 250, 'a reached milestone is not offered again');
  assert.equal(nextMilestone(92, [])!.target, 100);
});

// 2026-12-31 is a Thursday; the week began on Monday the 28th.
const TODAY = '2026-12-31';
const weeksOf = (n: number, perWeek: number) => Array.from({ length: n }, (_, w) => Array.from({ length: perWeek }, (_, d) => row(addDays('2026-12-28', -7 * (n - w) + d)))).flat();

test('consistency: share of the weekly target over full weeks', () => {
  const c = buildConsistency(weeksOf(8, 3), TODAY, 4);
  assert.equal(c.score, 75); assert.equal(c.weeks.length, 8); assert.equal(c.change, 0); assert.equal(c.label, 'Steady');
  assert.equal(buildConsistency(weeksOf(8, 6), TODAY, 3).score, 100, 'extra days cannot push it above 100');
  const uneven = buildConsistency([...weeksOf(8, 6).filter((r) => r.date >= '2026-11-30')], TODAY, 3);
  assert.equal(uneven.weeks.length, 4); assert.equal(uneven.change, null);
});
test('consistency: a missed week counts, the current week does not, and three full weeks are needed', () => {
  const rows = weeksOf(4, 3).filter((r) => !(r.date >= '2026-12-14' && r.date < '2026-12-21'));
  assert.equal(buildConsistency(rows, TODAY, 3).score, 75);
  assert.equal(buildConsistency([...rows, row('2026-12-29')], TODAY, 3).score, 75);
  const early = buildConsistency([row('2026-12-15'), row('2026-12-22'), row('2026-12-29')], TODAY, 3);
  assert.equal(early.status, 'insufficient_data'); assert.equal(early.score, null); assert.match(early.note, /^1 full week so far/);
  assert.equal(buildConsistency([], TODAY, 3).score, null);
  assert.equal(buildConsistency([row('2026-12-01', { workouts: 0, mobility: 1 })], TODAY, 3).status, 'insufficient_data', 'mobility alone is not a training day');
});
test('the calendar covers whole weeks and marks what was done', () => {
  const c = buildCalendar([row(TODAY), row('2026-12-30', { workouts: 0, cardio: 1 }), row('2026-12-29', { workouts: 0, mobility: 2, minutes: 8.4 })], TODAY);
  assert.equal(c.length, 371); assert.equal(c[0].date, '2025-12-29'); assert.equal(c.at(-1)!.date, '2027-01-03'); assert.equal(c.at(-1)!.future, true);
  assert.deepEqual(c.filter((d) => d.kind).map((d) => [d.date, d.kind, d.minutes]), [['2026-12-29', 'mobility', 8], ['2026-12-30', 'cardio', 45], [TODAY, 'workout', 45]]);
});
test('milestones give the last one reached, its date, and the next', () => {
  const m = buildMilestones(Array.from({ length: 12 }, (_, i) => row(addDays('2026-12-01', i), { records: i === 3 ? 1 : 0 })));
  const by = Object.fromEntries(m.map((x) => [x.id, x]));
  assert.deepEqual([by.workouts.reached, by.workouts.reachedOn, by.workouts.next, by.workouts.value], [10, '2026-12-10', 25, 12]);
  assert.equal(by.volume.next, 25_000); assert.equal(by.records.reachedOn, '2026-12-04');
  assert.equal(buildMilestones([row(TODAY)], 'lb').find((x) => x.id === 'volume')!.unit, 'lb');
  assert.equal(buildMilestones([])[0].reached, null);
});

const plateau = { exerciseId: 'b', name: 'Bench Press', status: 'plateau', points: [{ date: '2026-12-28', value: 100 }], options: [{ kind: 'reset', title: 'Drop to 90 kg and build back up', why: '' }] } as any;
const base: InsightNoteInput = { today: '2026-12-29', isPro: true, off: [], lifts: [plateau], schedule: null, activeDays: ['2026-12-21', '2026-12-23', '2026-12-28'], target: 3 };
test('notes: one a week, chosen by what can be acted on', () => {
  const n = pickInsightNote(base)!;
  assert.equal(n.category, 'coach_tip'); assert.match(n.body, /drop to 90 kg/); assert.equal(n.key, 'week-note:2026-12-28');
  assert.equal(pickInsightNote({ ...base, isPro: false }), null, 'plateaus are Pro');
  assert.equal(pickInsightNote({ ...base, off: ['coach_tip'] }), null);
  const s = pickInsightNote({ ...base, lifts: [], schedule: { suggestion: { days: ['Tue'], reason: 'You mostly train on Tue.' } } as any })!;
  assert.equal(s.category, 'schedule_update'); assert.equal(s.key, n.key, 'all kinds share one weekly key');
});
test('notes: the weekly goal reminder only comes late in the week and only when it is reachable', () => {
  const at = (today: string, activeDays: string[], target = 3) => pickInsightNote({ ...base, lifts: [], today, activeDays: ['2026-12-21', '2026-12-22', '2026-12-23', ...activeDays], target });
  assert.equal(at('2026-12-31', ['2026-12-28', '2026-12-29'])!.title, 'One more session reaches your week');
  assert.equal(at('2026-12-30', ['2026-12-28', '2026-12-29']), null, 'not on Wednesday');
  assert.equal(at('2026-12-31', ['2026-12-28', '2026-12-29', '2026-12-30']), null, 'already there');
  assert.equal(at('2027-01-02', ['2026-12-28'], 5), null, 'out of reach');
  assert.equal(at('2027-01-02', ['2026-12-28'], 3), null, 'two sessions in two days is not a fair ask');
  assert.equal(at('2027-01-03', ['2026-12-28', '2026-12-29']), null, 'never on Sunday');
});
test('notes: people who stopped training are left to the gentle check-in', () => {
  assert.equal(pickInsightNote({ ...base, activeDays: ['2026-12-03', '2026-12-05', '2026-12-08'] }), null);
  assert.equal(pickInsightNote({ ...base, activeDays: ['2026-12-28'] }), null);
});
test('workout preferences fall back safely', () => {
  assert.deepEqual(normalizeWorkoutPrefs(null), { autoRest: true, defaultRestSec: null });
  assert.equal(plannedRest({ autoRest: true, defaultRestSec: 180 }, 90), 180); assert.equal(plannedRest(undefined, 60), 60); assert.equal(plannedRest({ defaultRestSec: 5 }, 60), 60);
});
test('days before the first workout are not missed sessions', () => {
  const at = (d: string) => ({ completedAt: `${d}T10:00:00.000Z`, exercises: [] }) as any;
  assert.equal(missedSessionsEstimate([at('2026-12-25'), at('2026-12-28')], { daysPerWeek: 3 }, TODAY), 1);
  assert.equal(missedSessionsEstimate([at('2026-11-01'), at('2026-12-25'), at('2026-12-28')], { daysPerWeek: 3 }, TODAY), 4);
});
