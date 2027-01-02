import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES } from '../../data/exercises.ts';
import { FINE_MUSCLE_IDS } from '../../data/anatomy/muscles.ts';
import { REDRAWN_IDS, redrawn } from '../../data/rig/coreLifts.ts';
import { SEQUENCE_IDS, sequence } from '../../data/rig/sequences.ts';
import type { Exercise } from '../../types/repwise.ts';
import { MUSCLES } from './body.ts';
import { FIGURE_VIEWS, REPS, drawFigure, figureOf, frameOf, muscleAt, poseAt, thumbOf, toSvg, turnCamera, viewShowing, type Figure, type Shape } from './index.ts';
import { BODY, GROUND, weights, type Moment, type Motion } from './motion.ts';
import { RANGE, SIDES, centreOfMass, frontOf } from './skeleton.ts';
import { angle, cross, dist, dot, len, mad, mix, norm, sub, type V3 } from './vec.ts';

const ALL = SEED_EXERCISES, byId = (id: string): Exercise => { const e = ALL.find((x) => x.id === id); assert.ok(e, id); return e; }, fig = (id: string): Figure => figureOf(byId(id))!;
const MOMENTS = [0, 0.11, 0.25, 0.37, 0.5, 0.63, 0.75, 0.9];
const near = (a: number, b: number, by: number, m: string) => assert.ok(Math.abs(a - b) <= by, `${m}: ${a.toFixed(2)} instead of ${b.toFixed(2)}`);
const DEG = 180 / Math.PI;
const limbs = (b: Moment['body']): Array<[string, V3, V3, V3, number, number]> => [['armL', b.armL.root, b.armL.mid, b.armL.wrist, BODY.upperArm, BODY.forearm], ['armR', b.armR.root, b.armR.mid, b.armR.wrist, BODY.upperArm, BODY.forearm], ['legL', b.legL.root, b.legL.mid, b.legL.end, BODY.thigh, BODY.shin], ['legR', b.legR.root, b.legR.mid, b.legR.end, BODY.thigh, BODY.shin]];
/** A repetition in many small steps, closed. */
const film = (m: Motion, n: number): Moment[] => Array.from({ length: n + 1 }, (_, i) => poseAt(m, i / n));
/** Distance of a point from the line through two others. */
const off = (p: V3, a: V3, b: V3): number => { const u = norm(sub(b, a)), d = sub(p, a); return len(sub(d, [u[0] * dot(d, u), u[1] * dot(d, u), u[2] * dot(d, u)])); };
/** End points of a path; the radii of arcs are not positions. */
const points = (d: string): Array<[number, number]> => [...d.matchAll(/([MLCQA])([^MLCQAZ]*)/g)].flatMap((m) => { const n = (m[2].match(/-?\d*\.?\d+/g) ?? []).map(Number), step = m[1] === 'A' ? 7 : m[1] === 'C' ? 6 : m[1] === 'Q' ? 4 : 2, out: Array<[number, number]> = []; for (let i = step; i <= n.length; i += step) out.push([n[i - 2], n[i - 1]]); return out; });

test('every exercise has a body whose limbs keep their length in every moment', () => {
  for (const e of ALL) {
    const f = figureOf(e);
    assert.ok(f, e.id);
    for (const t of MOMENTS) {
      const b = poseAt(f.motion, t).body;
      for (const [name, root, mid, end, upper, lower] of limbs(b)) { near(dist(root, mid), upper, 0.25, `${e.id} ${name} upper at ${t}`); near(dist(mid, end), lower, 0.25, `${e.id} ${name} lower at ${t}`); }
      for (const s of SIDES) near(dist(b[`arm${s}`].wrist, b[`arm${s}`].end), BODY.hand, 0.05, `${e.id} hand ${s} at ${t}`);
      const back = dist(b.hip, b.neck);
      assert.ok(back < BODY.torso + 0.05 && back > BODY.torso * 0.8, `${e.id}: the back bends but does not stretch (${back.toFixed(1)} at ${t})`);
      for (const p of [b.head, b.armL.end, b.armR.end, b.legL.end, b.legR.end, b.legL.mid, b.legR.mid]) assert.ok(p.every(Number.isFinite) && p[1] > GROUND, `${e.id}: nothing is under the floor at ${t} (${p.map((v) => v.toFixed(0))})`);
    }
  }
});

