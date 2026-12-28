import test from 'node:test';
import assert from 'node:assert/strict';
import { changedKeys, draftFromUser, fieldFromServerMessage, isDirty, toPayload, validateDraft, validateField, parseNumber } from './profileForm.ts';

const user: any = { profile: { name: 'Ada Lovelace', age: 30, heightCm: 170, weightKg: 65.5, targetWeightKg: 60, daysPerWeek: 4, sessionDurationMin: 45, goal: 'Strength', experience: 'Intermediate', location: 'Both', availableEquipment: ['Dumbbells', 'Bench'], limitations: 'Left knee' } };
const base = draftFromUser(user);

test('a fresh draft equals the account and is clean', () => {
  assert.equal(isDirty(base, { ...base }), false);
  assert.deepEqual(validateDraft(base), {});
  assert.deepEqual(toPayload(base, base), {});
});

test('whitespace, number formatting and equipment order are not changes', () => {
  assert.equal(isDirty(base, { ...base, name: '  Ada Lovelace ', weightKg: '65.50', availableEquipment: ['Bench', 'Dumbbells'], limitations: 'Left knee  ' }), false);
  assert.equal(isDirty(base, { ...base, weightKg: '65,5' }), false);
});

test('changes are detected per field and only those go in the payload', () => {
  const d = { ...base, name: 'Ada L', weightKg: '66', goal: 'Fat loss' as const, availableEquipment: [...base.availableEquipment, 'Barbell'] };
  assert.deepEqual(changedKeys(base, d).sort(), ['availableEquipment', 'goal', 'name', 'weightKg']);
  assert.deepEqual(toPayload(base, d), { name: 'Ada L', weightKg: 66, goal: 'Fat loss', availableEquipment: ['Dumbbells', 'Bench', 'Barbell'] });
  assert.equal(isDirty(base, { ...d, name: base.name, weightKg: base.weightKg, goal: base.goal, availableEquipment: base.availableEquipment }), false, 'reverting a change clears it');
});

test('clearing the optional target weight sends null; other numbers cannot be cleared', () => {
  assert.deepEqual(toPayload(base, { ...base, targetWeightKg: '' }), { targetWeightKg: null });
  assert.equal(validateField('targetWeightKg', { ...base, targetWeightKg: '' }), undefined);
  assert.match(validateField('age', { ...base, age: '' })!, /Enter age/);
});

test('validation mirrors the server ranges', () => {
  const bad = { ...base, name: 'A', age: '12', heightCm: '300', weightKg: '10', targetWeightKg: '500', daysPerWeek: '8', sessionDurationMin: '5' };
  assert.deepEqual(Object.keys(validateDraft(bad)).sort(), ['age', 'daysPerWeek', 'heightCm', 'name', 'sessionDurationMin', 'targetWeightKg', 'weightKg']);
  assert.match(validateField('age', { ...base, age: '30.5' })!, /whole number/);
  assert.match(validateField('weightKg', { ...base, weightKg: 'abc' })!, /Enter weight in kg/);
  assert.equal(validateField('name', { ...base, name: 'x'.repeat(81) }), 'Keep your name under 80 characters.');
  assert.ok(validateField('limitations', { ...base, limitations: 'x'.repeat(1001) }));
  assert.equal(validateField('sessionDurationMin', { ...base, sessionDurationMin: '150' }), undefined);
});

test('protected fields can never appear in a payload', () => {
  const sneaky: any = { ...base, role: 'admin', planTier: 'pro', email: 'x@y.z', canAccessAdmin: true };
  const payload = toPayload(base, { ...sneaky, name: 'New Name' });
  assert.deepEqual(Object.keys(payload), ['name']);
});

test('decimal commas and server message mapping', () => {
  assert.equal(parseNumber('72,5'), 72.5);
  assert.ok(Number.isNaN(parseNumber('  ')));
  assert.equal(fieldFromServerMessage('Age must be between 13 and 100.'), 'age');
  assert.equal(fieldFromServerMessage('Target weight (kg) must be between 25 and 350.'), 'targetWeightKg');
  assert.equal(fieldFromServerMessage('Please enter your name (at least 2 characters).'), 'name');
  assert.equal(fieldFromServerMessage('Something else broke'), null);
});

test('a missing profile still yields a usable draft', () => {
  const d = draftFromUser(null);
  assert.equal(d.name, '');
  assert.equal(d.daysPerWeek, '4');
});
