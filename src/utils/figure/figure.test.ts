import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES } from '../../data/exercises.ts';
import { FINE_MUSCLE_IDS } from '../../data/anatomy/muscles.ts';
import { REDRAWN_IDS, redrawn } from '../../data/rig/coreLifts.ts';
import type { Exercise } from '../../types/repwise.ts';
import { MUSCLES } from './body.ts';
import { FIGURE_VIEWS, drawFigure, figureOf, frameOf, muscleAt, poseAt, thumbOf, toSvg, turnCamera, viewShowing, type Figure, type Shape } from './index.ts';
import { BODY, GROUND, type Limb } from './motion.ts';
import { dist, len, norm, sub, type V3 } from './vec.ts';

const ALL = SEED_EXERCISES, byId = (id: string): Exercise => { const e = ALL.find((x) => x.id === id); assert.ok(e, id); return e; }, fig = (id: string): Figure => figureOf(byId(id))!;
const MOMENTS = [0, 0.11, 0.25, 0.37, 0.5, 0.63, 0.75, 0.9];
const near = (a: number, b: number, by: number, m: string) => assert.ok(Math.abs(a - b) <= by, `${m}: ${a.toFixed(2)} instead of ${b.toFixed(2)}`);
const limbs = (b: ReturnType<typeof poseAt>['body']): Array<[string, Limb, number, number]> => [['armL', b.armL, BODY.upperArm, BODY.forearm], ['armR', b.armR, BODY.upperArm, BODY.forearm], ['legL', b.legL, BODY.thigh, BODY.shin], ['legR', b.legR, BODY.thigh, BODY.shin]];
/** End points of a path; the radii of arcs are not positions. */
const points = (d: string): Array<[number, number]> => [...d.matchAll(/([MLCQA])([^MLCQAZ]*)/g)].flatMap((m) => { const n = (m[2].match(/-?\d*\.?\d+/g) ?? []).map(Number), step = m[1] === 'A' ? 7 : m[1] === 'C' ? 6 : m[1] === 'Q' ? 4 : 2, out: Array<[number, number]> = []; for (let i = step; i <= n.length; i += step) out.push([n[i - 2], n[i - 1]]); return out; });

test('every exercise has a body whose limbs keep their length in every moment', () => {
  for (const e of ALL) {
    const f = figureOf(e);
    assert.ok(f, e.id);
    for (const t of MOMENTS) {
      const b = poseAt(f.motion, t).body;
      for (const [name, l, upper, lower] of limbs(b)) { near(dist(l.root, l.mid), upper, 0.1, `${e.id} ${name} upper at ${t}`); near(dist(l.mid, l.end), lower, 0.1, `${e.id} ${name} lower at ${t}`); }
      near(dist(b.hip, b.neck), BODY.torso, 0.1, `${e.id} back at ${t}`);
      for (const p of [b.head, b.armL.end, b.armR.end, b.legL.end, b.legR.end, b.legL.mid, b.legR.mid]) assert.ok(p.every(Number.isFinite) && p[1] > GROUND - 3, `${e.id}: nothing is under the floor at ${t} (${p.map((v) => v.toFixed(0))})`);
    }
  }
});

test('key positions keep the names and the timing of the exercise', () => {
  for (const e of ALL) { const f = figureOf(e)!; e.poses.forEach((p, i) => { const b = poseAt(f.motion, i / e.poses.length).body; assert.equal(b.label, p.label, e.id); assert.equal(b.phase, p.phase, e.id); }); }
  const m = fig('bodyweight-squat').motion, n = m.keys.length, half = poseAt(m, 0.5 / n).body.hip[1];
  near(half, (m.keys[0].body.hip[1] + m.keys[1].body.hip[1]) / 2, 0.5, 'halfway between two positions');
  assert.deepEqual(poseAt(m, 1.25).body.hip, poseAt(m, 0.25).body.hip, 'a repetition wraps around');
});

test('every exercise can be drawn from every side: a sensible number of shapes, no broken numbers, always the same', () => {
  for (const e of ALL) {
    const f = figureOf(e)!;
    for (const v of FIGURE_VIEWS) {
      const o = { camera: f.cameras[v.id], roles: f.roles }, s = drawFigure(f.motion, 0.3, o);
      assert.ok(s.length > 38 && s.length < 150, `${e.id} ${v.id}: ${s.length} shapes`);
      assert.ok(!s.some((x) => /NaN|Infinity|undefined/.test(JSON.stringify(x))), `${e.id} ${v.id}`);
      if (v.id === 'angle') assert.deepEqual(drawFigure(f.motion, 0.3, o), s, e.id);
    }
  }
});

test('the picture holds the whole body during the whole movement', () => {
  for (const e of ALL) {
    const f = figureOf(e)!;
    for (const v of FIGURE_VIEWS) for (const aspect of [0.6, 1, 1.5]) {
      const camera = f.cameras[v.id], b = frameOf(f.motion, camera, aspect);
      near(b.w / b.h, aspect, 0.01, `${e.id} shape of the picture`);
      if (aspect !== 1) continue;
      for (const t of [0, 0.5, 0.75]) for (const s of drawFigure(f.motion, t, { camera, floor: false }).filter((x) => x.fill && typeof x.fill === 'object')) for (const [x, y] of points(s.d)) assert.ok(x > b.x - 1.5 && x < b.x + b.w + 1.5 && y > b.y - 1.5 && y < b.y + b.h + 1.5, `${e.id} ${v.id} at ${t}: ${x}, ${y} is outside ${JSON.stringify(b)}`);
    }
  }
});

