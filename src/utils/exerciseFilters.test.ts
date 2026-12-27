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