test('positions keep the names of the exercise, in its order', () => {
  for (const e of ALL) {
    const m = figureOf(e)!.motion, names = e.poses.map((p) => `${p.phase} ${p.label}`);
    if (SEQUENCE_IDS.includes(e.id)) { for (const t of MOMENTS) { const b = poseAt(m, t).body; assert.ok(names.includes(`${b.phase} ${b.label}`), e.id); } continue; }
    assert.equal(m.times.length, e.poses.length, e.id);
    e.poses.forEach((p, i) => { const b = poseAt(m, m.times[i] + 1e-4).body; assert.equal(b.label, p.label, e.id); assert.equal(b.phase, p.phase, e.id); });
  }
  const m = fig('bodyweight-squat').motion;
  for (const t of MOMENTS) near(dist(poseAt(m, REPS + t).body.hip, poseAt(m, t).body.hip), 0, 1e-6, 'after all repetitions everything starts over');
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
    for (const v of FIGURE_VIEWS) for (const at of f.motion.times) for (const s of drawFigure(f.motion, at, { camera: f.cameras[v.id], roles: f.roles, floor: false })) if (s.muscle) seen.add(s.muscle);
    for (const [id, role] of f.roles) if (role === 'primary') assert.ok(seen.has(id), `${e.id}: ${id} is never seen`);
    const first = new Set(drawFigure(f.motion, f.peak, { camera: f.cameras.angle, roles: f.roles }).map((s) => s.muscle));
    assert.ok([...f.roles].some(([id, r]) => r !== 'stabiliser' && first.has(id)), `${e.id}: the first view shows no working muscle`);
  }
});

test('muscle roles come from the exercise and nothing else is lit', () => {
  for (const id of ['barbell-bench-press', 'pull-up', 'barbell-back-squat']) { const f = fig(id); for (const v of FIGURE_VIEWS) for (const s of drawFigure(f.motion, 0, { camera: f.cameras[v.id], roles: f.roles })) if (s.muscle) assert.ok(f.roles.has(s.muscle), `${id}: ${s.muscle}`); }
  assert.ok(!drawFigure(fig('pull-up').motion, 0, { camera: { yaw: 0, pitch: 0 } }).some((s) => s.muscle));
});

test('feet that stand on the floor do not move, turn or slide while the body moves over them', () => {
  let checked = 0;
  for (const e of ALL) {
    const m = figureOf(e)!.motion, all = film(m, 40);
    for (const s of SIDES) {
      const plan = m.nodes.map((n) => n.leg[s]);
      if (!plan.every((l) => l.kind === 'stand' && l.spot === plan[0].spot)) continue;
      checked++;
      const ball = (k: Moment) => { const l = k.body[`leg${s}`].end, f = k.body[`foot${s}`]; return plan[0].rests ? l : mad(mad(l, f.dir, 12.5), f.up, -6.2); }, level = (k: Moment) => { const f = k.body[`foot${s}`]; return norm([f.dir[0] + f.toes[0], 0, f.dir[2] + f.toes[2]]); };
      for (const k of all) { near(dist(ball(k), ball(all[0])), 0, 0.5, `${e.id}: foot ${s} moves`); near(angle(level(k), level(all[0])) * DEG, 0, 1, `${e.id}: foot ${s} turns`); }
    }
  }
  assert.ok(checked > 300, `${checked} feet`);
});

test('hands stay closed around the bar, at one grip width, and hands on the floor stay where they are', () => {
  let bars = 0, floors = 0;
  for (const e of ALL) {
    const m = figureOf(e)!.motion, all = film(m, 40);
    if (m.bar && !m.mech.around && !m.mech.crook) { bars++; for (const k of all) { const { armL, armR } = k.body; near(dist(armL.end, armR.end), 2 * m.bar.half, 1.3, `${e.id}: grip width`); if (m.equipment === 'barbell') for (const a of [armL, armR]) assert.ok(off(a.end, k.held!.a, k.held!.b) < 1.5, `${e.id}: ${off(a.end, k.held!.a, k.held!.b).toFixed(1)} cm from the bar`); } }
    for (const s of SIDES) { const plan = m.nodes.map((n) => n.arm[s]); if (!plan.every((a) => a.on === 'world' && a.spot === plan[0].spot)) continue; floors++; for (const k of all) near(dist(k.body[`arm${s}`].end, all[0].body[`arm${s}`].end), 0, 1.2, `${e.id}: hand ${s} moves`); }
  }
  assert.ok(bars > 50 && floors > 50, `${bars} bars, ${floors} hands`);
});