test('all 36 muscles exist on the body, and every main muscle of every exercise can be seen from some side', () => {
  assert.deepEqual([...new Set(MUSCLES.map((m) => m.id))].sort(), [...FINE_MUSCLE_IDS].sort());
  for (const e of ALL) {
    const f = figureOf(e)!, seen = new Set<string>();
    for (const v of FIGURE_VIEWS) for (let i = 0; i < f.motion.keys.length; i++) for (const s of drawFigure(f.motion, i / f.motion.keys.length, { camera: f.cameras[v.id], roles: f.roles, floor: false })) if (s.muscle) seen.add(s.muscle);
    for (const [id, role] of f.roles) if (role === 'primary') assert.ok(seen.has(id), `${e.id}: ${id} is never seen`);
    const first = new Set(drawFigure(f.motion, f.peak, { camera: f.cameras.angle, roles: f.roles }).map((s) => s.muscle));
    assert.ok([...f.roles].some(([id, r]) => r !== 'stabiliser' && first.has(id)), `${e.id}: the first view shows no working muscle`);
  }
});

test('muscle roles come from the exercise and nothing else is lit', () => {
  for (const id of ['barbell-bench-press', 'pull-up', 'barbell-back-squat']) { const f = fig(id); for (const v of FIGURE_VIEWS) for (const s of drawFigure(f.motion, 0, { camera: f.cameras[v.id], roles: f.roles })) if (s.muscle) assert.ok(f.roles.has(s.muscle), `${id}: ${s.muscle}`); }
  assert.ok(!drawFigure(fig('pull-up').motion, 0, { camera: { yaw: 0, pitch: 0 } }).some((s) => s.muscle));
});

test('hands stay on the bar, and feet and hands on the floor stay where they are', () => {
  // Measured at the wrist; the closed hand reaches 9 cm further.
  const off = (p: V3, a: V3, b: V3) => { const u = norm(sub(b, a)), d = sub(p, a), k = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; return len([d[0] - u[0] * k, d[1] - u[1] * k, d[2] - u[2] * k]); };
  for (const id of ['barbell-bench-press', 'conventional-deadlift', 'romanian-deadlift', 'bent-over-barbell-row', 'pull-up']) { const m = fig(id).motion; for (const t of MOMENTS) { const now = poseAt(m, t); for (const a of [now.body.armL, now.body.armR]) assert.ok(off(a.end, now.held!.a, now.held!.b) < 11, `${id} at ${t}: ${off(a.end, now.held!.a, now.held!.b).toFixed(1)} cm from the bar`); } }
  for (const [id, parts] of [['bodyweight-squat', ['legL', 'legR']], ['barbell-back-squat', ['legL', 'legR']], ['push-up', ['armL', 'armR', 'legL', 'legR']], ['dumbbell-split-lunge', ['legL', 'legR']]] as const) { const m = fig(id).motion, at0 = poseAt(m, 0).body; for (const t of MOMENTS) for (const p of parts) assert.ok(dist(poseAt(m, t).body[p].end, at0[p].end) < (p.startsWith('arm') ? 2.5 : 1), `${id}: ${p} moves at ${t}`); }
});

test('the barbell of a back squat lies on the back, not in front of the neck', () => {
  const m = fig('barbell-back-squat').motion;
  for (const t of MOMENTS) { const { body: b, held } = poseAt(m, t), mid = [0, 1, 2].map((i) => (held!.a[i] + held!.b[i]) / 2 - b.neck[i]) as unknown as V3, f: V3 = [0, b.up[2] * b.shoulders[0] * -1, b.up[1] * b.shoulders[0]]; assert.ok(mid[1] * f[1] + mid[2] * f[2] < -6, `at ${t}`); }
});

test('the redrawn core lifts match their exercises', () => {
  for (const id of REDRAWN_IDS) { const e = byId(id), r = redrawn(id, e.poses); assert.ok(r, id); assert.equal(r.poses.length, e.poses.length); assert.deepEqual(r.poses.map((p) => p.label), e.poses.map((p) => p.label)); }
  assert.equal(redrawn('push-up', []), null);
  assert.equal(redrawn('constructor', byId('push-up').poses), null);
  assert.equal(redrawn(undefined, byId('push-up').poses), null);
});

