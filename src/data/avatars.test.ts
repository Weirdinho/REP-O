import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AVATARS, AVATAR_CATEGORIES, avatarDataUri, avatarSvg, defaultAvatarId, isAvatarId, resolveAvatarId, type AvatarShape } from './avatars.ts';

test('the gallery is large, unique and spread across every category', () => {
  assert.ok(AVATARS.length >= 36);
  assert.equal(new Set(AVATARS.map((a) => a.id)).size, AVATARS.length, 'ids are unique');
  assert.equal(new Set(AVATARS.map((a) => a.name)).size, AVATARS.length, 'names are unique');
  for (const c of AVATAR_CATEGORIES) assert.ok(AVATARS.filter((a) => a.category === c.id).length >= 8, c.id);
  for (const a of AVATARS) assert.match(a.id, /^[a-z]+-[a-z0-9-]+$/);
});

test('every shape is well formed: finite numbers, hex colours, no unsafe strings', () => {
  const walk = (s: AvatarShape) => {
    for (const [k, v] of Object.entries(s.a)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k}=${v}`);
      else assert.ok(!/[<>"&]/.test(v), `${k}=${v}`);
      if (['fill', 'stroke'].includes(k) && v !== 'none' && !String(v).startsWith('url(')) assert.match(String(v), /^#[0-9A-Fa-f]{6}$/, `${k}=${v}`);
    }
    (s.c ?? []).forEach(walk);
  };
  for (const a of AVATARS) {
    assert.ok(a.shapes.length >= 1, a.id);
    a.shapes.forEach(walk);
    for (const c of a.bg) assert.match(c, /^#[0-9A-Fa-f]{6}$/);
  }
});

test('svg output is self-contained and small', () => {
  for (const a of AVATARS) {
    const svg = avatarSvg(a.id);
    assert.match(svg, /^<svg [^>]*viewBox="0 0 96 96"/);
    assert.ok(!/NaN|undefined/.test(svg) && !/https?:/.test(svg.replace('http://www.w3.org/2000/svg', '')), a.id);
    assert.ok(svg.length < 6000, `${a.id} is ${svg.length} bytes`);
    assert.ok(avatarDataUri(a.id).startsWith('data:image/svg+xml'));
  }
  assert.equal(avatarSvg('nope'), avatarSvg('athlete-lifter'), 'unknown ids render the fallback');
});

test('defaults are stable, spread across accounts, and unknown choices fall back to them', () => {
  assert.equal(defaultAvatarId('usr-abc'), defaultAvatarId('usr-abc'));
  const seen = new Set(Array.from({ length: 400 }, (_, i) => defaultAvatarId(`usr-${i}-x`)));
  assert.ok(seen.size >= 12, `only ${seen.size} different defaults`);
  for (const id of seen) assert.ok(isAvatarId(id));
  assert.equal(resolveAvatarId('gear-dumbbell', 'u1'), 'gear-dumbbell');
  assert.equal(resolveAvatarId('removed-avatar', 'u1'), defaultAvatarId('u1'));
  assert.equal(resolveAvatarId(undefined, 'u1'), defaultAvatarId('u1'));
  assert.equal(isAvatarId('__proto__'), false);
});
