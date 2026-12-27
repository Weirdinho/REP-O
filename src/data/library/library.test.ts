import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES } from '../exercises.ts';
import { MUSCLES } from '../../utils/anatomy.ts';
import { equipmentTags } from '../../utils/exerciseFilters.ts';

const JOINTS = ['head', 'neck', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR', 'hip', 'kneeL', 'kneeR', 'ankleL', 'ankleR'] as const;

test('ids and names are unique', () => {
  const ids = SEED_EXERCISES.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  const names = SEED_EXERCISES.map((e) => e.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, 'duplicate names');
});

test('related ids resolve', () => {
  const ids = new Set(SEED_EXERCISES.map((e) => e.id));
  for (const e of SEED_EXERCISES) for (const r of e.relatedIds) assert.ok(ids.has(r), `${e.id} -> ${r}`);
});

test('every exercise is complete', () => {
  for (const e of SEED_EXERCISES) {
    const w = e.id;
    assert.ok(e.startingPosition.length > 20, `${w} start`);
    assert.ok(e.movementSequence.length >= 2, `${w} steps`);
    assert.ok(e.correctTechnique.length >= 1, `${w} technique`);
    assert.ok(e.breathingInstructions.length > 10, `${w} breathing`);
    assert.ok(e.commonMistakes.length >= 1, `${w} mistakes`);
    assert.ok(e.safetyTips.length >= 1, `${w} safety`);
    assert.ok(e.category, `${w} category`);
    assert.ok(e.muscles && e.muscles.primary.length >= 1, `${w} muscles`);
    for (const m of [...(e.muscles?.primary ?? []), ...(e.muscles?.secondary ?? [])]) assert.ok(MUSCLES[m], `${w} muscle ${m}`);
    assert.ok(equipmentTags(e.equipment).length >= 1, `${w} equipment`);
  }
});

test('every exercise has Front and Side poses that stay on the stage', () => {
  for (const e of SEED_EXERCISES) {
    assert.ok(e.poses.length >= 2, `${e.id} front frames`);
    assert.ok((e.sidePoses ?? []).length >= 2, `${e.id} side frames`);
    for (const [view, list] of [['front', e.poses], ['side', e.sidePoses ?? []]] as const) {
      for (const p of list) {
        for (const j of JOINTS) {
          const pt = p[j];
          assert.ok(pt.x > -4 && pt.x < 244 && pt.y > -4 && pt.y < 244, `${e.id} ${view} ${p.label} ${j} off stage (${pt.x},${pt.y})`);
        }
      }
    }
  }
});