test('no joint bends further than that of a person', () => {
  for (const e of ALL) for (const k of film(figureOf(e)!.motion, 30)) {
    const b = k.body;
    for (const s of SIDES) {
      const leg = b[`leg${s}`], arm = b[`arm${s}`], thigh = norm(sub(leg.mid, leg.root)), shin = norm(sub(leg.end, leg.mid)), upper = norm(sub(arm.mid, arm.root)), fore = norm(sub(arm.wrist, arm.mid)), hand = b[`hand${s}`];
      assert.ok(angle(thigh, shin) * DEG < RANGE.knee + 3, `${e.id}: knee ${s} ${(angle(thigh, shin) * DEG).toFixed(0)}`);
      assert.ok(angle(upper, fore) * DEG < RANGE.elbow + 8, `${e.id}: elbow ${s} ${(angle(upper, fore) * DEG).toFixed(0)}`);
      assert.ok(angle(fore, hand.dir) * DEG < (hand.shape === 'fist' ? RANGE.wristBack : 105), `${e.id}: wrist ${s} ${(angle(fore, hand.dir) * DEG).toFixed(0)}`);
      const up = 90 - angle(mad([0, 0, 0], shin, -1), b[`foot${s}`].dir) * DEG;
      assert.ok(up < RANGE.ankleUp + 13 && up > -80, `${e.id}: ankle ${s} ${up.toFixed(0)}`);
      // Knees bend forwards and elbows backwards: what they point to is on the right side of the straight line.
      if (angle(thigh, shin) > 0.3) assert.ok(dot(cross(thigh, shin), b.pelvis) > -0.35, `${e.id}: knee ${s} bends the wrong way`);
    }
  }
});

test('everything moves smoothly: no jumps, no sudden starts, no spinning hands', () => {
  for (const e of ALL) {
    const m = figureOf(e)!.motion, n = 240, all = film(m, n), dt = m.seconds / n, quick = m.mech.kind === 'jump' || m.mech.kind === 'cycle' || m.mech.kind === 'swing' || !!m.mech.beats;
    const marks = (k: Moment): V3[] => [k.body.hip, k.body.neck, k.body.head, ...limbs(k.body).flatMap(([, , mid, end]) => [mid, end]), k.body.armL.end, k.body.armR.end];
    const p = all.map(marks);
    for (let i = 1; i < n; i++) for (let j = 0; j < p[0].length; j++) {
      const speed = dist(p[i][j], p[i - 1][j]) / dt, kick = len(sub(sub(p[i + 1][j], p[i][j]), sub(p[i][j], p[i - 1][j])));
      assert.ok(speed < (quick ? 1400 : 360), `${e.id}: point ${j} moves ${speed.toFixed(0)} cm/s at ${(i / n).toFixed(2)}`);
      // A change of speed from one picture to the next; a jump in the movement shows as many centimetres.
      assert.ok(kick < (quick ? 6.5 : 2.2), `${e.id}: point ${j} jerks by ${kick.toFixed(2)} cm at ${(i / n).toFixed(2)}`);
    }
    p[0].forEach((v, j) => near(dist(v, p[n][j]), 0, 1.2, `${e.id}: point ${j} between two repetitions`));
    for (let i = 1; i <= n; i++) for (const s of SIDES) { const turn = (angle(all[i].body[`hand${s}`].palm, all[i - 1].body[`hand${s}`].palm) * DEG) / dt; assert.ok(turn < (quick ? 1900 : 900), `${e.id}: hand ${s} turns ${turn.toFixed(0)} degrees a second`); }
  }
});

test('the bar of a Smith machine goes straight up and down', () => {
  const smith = ALL.filter((e) => /smith-machine/.test(e.id));
  assert.ok(smith.length >= 5);
  for (const e of smith) { const m = figureOf(e)!.motion, z = film(m, 24).map((k) => (k.held!.a[2] + k.held!.b[2]) / 2); assert.ok(m.bar?.rail != null && Math.max(...z) - Math.min(...z) < 0.6, `${e.id}: ${(Math.max(...z) - Math.min(...z)).toFixed(1)} cm`); }
});

test('people who stand keep their weight over their feet', () => {
  for (const e of ALL) {
    const m = figureOf(e)!.motion;
    // A bar between rails carries part of the weight sideways, so the feet may stand in front of it.
    if (!m.standing || m.bar?.rail != null || m.nodes.some((n) => SIDES.some((s) => n.leg[s].kind !== 'stand' || n.leg[s].spot !== m.nodes[0].leg[s].spot || n.leg[s].rests))) continue;
    for (const k of film(m, 24)) {
      const c = centreOfMass(k.body, weights(m, k)), feet = SIDES.flatMap((s) => { const a = k.body[`leg${s}`].end, f = k.body[`foot${s}`]; return [mad(mad(a, f.dir, 12.5), f.up, -6.2), mad(a, f.dir, -5)]; });
      for (const i of [0, 2]) assert.ok(c[i] > Math.min(...feet.map((p) => p[i])) - 1 && c[i] < Math.max(...feet.map((p) => p[i])) + 1, `${e.id}: falls over`);
    }
  }
});

