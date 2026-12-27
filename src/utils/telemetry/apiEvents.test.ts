import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackApiSuccess } from './apiEvents.ts';
import { sanitizeProps } from './events.ts';
import type { EventName } from './events.ts';

function run(method: string, url: string, body: unknown, response: Record<string, unknown>) {
  const out: Array<[EventName, Record<string, unknown> | undefined]> = [];
  trackApiSuccess((e, p) => out.push([e, p]), method, url, body ? JSON.stringify(body) : undefined, response);
  return out;
}

test('a saved workout becomes workout_completed with counts only; duplicates are ignored', () => {
  const session = { kind: 'strength', durationSec: 1800, totalSets: 12, exercises: [{}, {}, {}], newPRs: [{}], notes: 'private', title: 'Leg day' };
  const [[event, props]] = run('POST', '/api/workouts', {}, { session });
  assert.equal(event, 'workout_completed');
  assert.deepEqual(sanitizeProps(event, props), { kind: 'strength', duration_min: 30, total_sets: 12, exercise_count: 3, new_pr_count: 1 });
  assert.equal(run('POST', '/api/workouts', {}, { session, duplicate: true }).length, 0);
});

test('onboarding, signup, coach and nutrition map to events without content', () => {
  assert.equal(run('POST', '/api/auth/signup', { email: 'a@b.com', password: 'x' }, {})[0][0], 'registration_completed');
  assert.equal(run('PUT', '/api/profile', { name: 'A' }, {}).length, 0);
  const [[e, p]] = run('PUT', '/api/profile', { onboardingCompleted: true, goal: 'Build muscle', experience: 'Beginner', daysPerWeek: 4, limitations: 'bad knee' }, {});
  assert.equal(e, 'onboarding_completed');
  assert.equal(JSON.stringify(sanitizeProps(e, p)).includes('knee'), false);
  const [[c, cp]] = run('POST', '/api/ai/coach', { message: 'my weight is 80kg' }, {});
  assert.equal(c, 'ai_coach_message_sent');
  assert.equal(JSON.stringify(cp ?? {}).includes('80'), false);
  assert.equal(run('POST', '/api/nutrition/log', { foodName: 'Pizza', meal: 'dinner' }, {})[0][0], 'nutrition_entry_created');
  assert.equal(run('GET', '/api/nutrition/log?date=2026-01-01', undefined, {}).length, 0);
});
