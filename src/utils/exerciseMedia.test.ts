import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaProblems, playableMedia } from './exerciseMedia.ts';
import { SEED_EXERCISES } from '../data/exercises.ts';

const good = { kind: 'video' as const, url: 'https://cdn.example.test/squat.mp4', credit: 'REPWISE', license: 'Owned by REPWISE', description: 'Side view of a bodyweight squat.' };

test('complete https media passes', () => {
  assert.deepEqual(mediaProblems(good), []);
  assert.equal(playableMedia({ media: [good] }).length, 1);
});

test('media without credit, licence, caption or https is refused', () => {
  assert.ok(mediaProblems({ ...good, license: '' }).some((p) => /license/.test(p)));
  assert.ok(mediaProblems({ ...good, credit: ' ' }).some((p) => /credit/.test(p)));
  assert.ok(mediaProblems({ ...good, description: '' }).some((p) => /description/.test(p)));
  assert.ok(mediaProblems({ ...good, url: 'http://cdn.example.test/a.mp4' }).some((p) => /https/.test(p)));
  assert.ok(mediaProblems({ ...good, url: 'javascript:alert(1)' }).length > 0);
  assert.ok(mediaProblems({ ...good, url: 'https://user:pw@cdn.example.test/a.mp4' }).length > 0);
  assert.ok(mediaProblems({ ...good, kind: 'gif' as never }).length > 0);
  assert.ok(mediaProblems(null).length > 0);
  assert.equal(playableMedia({ media: [{ ...good, license: '' }, good] }).length, 1);
  assert.equal(playableMedia({}).length, 0);
});

test('any media shipped in the library is complete (none is shipped yet, so nothing is invented)', () => {
  for (const ex of SEED_EXERCISES) for (const m of ex.media ?? []) assert.deepEqual(mediaProblems(m), [], ex.id);
});
