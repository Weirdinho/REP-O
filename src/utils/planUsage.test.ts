import assert from 'node:assert/strict';
import test from 'node:test';
import { planLimitMessage, planUsage } from './planUsage.ts';

test('Free sees how many of its places are used, and hears about Pro only when they are all used', () => {
  for (let n = 0; n < 5; n++) assert.deepEqual(planUsage(n, false, 5), { full: false, label: `${n}/5 plans saved`, note: null });
  const five = planUsage(5, false, 5);
  assert.equal(five.label, '5/5 plans saved'); assert.equal(five.full, true); assert.match(five.note!, /all 5 plans included in Free.*Delete one.*Pro, which has no limit/);
});

test('Pro has a count and no limit', () => {
  assert.deepEqual(planUsage(0, true, 5), { full: false, label: '0 plans saved', note: null });
  assert.deepEqual(planUsage(1, true, 5), { full: false, label: '1 plan saved', note: null }); assert.equal(planUsage(40, true, 5).full, false);
});

test('someone with more plans than Free includes keeps them and is told so', () => {
  const u = planUsage(12, false, 5); assert.equal(u.label, '12 plans saved'); assert.equal(u.full, true); assert.match(u.note!, /You keep all 12.*go below 5/);
});

test('the reason for a refusal fits what was being saved', () => {
  assert.match(planLimitMessage(5, 1, 5), /all 5 plans included in Free/); assert.match(planLimitMessage(3, 3, 5), /3 workouts need 3 slots and you have 2 of 5 left/);
  assert.match(planLimitMessage(5, 3, 5), /all 5 plans/); assert.match(planLimitMessage(9, 1, 5), /You keep all 9/);
});