test('views: the side view looks at the working side, turning takes the short way', () => {
  for (const e of ALL) { const c = figureOf(e)!.cameras; assert.equal(c.front.yaw, 0); assert.equal(Math.abs(c.side.yaw), 90); assert.equal(Math.abs(c.back.yaw), 180); }
  assert.ok(Math.abs(fig('pull-up').cameras.angle.yaw) > 90, 'a back exercise is shown from behind');
  assert.ok(Math.abs(fig('barbell-bench-press').cameras.angle.yaw) < 90, 'a chest exercise is not');
  near(turnCamera({ yaw: 170, pitch: 0 }, { yaw: -170, pitch: 10 }, 0.5).yaw, 180, 1e-6, 'across the back');
  near(turnCamera({ yaw: 30, pitch: 0 }, { yaw: 90, pitch: 10 }, 1).yaw, 90, 1e-6, 'arrives');
});

test('a tap finds the muscle under it, and choosing a hidden muscle turns the figure', () => {
  let tried = 0;
  for (const id of ['barbell-bench-press', 'pull-up', 'dumbbell-lateral-raise', 'barbell-hip-thrust', 'dumbbell-bicep-curl']) {
    const f = fig(id), camera = f.cameras.angle, lit = drawFigure(f.motion, 0, { camera, roles: f.roles }).filter((s) => s.muscle && f.roles.get(s.muscle) === 'primary');
    const found = lit.filter((s) => { const p = points(s.d), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0; return [0.3, 0.5, 0.7].some((i) => [0.3, 0.5, 0.7].some((j) => muscleAt(f, 0, camera, x0 + w * i, y0 + h * j, 0) === s.muscle)); });
    tried += lit.length;
    assert.ok(found.length > 0, `${id}: ${found.length} of ${lit.length}`);
    assert.equal(muscleAt(f, 0, camera, 9999, 9999), null);
  }
  assert.ok(tried > 5);
  const f = fig('barbell-back-squat');
  assert.equal(viewShowing(f, 'glute_max', f.cameras.front, 0), viewShowing(f, 'glute_max', f.cameras.front, 0));
  assert.ok(['angle', 'side', 'back'].includes(viewShowing(f, 'glute_max', f.cameras.front, 0) ?? ''), 'glutes are not visible from the front');
  assert.equal(viewShowing(f, 'glute_max', f.cameras.back, 0), null, 'already visible');
});

test('small pictures: every exercise, the working position, light enough for lists', () => {
  const n = ALL.map((e) => { const f = figureOf(e)!, t = thumbOf(f), svg = toSvg(t.shapes, t.box); assert.ok(!/NaN|undefined|Infinity/.test(svg) && svg.startsWith('<svg') && svg.endsWith('</svg>'), e.id); assert.ok(svg.length < 130_000, `${e.id}: ${svg.length}`); return f.peak; });
  assert.ok(n.filter((p) => p > 0).length > ALL.length * 0.95, 'most exercises differ between start and working position');
  const f = fig('push-up'), count = (merge: boolean) => drawFigure(f.motion, 0, { camera: f.cameras.angle, roles: f.roles, merge }), lime = (s: Shape[]) => s.reduce((a, x) => a + x.d.length, 0);
  assert.ok(count(true).length < count(false).length && lime(count(true)) === lime(count(false)), 'merged muscles are the same picture in fewer shapes');
});

test('an exercise without a side view still has a figure, and one without positions has none', () => {
  const e = byId('dumbbell-lateral-raise'), flat = figureOf({ ...e, poses: [...e.poses], sidePoses: undefined });
  assert.ok(flat && drawFigure(flat.motion, 0.4, { camera: flat.cameras.angle, roles: flat.roles }).length > 30);
  for (const t of MOMENTS) for (const [, l, a] of limbs(poseAt(flat.motion, t).body)) near(dist(l.root, l.mid), a, 0.1, 'flat figure');
  assert.equal(figureOf({ ...e, poses: [] }), null);
  assert.equal(figureOf(undefined), null);
  assert.equal(figureOf(e), figureOf(e), 'prepared once');
});

test('no bench, box or wall covers the head in the first view and from the front', () => {
  const inPolygon = (p: Array<[number, number]>, x: number, y: number) => { let hit = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit; };
  for (const e of ALL) {
    const f = figureOf(e)!;
    for (const view of ['angle', 'front'] as const) for (const t of [0, f.peak]) {
      const c = f.cameras[view], y = (c.yaw * Math.PI) / 180, p = (c.pitch * Math.PI) / 180, h = poseAt(f.motion, t).body.head, x = h[0] * Math.cos(y) + h[2] * Math.sin(y), up = h[1] * Math.cos(p) + (h[0] * Math.sin(y) - h[2] * Math.cos(y)) * Math.sin(p);
      const shapes = drawFigure(f.motion, t, { camera: c, roles: f.roles, floor: false }), last = (is: (s: Shape) => boolean) => shapes.map(is).lastIndexOf(true), body = last((s) => typeof s.fill === 'object' && (() => { const q = points(s.d), xs = q.map((k) => k[0]), ys = q.map((k) => k[1]); return x > Math.min(...xs) && x < Math.max(...xs) && -up > Math.min(...ys) && -up < Math.max(...ys); })());
      const pad = last((s) => typeof s.fill === 'string' && s.opacity === undefined && /^[MLZ\d .-]+$/.test(s.d) && inPolygon(points(s.d), x, -up));
      assert.ok(body > pad, `${e.id} ${view} at ${t.toFixed(2)}`);
    }
  }
});
