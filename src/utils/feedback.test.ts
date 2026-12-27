import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFeedback, summariseFeedback } from './feedback.ts';

test('feedback is validated: effort 1 to 5, known pain areas only, note trimmed', () => {
  assert.deepEqual(parseFeedback({ effort: 4, painAreas: ['Knee', 'Knee'], note: '  felt ok\nreally  ' }), { ok: true, value: { effort: 4, painAreas: ['Knee'], note: 'felt ok really' } });
  for (const bad of [{}, { effort: 0 }, { effort: 6 }, { effort: 3.5 }, { effort: '3' }, null]) assert.equal(parseFeedback(bad as any).ok, false);
  assert.equal(parseFeedback({ effort: 3, painAreas: ['Left pinky toe'] }).ok, false);
  assert.equal(parseFeedback({ effort: 3, painAreas: 'Knee' }).ok, false);
  assert.equal(parseFeedback({ effort: 3, painAreas: ['Neck', 'Shoulder', 'Elbow', 'Wrist', 'Hip'] }).ok, false);
  const long = parseFeedback({ effort: 3, note: 'x'.repeat(500) });
  assert.ok(long.ok && long.value.note.length === 200);
});

test('summary counts only what was answered', () => {
  const s = summariseFeedback([{ effort: 5, painAreas: ['Knee'] }, { effort: 4, painAreas: ['Knee', 'Hip'] }, { effort: 2, painAreas: [] }]);
  assert.equal(s.responses, 3);
  assert.equal(s.avgEffort, 3.7);
  assert.deepEqual([s.hardSessions, s.easySessions, s.maximalSessions], [2, 1, 1]);
  assert.deepEqual(s.painAreas, [{ area: 'Knee', sessions: 2 }, { area: 'Hip', sessions: 1 }]);
  assert.equal(summariseFeedback([]).avgEffort, null);
});