test('movements have their own tempo: down slower than up, and a jump is a throw', () => {
  for (const id of ['barbell-back-squat', 'barbell-bench-press', 'pull-up', 'dumbbell-bicep-curl', 'romanian-deadlift', 'dumbbell-lateral-raise']) { const m = fig(id).motion, time = (t: 'lower' | 'lift') => m.strokes.filter((s) => s.type === t).reduce((a, s) => a + s.time, 0); assert.ok(time('lower') > time('lift') * (id === 'dumbbell-bicep-curl' ? 0.8 : 1.1), id); assert.ok(m.seconds > 2.8 && m.seconds < 6.5, `${id}: ${m.seconds}`); }
  assert.ok(new Set(ALL.map((e) => figureOf(e)!.motion.seconds.toFixed(2))).size > 20, 'exercises differ in tempo');
  const m = fig('jump-squat').motion, top = m.nodes.findIndex((x) => x.flies), up = m.times[top - 1], down = m.times[top + 1], n = 20, h = Array.from({ length: n + 1 }, (_, i) => poseAt(m, up + ((down - up) * (i + 0.5)) / (n + 1)).body.hip[1]), dt = ((down - up) * m.seconds) / (n + 1);
  for (let i = 1; i < n; i++) near(-(h[i + 1] - 2 * h[i] + h[i - 1]) / dt / dt, 981, 260, 'falls like everything falls');
});

test('repetitions are alike but not the same', () => {
  for (const id of ['barbell-back-squat', 'dumbbell-bicep-curl', 'push-up']) { const m = fig(id).motion, far = Math.max(...MOMENTS.map((t) => dist(poseAt(m, t).body.neck, poseAt(m, 1 + t).body.neck))); assert.ok(far > 0.05 && far < 3.5, `${id}: ${far}`); }
});

test('the barbell of a back squat lies on the back, not in front of the neck', () => {
  const m = fig('barbell-back-squat').motion;
  for (const t of MOMENTS) { const { body: b, held } = poseAt(m, t); assert.ok(dot(sub(mix(held!.a, held!.b, 0.5), b.neck), frontOf(b)) < -5, `at ${t}`); }
});

test('the redrawn core lifts match their exercises', () => {
  for (const id of REDRAWN_IDS) { const e = byId(id), r = redrawn(id, e.poses); assert.ok(r, id); assert.equal(r.poses.length, e.poses.length); assert.deepEqual(r.poses.map((p) => p.label), e.poses.map((p) => p.label)); }
  assert.equal(redrawn('push-up', []), null);
  assert.equal(redrawn('constructor', byId('push-up').poses), null);
  assert.equal(redrawn(undefined, byId('push-up').poses), null);
});

test('movements written out in more positions use the names and equipment of their exercises', () => {
  for (const id of SEQUENCE_IDS) { const e = byId(id), r = sequence(id, e.poses, e.sidePoses); assert.ok(r, id); assert.equal(r.poses.length, r.sidePoses.length); const names = e.poses.map((p) => p.label); assert.ok(r.poses.every((p) => names.includes(p.label)) && names.every((n) => r.poses.some((p) => p.label === n)), id); const { mech, nodes } = figureOf(e)!.motion; assert.ok(!mech.flow || mech.flow.length === nodes.length, `${id}: a time for every position`); }
  assert.equal(sequence('burpee', [], []), null);
  assert.equal(sequence('constructor', byId('burpee').poses, byId('burpee').sidePoses), null);
  assert.equal(sequence('burpee', byId('burpee').poses, undefined), null);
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
    const f = fig(id), camera = f.cameras.angle, lit = [0, f.peak].flatMap((t) => drawFigure(f.motion, t, { camera, roles: f.roles }).filter((s) => s.muscle && f.roles.get(s.muscle) === 'primary').map((s) => ({ ...s, t })));
    const found = lit.filter((s) => { const p = points(s.d), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0; return [0.3, 0.5, 0.7].some((i) => [0.3, 0.5, 0.7].some((j) => muscleAt(f, s.t, camera, x0 + w * i, y0 + h * j, 0) === s.muscle)); });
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
  for (const t of MOMENTS) for (const [, root, mid, , a] of limbs(poseAt(flat.motion, t).body)) near(dist(root, mid), a, 0.1, 'flat figure');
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
