import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentTags, userEquipmentTags, matchesQuery } from './exerciseFilters.ts';

test('equipment tags', () => {
  assert.deepEqual(equipmentTags('Barbell & Flat Bench'), ['Barbell']);
  assert.deepEqual(equipmentTags('Dumbbells'), ['Dumbbell']);
  assert.deepEqual(equipmentTags('Bodyweight & Pull-up Bar'), ['Bodyweight']);
  assert.deepEqual(equipmentTags('Smith Machine'), ['Smith Machine']);
  assert.deepEqual(equipmentTags('Cable & Rope'), ['Cable']);
  assert.deepEqual(equipmentTags('Machine'), ['Machine']);
  assert.ok(equipmentTags('Dumbbell or Kettlebell').includes('Kettlebell'));
  assert.ok(equipmentTags('EZ Bar').includes('EZ Bar'));
});

test('user equipment mapping', () => {
  const t = userEquipmentTags(['Dumbbells', 'Resistance bands']);
  assert.ok(t.has('Dumbbell') && t.has('Resistance Band') && t.has('Bodyweight'));
});

test('query matching is multi-word and alias aware', () => {
  const ex: any = { name: 'Pec Deck Fly', aliases: ['Machine Fly'], muscleGroup: 'Chest', secondaryMuscles: ['Shoulders'], category: 'Fly', equipment: 'Machine', exerciseType: 'Isolation', difficulty: 'Beginner', muscles: { primary: ['chest'], secondary: ['shoulders'] } };
  assert.ok(matchesQuery(ex, 'machine fly'));
  assert.ok(matchesQuery(ex, 'chest isolation'));
  assert.ok(!matchesQuery(ex, 'barbell'));
});

import { findAlternatives } from './alternatives.ts';
test('alternatives share a primary muscle and honour owned equipment', () => {
  const mk = (id: string, equipment: string, category: string, primary: any[]): any => ({ id, name: id, muscleGroup: primary[0] === 'quads' ? 'Quadriceps' : 'Chest', secondaryMuscles: [], equipment, category, exerciseType: 'Compound', relatedIds: [], muscles: { primary, secondary: [] } });
  const all = [mk('bb', 'Barbell', 'Press', ['chest']), mk('db', 'Dumbbell', 'Press', ['chest']), mk('cable', 'Cable', 'Fly', ['chest']), mk('squat', 'Barbell', 'Squat', ['quads'])];
  const alts = findAlternatives(all[0], all, { owned: new Set(['Dumbbell', 'Bodyweight']) });
  assert.deepEqual(alts.map((a) => a.exercise.id), ['db', 'cable']);
  assert.equal(alts[0].reason, 'Same movement, different equipment');
});

test('alternatives do not suggest a different muscle group that only shares a secondary mover', () => {
  const mk = (id: string, group: string, primary: any[]): any => ({ id, name: id, muscleGroup: group, secondaryMuscles: [], equipment: 'Dumbbell', category: 'Press', exerciseType: 'Compound', relatedIds: [], muscles: { primary, secondary: [] } });
  const incline = mk('incline', 'Chest', ['chest', 'shoulders']);
  const all = [incline, mk('flat', 'Chest', ['chest']), mk('cuban', 'Shoulders', ['shoulders']), mk('arnold', 'Shoulders', ['shoulders', 'triceps'])];
  assert.deepEqual(findAlternatives(incline, all).map((a) => a.exercise.id), ['flat']);
});
