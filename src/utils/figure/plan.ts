/**
 * From key positions to a plan for the movement: where the body touches something and for how long, what each hand and foot does, in which
 * order the positions follow each other, where the movement turns and where it only passes through, and how long everything takes.
 *
 * This is worked out once per exercise. `motion.ts` then gives the body at any moment.
 */
import type { StickPose } from '../../types/repwise.ts';
import { onStep, readKeys, stepsOf, support, type Anchored, type Key, type Prop, type RawLimb, type Readable } from './keys.ts';
import { mechanicsOf, perKey, type Mechanics, type Palm } from './mechanics.ts';
import { BODY, FOOT, GROUND, RAD, RANGE, SIDES, ballOf, bendOf, chestFrame, footAt, frontOf, hipFront, hipJoint, into, palmOf, pelvisFrame, reach, rollOf, shoulderJoint, span, trunkOf, upperOf, type Foot, type Side, type Trunk } from './skeleton.ts';
import { add, angle, carry, clamp, cross, dist, dot, len, mad, mix, mul, norm, perp, reject, smooth, spin, sub, turnAbout, type V3 } from './vec.ts';

export interface ArmPlan {
  /** What the hand holds on to: a place that does not move (floor, bar, bench), the chest, the hips, or only the weight. */
  on: 'world' | 'chest' | 'pelvis' | 'free';
  /** Hands in the same spot do not move from one position to the next. */
  spot: number;
  /** Place of the hand, in the axes of what it holds on to. */
  at: V3;
  /** Seen from the shoulder: the direction to the hand, the bend of the elbow, and where the elbow points. */
  dir: V3; bend: number; pole: V3;
  /** Forearm rotation and backward bend of the wrist, in radians. */
  roll: number; back: number;
  /** Drawn straight: it hangs or props without bending. */
  straight: boolean;
  /** Middle of the hand when it is in its place. */
  end: V3;
  /** The palm lies on the floor, a bench or a wall: the fingers point this way, and the palm faces `press`. */
  flat: V3 | null; press: V3;
  /** The elbow rests on the floor. */
  elbow: V3 | null;
}
export interface LegPlan {
  kind: 'stand' | 'kneel' | 'air' | 'plate';
  spot: number;
  /** Standing: the ball of the foot, the level direction of the foot, and how far the heel is up (radians). */
  ball: V3; ahead: V3; sky: V3; heel: number;
  /** Kneeling: knee and ankle stay on the floor. */
  knee: V3;
  ankle: V3;
  /** Seen from the hip, for a leg in the air. */
  dir: V3; bend: number; pole: V3;
  foot: Foot;
  /** The foot lies on its top side: it stays as it is. */
  rests?: boolean;
}
export interface Node {
  label: string; phase: StickPose['phase'];
  hip: V3; up: V3; shoulders: V3; pelvis: V3; head: V3;
  fold: number; lean: number; shrug: number;
  arm: Record<Side, ArmPlan>; leg: Record<Side, LegPlan>;
  props: Prop[]; held: Anchored | null;
  /** Nothing touches the floor. */
  flies: boolean;
  /** Hands, ankles and knees as drawn, for what is attached to them. */
  grip: Record<Side, V3>; ankle: Record<Side, V3>; knee: Record<Side, V3>;
}
export interface Stroke {
  /** Positions on the way, from one turning point to the next, and how far along each one is (0-1). */
  list: number[]; at: number[];
  /** When it starts (after the rest before it) and how long it takes, as shares of the repetition. */
  start: number; time: number;
  type: 'lower' | 'lift';
  /** Runs back to the start, so what went first on the way out comes last. */
  back: boolean;
  /** Runs through all positions and back to the first without stopping: jumps, steps and other things done at a steady beat. */
  loop?: boolean;
}
export type Joint = 'wrL' | 'wrR' | 'anL' | 'anR' | 'knL' | 'knR';
export interface Plan {
  nodes: Node[]; strokes: Stroke[];
  /** Length of a repetition at normal speed. */
  seconds: number;
  /** When each position is reached, 0-1. */
  times: number[];
  mech: Mechanics;
  equipment: NonNullable<StickPose['equipment']>;
  /** A bar that both hands share: half the grip width, and what carries it. */
  bar: {
    half: number; on: 'hands' | 'chest' | 'pelvis' | 'world'; at: V3; axis: V3; length: number;
    /** In front of the body, or behind it. */
    side: 1 | -1;
    /** Which side of the bar each palm is on; null for handles that do not lie across the palm (rope, V-handle). */
    turn: Record<Side, 1 | -1> | null;
    /** A bar between rails goes straight up and down at this depth. */
    rail: number | null;
  } | null;
  binds: Array<[Joint | null, Joint | null]>;
  /** A dumbbell that the data drew as loose parts: the hand that holds it, and the parts it replaces. */
  single: Side | null; loose: Set<number>;
  /** The end of a lever or cable between both hands: they hold a handle across it. */
  yoke: boolean;
  steps: Set<number>;
  /** Both hands hold one weight. */
  shared: boolean;
  /** Each hand stays on its own side of the body. */
  apart: boolean;
  /** And they hold it in front of the hips or the belly. */
  before: boolean;
  /** The arms only carry: they hang straight down from the shoulders all the time. */
  hang: boolean;
  /** Nothing but the hands and feet touches anything, so balance matters. */
  standing: boolean;
  /** Hands that are closed around something. */
  fists: Record<Side, boolean>;
}

const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0];
const flip = (v: V3): V3 => [-v[0], v[1], v[2]];
const level = (v: V3): V3 => [v[0], 0, v[2]];

// ---------- cleaning up the drawing ----------
/** Exercises that are the same on both sides were not always drawn so. Small differences between left and right are averaged out. */
function even(keys: Key[]): void {
  const pair = (a: V3, b: V3) => dist(flip(a), b) < 8;
  const same = keys.every((k) => Math.abs(k.hip[0]) < 3 && Math.abs(k.up[0]) < 0.06 && Math.abs(k.shoulders[1]) + Math.abs(k.shoulders[2]) < 0.12 && Math.abs(k.pelvis[2]) < 0.2 && pair(k.arm.L.end, k.arm.R.end) && pair(k.arm.L.mid, k.arm.R.mid) && pair(k.leg.L.end, k.leg.R.end) && pair(k.leg.L.mid, k.leg.R.mid));
  if (!same) return;
  for (const k of keys) {
    k.hip = [0, k.hip[1], k.hip[2]]; k.up = norm([0, k.up[1], k.up[2]]); k.shoulders = X; k.pelvis = X; k.neck = mad(k.hip, k.up, BODY.torso); k.head = [0, k.head[1], k.head[2]];
    for (const p of [k.arm, k.leg]) {
      const half = (f: (l: RawLimb) => V3): V3 => mix(f(p.R), flip(f(p.L)), 0.5), root = half((l) => l.root), mid = half((l) => l.mid), end = half((l) => l.end), pole = p.L.pole && p.R.pole ? norm(half((l) => l.pole!)) : p.L.pole ? flip(p.L.pole) : p.R.pole, bend = (p.L.bend + p.R.bend) / 2;
      p.R = { root, mid, end, pole, bend }; p.L = { root: flip(root), mid: flip(mid), end: flip(end), pole: pole && flip(pole), bend };
    }
  }
}

/** Moves everything above the feet by `v`; hands that hold on to something stay there. */
function shift(k: Key, v: V3, held: Record<Side, boolean>): void {
  const by = (p: V3) => add(p, v);
  k.hip = by(k.hip); k.neck = by(k.neck); k.head = by(k.head);
  for (const s of SIDES) {
    const l = k.leg[s], root = by(l.root), a = k.arm[s], top = by(a.root);
    k.leg[s] = { ...l, root, mid: mix(root, l.end, 0.5), bend: bendOf(BODY.thigh, dist(root, l.end)) };
    k.arm[s] = held[s] ? { ...a, root: top, bend: bendOf(30, dist(top, a.end)) } : { ...a, root: top, mid: by(a.mid), end: by(a.end) };
  }
  if (k.held && !held.L) k.held = { a: by(k.held.a), b: by(k.held.b) };
}
/**
 * Somebody who stands upright has straight knees. A hip drawn a centimetre or two too low bends them by as much as 30 degrees. Where the
 * bend matters (a hinge is not a squat) the exercise says how much it is.
 */
function upright(keys: Key[], steps: Set<number>, mech: Mechanics): void {
  const { knees } = mech, feet = knees ? { L: legsOf(keys, mech, steps, 'L'), R: legsOf(keys, mech, steps, 'R') } : null;
  const fixed = (s: Side) => keys.every((k) => dist(k.arm[s].end, keys[0].arm[s].end) < 3) && keys.some((k) => dist(k.hip, keys[0].hip) > 5), held = { L: fixed('L'), R: fixed('R') };
  keys.forEach((k, i) => {
    const asked = knees?.[i], legs = SIDES.map((s) => (feet ? { ...k.leg[s], end: feet[s][i].ankle } : k.leg[s])).filter((l) => asked !== undefined || l.end[1] - support(steps, k.props, l.end) < 9);
    if (!legs.length || (asked === undefined && (k.up[1] < 0.93 || legs.some((l) => l.bend > 0.62 || l.end[1] > k.hip[1] - 60)))) return;
    // Up, or along the back when it rests on something that leans.
    const way: V3 = k.up[2] < -0.3 ? k.up : Y, want = span(BODY.thigh, asked === undefined ? 0.07 : asked * RAD), rise = Math.min(...legs.map((l) => { const d = sub(l.root, l.end), up = dot(d, way); return Math.sqrt(Math.max(0, up * up - dot(d, d) + want * want)) - up; }));
    if (asked === undefined && (rise <= 0.05 || rise > 4.5)) return;
    shift(k, mul(way, rise), held);
  });
}
/** Somebody who hangs needs room under the feet: the bar goes up, and everything that hangs on it. What stands on the floor stays on it. */
function lifted(keys: Key[]): void {
  const low = Math.min(...keys.flatMap((k) => SIDES.map((s) => k.leg[s].end[1]))), by = 21 - low;
  if (by <= 0) return;
  const up = (v: V3): V3 => [v[0], v[1] + by, v[2]], all = (l: RawLimb): RawLimb => ({ ...l, root: up(l.root), mid: up(l.mid), end: up(l.end) });
  for (const k of keys) {
    k.hip = up(k.hip); k.neck = up(k.neck); k.head = up(k.head); k.arm = { L: all(k.arm.L), R: all(k.arm.R) }; k.leg = { L: all(k.leg.L), R: all(k.leg.R) };
    k.props = k.props.map((p) => ({ ...p, a: p.a[1] > 6 ? up(p.a) : p.a, b: p.b[1] > 6 ? up(p.b) : p.b }));
    if (k.held) k.held = { a: up(k.held.a), b: up(k.held.b) };
  }
}
/** Arms that only carry something. */
const carries = (keys: Key[]): boolean => keys.every((k) => SIDES.every((s) => { const a = k.arm[s], d = norm(sub(a.end, a.root)); return a.bend < 0.72 && d[1] < -0.86; }));

/** An elbow cannot fold completely. Hands drawn inside the shoulder move out: along the bar, or to the front of the shoulder. */
const ROOM = 16;
function unfold(keys: Key[], bar: boolean): void {
  const tight = (k: Key, s: Side) => dist(k.arm[s].end, k.arm[s].root) < ROOM;
  if (!keys.some((k) => SIDES.some((s) => tight(k, s)))) return;
  if (bar) {
    // One grip width for the whole exercise.
    const need = Math.max(...keys.flatMap((k) => SIDES.map((s) => { const a = k.arm[s], x = norm(sub(k.arm.R.end, k.arm.L.end), X), d = sub(a.end, a.root), side = dot(d, x), rest2 = dot(d, d) - side * side; return Math.sqrt(Math.max(0, ROOM * ROOM - rest2)) + Math.abs(dot(sub(a.root, mix(k.arm.L.end, k.arm.R.end, 0.5)), x)); })));
    for (const k of keys) { const x = norm(sub(k.arm.R.end, k.arm.L.end), X), c = mix(k.arm.L.end, k.arm.R.end, 0.5), half = Math.max(need, dist(k.arm.L.end, k.arm.R.end) / 2); k.arm.L = { ...k.arm.L, end: mad(c, x, -half) }; k.arm.R = { ...k.arm.R, end: mad(c, x, half) }; }
  } else for (const k of keys) for (const s of SIDES) if (tight(k, s)) {
    const a = k.arm[s], front = norm(cross(k.shoulders, k.up)), way = norm(add(add(sub(a.end, a.root), mul(k.shoulders, s === 'L' ? -4 : 4)), mul(front, 7)));
    k.arm[s] = { ...a, end: mad(a.root, way, ROOM) };
  }
  for (const k of keys) for (const s of SIDES) { const a = k.arm[s], way = norm(sub(a.end, a.root)), out = reject(sub(a.mid, a.root), way); k.arm[s] = { ...a, bend: bendOf(30, dist(a.end, a.root)), pole: len(out) > 1.2 ? norm(out) : a.pole }; }
}

/** Where elbows or knees point when a limb is straight: as in the nearest position where it is bent, turned along with the limb. */
function poles(limbs: RawLimb[], rest: (i: number, dir: V3) => V3): V3[] {
  const dirs = limbs.map((l) => norm(sub(l.end, l.root), [0, -1, 0])), n = limbs.length, known = limbs.map((l) => (l.pole && l.bend > 0.22 ? l.pole : null));
  return limbs.map((_, i) => {
    if (known[i]) return perp(known[i]!, dirs[i]);
    for (let d = 1; d < n; d++) for (const j of [i - d, i + d]) { const k = (j + n * 2) % n; if (known[k] && angle(dirs[k], dirs[i]) < 2) return perp(carry(known[k]!, dirs[k], dirs[i]), dirs[i]); }
    return perp(rest(i, dirs[i]), dirs[i]);
  });
}

// ---------- contacts ----------
interface Spots { ids: number[]; at: V3[] }
/** Positions close to each other are one place. */
function spotsOf(points: Array<V3 | null>, near: number): Spots {
  const at: V3[] = [], n: number[] = [], ids = points.map((p) => {
    if (!p) return -1;
    let k = at.findIndex((q) => dist(mul(q, 1 / 1), p) < near);
    if (k < 0) { at.push(p); n.push(1); return at.length - 1; }
    at[k] = mix(at[k], p, 1 / (n[k] + 1)); n[k]++;
    return k;
  });
  return { ids, at };
}

/** Forward for the feet: where the pelvis faces; lying on the back, away from the body; face down, towards the head. */
function forwardOf(k: Key, ankle: V3): V3 {
  const front = norm(cross(k.pelvis, k.up));
  if (Math.abs(front[1]) < 0.75) return norm(level(front), [0, 0, 1]);
  return front[1] > 0 ? norm(level(sub(ankle, k.hip)), [0, 0, 1]) : norm(level(k.up), [0, 0, 1]);
}

const FRONT_KNEE = 25 * RAD;
function legsOf(keys: Key[], mech: Mechanics, steps: Set<number>, side: Side): LegPlan[] {
  const sign = side === 'L' ? -1 : 1, n = keys.length, limbs = keys.map((k) => k.leg[side]);
  const fronts = keys.map((k) => norm(cross(k.pelvis, k.up)));
  // A knee never bends backwards, whatever the drawing says.
  limbs.forEach((l, i) => { if (l.pole && dot(cross(norm(sub(l.mid, l.root)), norm(sub(l.end, l.mid))), keys[i].pelvis) < -0.12) l.pole = null; });
  const ways = poles(limbs, (i, dir) => { const bend = cross(dir, keys[i].pelvis); return len(bend) > 0.35 ? norm(bend) : fronts[i]; });
  const base = limbs.map((l, i) => support(steps, keys[mech.heel ? 0 : i].props, mech.heel ? limbs[0].end : l.end)), shin = limbs.map((l) => norm(sub(l.end, l.mid))), high = limbs.map((l, i) => l.end[1] - base[i]);

  // ---- kneeling
  const knees = limbs.map((l) => l.mid);
  if (knees.every((k, i) => k[1] < 12 && dist(k, knees[0]) < 9 && keys[i].hip[1] > 11 && keys[i].hip[1] > k[1] + 3 && limbs[i].bend > 0.25 + (keys[i].up[1] < 0.5 ? 0 : 0.6))) {
    const k = knees.reduce((a, b) => add(a, mul(b, 1 / n)), [0, 0, 0] as V3), knee: V3 = [k[0], GROUND + 5.4 + (k[1] > 5 ? k[1] - 1 : 0), k[2]], mean = norm(shin.reduce((a, b) => add(a, b), [0, 0, 0] as V3)), floor = mean[1] < 0.35;
    const back = norm(level(mean), [0, 0, -1]), ankle = floor ? mad(knee, norm([back[0], (GROUND + 5 - knee[1]) / 42 + (knee[1] > 3 ? 0.07 : 0), back[2]]), BODY.shin) : mad(knee, mean, BODY.shin), dir = norm(sub(ankle, knee)), foot: Foot = { dir: norm(add(dir, mul(Y, -0.27))), up: Y, toes: dir };
    foot.up = perp(mul(Y, -1), foot.dir);
    if (!floor) Object.assign(foot, freeFootOf(mean, ways[0], { ...mech, point: 48 }, 0));
    return keys.map((key, i) => ({ kind: 'kneel', spot: 0, ball: ankle, ahead: mul(back, -1), sky: Y, heel: 0, knee, ankle, dir: norm(sub(ankle, limbs[i].root)), bend: limbs[i].bend, pole: ways[i], foot }) satisfies LegPlan);
  }

  // ---- pressed against a plate
  if (mech.feet === 'plate' && limbs.some((l, i) => keys[i].props.some((p) => Math.abs(p.a[0] - p.b[0]) > 20 && p.h < 12 && Math.hypot(p.a[1] - l.end[1], p.a[2] - l.end[2]) < 24))) {
    const rows = keys[0].props.filter((p) => p.kind === 'furniture' && Math.abs(p.a[0] - p.b[0]) > 20 && p.h < 12 && Math.hypot(p.a[1] - limbs[0].end[1], p.a[2] - limbs[0].end[2]) < 34).filter((p, _, all) => p.h === all[0].h), a = rows[0]?.a, b = rows[rows.length - 1]?.a;
    let dir = rows.length > 2 ? norm([0, b[1] - a[1], b[2] - a[2]]) : perp(ways[0], norm(shin.reduce((s, v) => add(s, v), [0, 0, 0] as V3)));
    if (dot(dir, ways[0]) < 0 || (Math.abs(dot(dir, ways[0])) < 0.2 && dir[1] < 0)) dir = mul(dir, -1);
    const up = perp(sub(keys[0].hip, limbs[0].end), dir), out = spin(dir, up, 0), foot: Foot = { dir: out, up, toes: out };
    // As high on the plate as the ankles need it, so that the heels can stay down.
    const bent = (by: number) => Math.max(...limbs.map((l, i) => { const end = mad(l.end, out, by), q = reach(l.root, end, BODY.thigh, BODY.shin, ways[i]); return 90 - angle(norm(sub(q.mid, q.end)), out) / RAD; }));
    let by = 0;
    while (by < 14 && bent(by) > 43) by++;
    for (const l of limbs) { l.end = mad(l.end, out, by); l.bend = bendOf(BODY.thigh, dist(l.root, l.end)); }
    return keys.map((_, i) => { const heel = (perKey(mech.heel, i) ?? 0) * RAD; if (!heel && !Array.isArray(mech.heel)) return { kind: 'plate', spot: -1, ball: [0, 0, 0], ahead: out, sky: up, heel: 0, knee: limbs[i].mid, ankle: limbs[i].end, dir: norm(sub(limbs[i].end, limbs[i].root)), bend: limbs[i].bend, pole: ways[i], foot } satisfies LegPlan; const ball = ballOf(limbs[0].end, foot), f = footAt(ball, out, up, heel); return { kind: 'stand', spot: 0, ball, ahead: out, sky: up, heel, knee: limbs[i].mid, ankle: f.ankle, dir: norm(sub(f.ankle, limbs[i].root)), bend: limbs[i].bend, pole: ways[i], foot: f.foot } satisfies LegPlan; });
  }

  // ---- the top of the rear foot lies on a bench
  if (mech.laces && limbs.every((l) => l.end[1] > 25)) {
    const a = limbs.reduce((v, l) => add(v, mul(l.end, 1 / n)), [0, 0, 0] as V3), way = norm(level(shin.reduce((v, d) => add(v, d), [0, 0, 0] as V3)), [0, 0, -1]), foot: Foot = { dir: norm(add(way, [0, -0.2, 0])), up: Y, toes: way };
    foot.up = perp([0, -1, 0], foot.dir);
    return keys.map((_, i) => ({ kind: 'stand', spot: 0, ball: a, ahead: way, sky: Y, heel: 0, rests: true, knee: limbs[i].mid, ankle: a, dir: norm(sub(a, limbs[i].root)), bend: limbs[i].bend, pole: ways[i], foot }) satisfies LegPlan);
  }

  // ---- standing on it: the sole or the ball of the foot carries weight
  // The leg that does the exercise while the other one carries.
  const path = (s: Side) => keys.reduce((m, k) => Math.max(m, dist(k.leg[s].end, keys[0].leg[s].end)), 0), other = side === 'L' ? 'R' : 'L', swings = mech.swings && (path(side) > path(other) + 3 || keys.every((k) => k.leg[side].end[1] > k.leg[other].end[1] + 8));
  // It swings from the hip: straight, to the height that was drawn.
  if (swings && mech.straight) for (const l of limbs) { const d = sub(l.end, l.root), far = span(BODY.thigh, 0.12), flat = level(d), y = clamp(d[1], -far + 0.3, far), out = norm(len(flat) > 1 ? flat : mul(keys[0].pelvis, sign)); l.end = add(l.root, add([0, y, 0], mul(out, Math.sqrt(far * far - y * y)))); l.bend = 0.12; l.pole = null; }
  const stands = limbs.map((l, i) => mech.feet !== 'air' && !swings && mech.heel !== null || mech.feet !== 'air' && !swings && !mech.air.includes(i) && high[i] > -2.5 && high[i] < 19.5 && (keys[i].hip[1] > l.end[1] + (fronts[i][1] > 0.75 ? 2 : 9) || (fronts[i][1] < -0.5 && base[i] > 10)) && !(fronts[i][1] > 0.75 && shin[i][1] > -0.5) && !(high[i] > 8.6 && shin[i][1] > 0.45));
  const ahead = limbs.map((l, i) => {
    const f = forwardOf(keys[i], l.end), other = keys[i].leg[side === 'L' ? 'R' : 'L'].end, split = Math.abs(dot(sub(l.end, other), f)) > 24, wide = Math.abs(dot(sub(l.end, keys[i].hip), cross(Y, f)));
    const out = ways[i] && limbs[i].bend > FRONT_KNEE && Math.abs(fronts[i][1]) < 0.75 ? turnAbout(f, level(ways[i]), Y) * sign : ((wide - 9) * 1.1 + 5) * RAD;
    return { f, turn: clamp(out, -4 * RAD, (split ? 9 : 38) * RAD), weight: limbs[i].bend };
  });
  const heelOf = (i: number): number => {
    if (mech.heel !== null) return perKey(mech.heel, i)! * RAD;
    const steep = Math.asin(clamp(high[i] / Math.hypot(FOOT.ball, FOOT.height), -1, 1)) - Math.atan2(FOOT.height, FOOT.ball), toe = perp(level(ahead[i].f), shin[i], mul(Y, -1)), t = dot(toe, Y) > 0.2 && shin[i][1] > -0.3 ? mul(toe, -1) : toe, shallow = clamp(Math.atan2(-t[1], dot(t, ahead[i].f)), 0, 84 * RAD);
    const k = high[i] > 8.6 ? 1 - smooth(-shin[i][1], 0.32, 0.6) : 0;
    return Math.abs(steep) < 4 * RAD && !k ? 0 : steep + (shallow - steep) * k;
  };
  // An ankle bends only so far: beyond that the heel comes up.
  const heels = limbs.map((_, i) => { if (!stands[i]) return 0; const h = heelOf(i), a = ahead[i], way = spin(a.f, Y, a.turn * sign), most = (90 - (fronts[i][1] < -0.6 ? 20 : RANGE.ankleUp)) * RAD, s = shin[i], flat = dot(s, way), now = Math.atan2(-s[1], -flat); return mech.heel ? h : Math.max(h, clamp(most - now, 0, 96 * RAD)); });
  const firsts = limbs.map((l, i) => (stands[i] ? l.end : null)), rough = spotsOf(firsts.map((p) => p && [p[0], 0, p[2]] as V3), mech.feet === 'stay' ? 40 : 8);
  // One direction for as long as the foot stays in its place: that of the position where the knee is bent most.
  const turnOf = rough.at.map((_, s) => { const mine = limbs.map((_l, i) => i).filter((i) => rough.ids[i] === s), best = mine.reduce((a, b) => (ahead[b].weight > ahead[a].weight ? b : a)); return spin(ahead[best].f, Y, ahead[best].turn * sign); });
  const balls = limbs.map((l, i) => { if (!stands[i]) return null; const dir = turnOf[rough.ids[i]], f = footAt([0, 0, 0], dir, Y, heels[i]), b = sub(l.end, f.ankle); return [b[0], base[i], b[2]] as V3; });
  const placed = rough.at.map((_, s) => { const mine = balls.filter((b, i) => b && rough.ids[i] === s) as V3[]; return mul(mine.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / mine.length); });
  // On the heels with the toes up: then the heel is what touches the floor.
  if (heels.every((h, i) => h < 0 && base[i] <= GROUND)) placed.forEach((p, s) => { placed[s] = [p[0], p[1] + (FOOT.ball + FOOT.heel) * Math.sin(-heels[0]), p[2]]; });
  return keys.map((_, i): LegPlan => {
    const l = limbs[i], pole = ways[i];
    if (!stands[i]) { const foot = freeFootOf(shin[i], pole, mech, i); return { kind: 'air', spot: -1, ball: l.end, ahead: ahead[i].f, sky: Y, heel: 0, knee: l.mid, ankle: l.end, dir: norm(sub(l.end, l.root)), bend: l.bend, pole, foot }; }
    const s = rough.ids[i], dir = turnOf[s], f = footAt(placed[s], dir, Y, heels[i]), h = level(pole), flat = len(h);
    // Knees go the way the feet point.
    const over = flat > 0.35 && Math.abs(fronts[i][1]) < 0.75 ? norm(add(mul(dir, flat), [0, pole[1], 0])) : pole;
    return { kind: 'stand', spot: s, ball: placed[s], ahead: dir, sky: Y, heel: heels[i], knee: l.mid, ankle: f.ankle, dir: norm(sub(f.ankle, l.root)), bend: l.bend, pole: over, foot: f.foot };
  });
}
const freeFootOf = (shin: V3, pole: V3, mech: Mechanics, i: number): Foot => { const point = perKey(mech.point, i) * RAD, front = perp(pole, shin), dir = add(mul(front, Math.cos(point)), mul(shin, Math.sin(point))); return { dir, up: perp(mul(shin, -1), dir), toes: dir }; };

/** A weight lies in front of the hips, in the fold above the thighs. */
const onHips = (p: V3): V3 => [p[0], Math.max(p[1], 5), Math.max(p[2], 12.5)];

/** The palm direction that was asked for, in the world. */
function palmWay(p: Exclude<Palm, number>, t: Trunk, side: Side): V3 {
  const f = frontOf(t);
  return p === 'front' ? f : p === 'back' ? mul(f, -1) : p === 'in' ? mul(t.shoulders, side === 'L' ? 1 : -1) : p === 'feet' ? mul(t.chest, -1) : p === 'down' ? [0, -1, 0] : [0, 1, 0];
}

function armsOf(keys: Key[], trunks: Trunk[], mech: Mechanics, equipment: Plan['equipment'], side: Side, hang: boolean, still: (i: number, p: V3) => boolean): ArmPlan[] {
  const sign = side === 'L' ? -1 : 1, limbs = keys.map((k) => (mech.wristOnly ? keys[0] : k).arm[side]), n = keys.length;
  const ways = poles(limbs, (i, dir) => {
    // A hanging arm has its elbow behind it. Lifted to the front it points down, to the side it points back, overhead to the front and out.
    const t = trunks[i], f = frontOf(t), down = mul(t.chest, -1), rest = norm(add(mul(f, -1), mul(t.shoulders, sign * 0.3))), turn = angle(down, dir);
    return turn > 2.4 ? add(mul(f, 0.7), mul(t.shoulders, sign * 0.7)) : carry(perp(rest, down), down, dir);
  });
  // Something racked on the front of the shoulders: the elbows point forward and a little down.
  limbs.forEach((l, i) => { if (perKey(mech.rack, i)) ways[i] = perp(add(add(mul(trunks[i].chest, -0.62), frontOf(trunks[i])), mul(trunks[i].shoulders, sign * 0.06)), norm(sub(l.end, l.root))); });
  const bell = /bell/.test(equipment);
  const planted = limbs.map((l) => l.end[1] < 9 && l.mid[1] > l.end[1] + 6 && l.root[1] > l.end[1] + 14), lying = limbs.map((l) => l.end[1] < 9 && l.mid[1] < 9);
  const wall = mech.surface === 'wall', board = wall || mech.surface === 'bench';
  if (mech.grab || board) { const at = mul(limbs.reduce((v, l) => add(v, l.end), [0, 0, 0] as V3), 1 / n); for (const l of limbs) l.end = at; }
  const spots = spotsOf(limbs.map((l, i) => (mech.grab || board || equipment === 'pullup_bar' || planted[i] || (lying[i] && l.root[1] > 12) || still(i, l.end) ? l.end : null)), 5);
  const near = (f: (t: Trunk) => ReturnType<typeof chestFrame>) => { const p = limbs.map((l, i) => into(f(trunks[i]), l.end)), mean = mul(p.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / n); return p.every((q) => dist(q, mean) < 4.5) ? mean : null; };
  const moves = Math.max(...trunks.map((t) => dist(t.neck, trunks[0].neck) + dist(t.hip, trunks[0].hip))) > 6, free = !hang && spots.ids.every((s) => s < 0);
  const high = moves && free ? near(chestFrame) : null, chest = high && high[1] > -44 ? high : null, low = moves && free && !chest ? near(pelvisFrame) : null, pelvis = low && /bell/.test(equipment) && frontOf(trunks[0])[1] > 0.3 && low[2] > 2 ? onHips(low) : low;
  let last = NaN;
  return keys.map((_, i): ArmPlan => {
    const l = limbs[i], t = trunks[i], pole = ways[i], shrug = perKey(mech.shrug, i), s = spots.ids[i];
    let at = s >= 0 ? spots.at[s] : l.end;
    const flatHand = board || mech.surface === 'floor' || (planted[i] && !bell && !mech.fist && s >= 0);
    if (flatHand && planted[i] && !board) at = [at[0], GROUND + 3.4, at[2]];
    // The data measures from a fixed shoulder; the real one moves with the arm.
    let dir = norm(sub(at, l.root), [0, -1, 0]), bend = l.bend, root = l.root;
    for (let k = 0; k < 3; k++) { root = shoulderJoint(t, side, upperOf(dir, pole, bend), shrug); dir = norm(sub(at, root), [0, -1, 0]); bend = l.pole || l.bend > 0.1 ? bendOf(30, dist(at, root)) : 0; }
    // An arm that was drawn long stays long, also now that the shoulder comes along: the hand goes a little further.
    if (s < 0 && !chest && !pelvis && l.bend < 0.7) { bend = l.bend * (mech.locks ? 0.3 : 0.75); at = mad(root, dir, span(30, bend)); }
    const upper = upperOf(dir, pole, bend), elbow = mad(root, upper, 30), fore = norm(sub(mad(root, dir, span(30, bend)), elbow)), palm = perKey(mech.palm, i);
    let roll = typeof palm === 'number' ? palm * RAD : rollOf(side, fore, perp(pole, dir), palmWay(palm, t, side));
    if (roll < -0.6) roll += Math.PI * 2;
    if (!Number.isNaN(last)) { while (roll - last > Math.PI) roll -= Math.PI * 2; while (last - roll > Math.PI) roll += Math.PI * 2; }
    last = roll;
    const fingers = norm(level(t.chest[1] < -0.45 ? mul(frontOf(t), -1) : Math.abs(frontOf(t)[1]) > 0.6 ? t.chest : add(frontOf(t), t.chest)), [0, 0, 1]);
    return { on: s >= 0 ? 'world' : chest ? 'chest' : pelvis ? 'pelvis' : 'free', spot: s, at: s >= 0 ? at : chest ?? pelvis ?? at, dir, bend, pole: perp(pole, dir), roll, back: perKey(mech.wrist, i) * RAD, straight: mech.locked || limbs[i].bend < 0.5, end: at, flat: !flatHand ? null : wall ? norm([sign * 0.12, 1, 0]) : spin(fingers, Y, sign * mech.fingers * RAD), press: wall ? [0, 0, 1] : [0, -1, 0], elbow: lying[i] && s >= 0 ? [l.mid[0], GROUND + 3.8, l.mid[2]] : null };
  });
}

/** Direction of the forearm as planned. */
const foreOf = (a: ArmPlan): V3 => norm(sub(mul(a.dir, span(30, a.bend)), mul(upperOf(a.dir, a.pole, a.bend), 30)));

// ---------- order and time ----------
const markers = (k: Key): V3[] => [k.hip, k.neck, k.arm.L.mid, k.arm.L.end, k.arm.R.mid, k.arm.R.end, k.leg.L.mid, k.leg.L.end, k.leg.R.mid, k.leg.R.end];
const gap = (a: Key, b: Key): number => { const p = markers(a), q = markers(b); return Math.sqrt(p.reduce((s, v, i) => s + dist(v, q[i]) ** 2, 0)) || 0.001; };
/** What the joints do, as numbers: a hand on an arc changes its direction all the time, but the elbow just goes on bending. */
const joints = (k: Key): number[] => {
  const down = mul(k.up, -1), limb = (l: RawLimb) => { const u = norm(sub(l.mid, l.root)); return [l.bend * 32, angle(u, down) * 32, dot(u, k.shoulders) * 16]; };
  return [k.hip[0], k.hip[1], k.hip[2], Math.atan2(k.up[2], k.up[1]) * 50, k.up[0] * 50, ...limb(k.arm.L), ...limb(k.arm.R), ...limb(k.leg.L), ...limb(k.leg.R)];
};
/** -1 when the movement turns round at `b`, 1 when it goes straight on. */
const onward = (a: Key, b: Key, c: Key): number => { const p = joints(a), q = joints(b), r = joints(c); let d = 0, x = 0, y = 0; q.forEach((v, i) => { const u = v - p[i], w = r[i] - v; d += u * w; x += u * u; y += w * w; }); return d / Math.sqrt(x * y + 1e-9); };
const height = (k: Key): number => (k.hip[1] + k.neck[1]) * 0.35 + (k.leg.L.end[1] + k.leg.R.end[1] + k.leg.L.mid[1] + k.leg.R.mid[1]) * 0.07 + (k.arm.L.end[1] + k.arm.R.end[1]) * 0.1;

function timetable(keys: Key[], mech: Mechanics): Pick<Plan, 'strokes' | 'seconds' | 'times'> {
  const n = keys.length;
  if (n === 1) return { strokes: [], seconds: 4, times: [0] };
  if (mech.flow) {
    const all = mech.flow.reduce((a, b) => a + b, 0), at = [0];
    for (const t of mech.flow) at.push(at[at.length - 1] + t / all);
    return { strokes: [{ list: [...keys.keys(), 0], at, start: 0, time: 1, type: 'lift', back: false, loop: true }], seconds: all, times: at.slice(0, -1) };
  }
  const turns = keys.map((k, i) => mech.turns ? mech.turns.includes(i) : i === 0 || n === 2 || onward(keys[(i + n - 1) % n], k, keys[(i + 1) % n]) < 0.1), stops = turns.flatMap((t, i) => (t ? [i] : []));
  const ways = stops.map((from, k) => { const to = stops[(k + 1) % stops.length], list = [from]; for (let i = from + 1; i % n !== to; i++) list.push(i % n); list.push(to); return list; });
  const known = ways.map((w) => w.slice(1).map((i) => keys[i].phase).find((p) => p === 'Eccentric' || p === 'Concentric'));
  // Out through a position but straight back: then the way back leads through it too.
  const solo = ways.length === 2 && !mech.oneWay;
  if (solo && ways[0].length > 2 && ways[1].length === 2) ways[1] = ways[0].slice().reverse();
  else if (solo && ways[1].length > 2 && ways[0].length === 2) ways[0] = ways[1].slice().reverse();
  const strokes: Stroke[] = [], waits: number[] = [], times: number[] = [];
  let type: Stroke['type'] = 'lower';
  ways.forEach((list, k) => {
    const phase = known[k], before = k > 0 ? strokes[k - 1].type : null, rise = height(keys[list[list.length - 1]]) - height(keys[list[0]]);
    type = phase === 'Eccentric' ? 'lower' : phase === 'Concentric' ? 'lift' : ways.length === 2 && known[1 - k] && !(solo && k === 1 && !known[0]) ? (known[1 - k] === 'Eccentric' ? 'lift' : 'lower') : before && keys[list[list.length - 1]].phase === 'Setup' ? (before === 'lower' ? 'lift' : 'lower') : rise > 0.5 ? 'lift' : 'lower';
    const at = [0];
    for (let i = 1; i < list.length; i++) at.push(at[i - 1] + gap(keys[list[i - 1]], keys[list[i]]));
    strokes.push({ list, at: at.map((v) => v / at[at.length - 1]), start: 0, time: mech.beats?.[k] ?? (type === 'lower' ? mech.lower : mech.lift), type, back: ways.length === 2 && k === 1 });
  });
  strokes.forEach((s, k) => { const into = strokes[(k + strokes.length - 1) % strokes.length].type; waits.push(mech.pauses?.[k] ?? (k === 0 && mech.kind !== 'cycle' ? mech.rest : into === 'lift' ? mech.squeeze : mech.stretch)); });
  const seconds = strokes.reduce((a, s) => a + s.time, 0) + waits.reduce((a, b) => a + b, 0);
  // A repetition begins in the middle of the rest at the start.
  let t = waits[0] / 2;
  strokes.forEach((s, k) => { if (k) t += waits[k]; s.start = t / seconds; t += s.time; s.time /= seconds; });
  strokes.forEach((s, k) => s.list.forEach((node, i) => { if (times[node] === undefined) times[node] = i === 0 ? (k === 0 ? 0 : s.start - waits[k] / seconds / 2) : i === s.list.length - 1 && s.list[i] !== 0 ? s.start + s.time + waits[(k + 1) % strokes.length] / seconds / 2 : s.start + s.time * s.at[i]; }));
  return { strokes, seconds, times };
}

// ---------- all together ----------
export function makePlan(ex: Readable): Plan {
  const { keys, equipment } = readKeys(ex), mech = mechanicsOf(ex), steps = mech.laces ? new Set<number>() : stepsOf(keys);
  even(keys);
  if (mech.feet === 'air' && keys.every((k) => k.hip[1] > 50 && k.up[1] > -0.6 && !SIDES.some((s) => Math.abs(k.leg[s].end[1] - keys[0].leg[s].end[1]) < 0.1 && k.leg[s].end[1] < 1))) lifted(keys);
  upright(keys, steps, mech);
  const hang = equipment !== 'pullup_bar' && equipment !== 'none' && equipment !== 'mat' && carries(keys);
  if (hang) for (const k of keys) for (const s of SIDES) { const a = k.arm[s], d = norm(sub(a.end, a.root)); k.arm[s] = { ...a, end: mad(a.root, d, span(30, 0.1)), bend: 0.1, pole: null }; }
  if (equipment !== 'barbell') keys.forEach((k, i) => { if (perKey(mech.rack, i)) for (const s of SIDES) { const a = k.arm[s], front = norm(cross(k.shoulders, k.up)), end = mad(mad(mad(a.root, k.shoulders, s === 'L' ? -2.5 : 2.5), k.up, 2.5), front, 15.5); k.arm[s] = { ...a, end, bend: bendOf(30, dist(end, a.root)) }; } });
  unfold(keys, equipment === 'barbell');
  const time = timetable(keys, mech), first = keys[0];
  const trunks = keys.map((k, i): Trunk => {
    const fold = perKey(mech.curl, i) * RAD, lean = perKey(mech.side, i) * RAD;
    let up = k.up, hip = k.hip;
    if (mech.anchor && i > 0 && fold) {
      // The spine bends while the hips (or the shoulders) stay where they are.
      const more = fold - perKey(mech.curl, 0) * RAD, axis = k.shoulders, sense = mech.anchor === 'hips' ? 1 : -1;
      up = spin(first.up, axis, (sense * more) / 2);
      if (mech.anchor === 'shoulders') { const t = trunkOf([0, 0, 0], up, k.shoulders, k.pelvis, fold, 0); hip = sub(trunkOf(first.hip, first.up, first.shoulders, first.pelvis, perKey(mech.curl, 0) * RAD, 0).neck, t.neck); }
      k.up = up; k.hip = hip;
    }
    return trunkOf(hip, up, k.shoulders, k.pelvis, fold, lean);
  });
  const legs = { L: legsOf(keys, mech, steps, 'L'), R: legsOf(keys, mech, steps, 'R') };
  if (mech.plate && mech.plate.every(([i]) => first.props[i])) {
    const was = keys.map((k) => k.props);
    keys.forEach((k, i) => {
      const main = was[i][mech.plate![0][0]], line = norm([0, main.b[1] - main.a[1], main.b[2] - main.a[2]], Y), l = legs.R[i], out = perp(sub(l.ankle, k.hip), line), soles = [ballOf(l.ankle, l.foot), mad(mad(l.ankle, l.foot.dir, -FOOT.heel), l.foot.up, -FOOT.height)], by = mul(out, Math.max(...soles.map((p) => dot(sub(p, main.a), out))) + 3);
      k.props = was[i].map((p, j) => { const ends = mech.plate!.find(([n]) => n === j)?.[1]; return ends ? { ...p, a: ends === 'ab' ? add(p.a, [0, by[1], by[2]]) : p.a, b: add(p.b, [0, by[1], by[2]]) } : p; });
    });
  }
  /** Beside something that stands still: a bench, a post, the handle of a machine. */
  const still = (i: number, p: V3): boolean => keys.length > 1 && first.props.some((q, j) => {
    if (q.kind === 'cable' || q.kind === 'band' || keys.some((k) => dist(k.props[j].a, q.a) + dist(k.props[j].b, q.b) > 2)) return false;
    const d = sub(q.b, q.a), l = dot(d, d), t = l < 1 ? 0 : clamp(dot(sub(p, q.a), d) / l, 0, 1), c = mad(q.a, d, t);
    return dist(c, p) < Math.max(q.w, q.h) / 2 + 7;
  }) && SIDES.some((s) => dist(keys[i].arm[s].end, p) < 0.01 && [keys[(i + 1) % keys.length], keys[(i + keys.length - 1) % keys.length]].some((k) => dist(k.arm[s].end, p) < 4));
  const arms = { L: armsOf(keys, trunks, mech, equipment, 'L', hang, still), R: armsOf(keys, trunks, mech, equipment, 'R', hang, still) };
  const nodes = keys.map((k, i): Node => ({ label: k.label, phase: k.phase, hip: k.hip, up: k.up, shoulders: k.shoulders, pelvis: k.pelvis, head: norm(sub(k.head, k.neck)), fold: perKey(mech.curl, i) * RAD, lean: perKey(mech.side, i) * RAD, shrug: perKey(mech.shrug, i), arm: { L: arms.L[i], R: arms.R[i] }, leg: { L: legs.L[i], R: legs.R[i] }, props: k.props, held: k.held, flies: mech.air.includes(i) && arms.L[i].on !== 'world' && arms.R[i].on !== 'world', grip: { L: k.arm.L.end, R: k.arm.R.end }, ankle: { L: k.leg.L.end, R: k.leg.R.end }, knee: { L: k.leg.L.mid, R: k.leg.R.mid } }));
  const binds = first.props.map((_, i) => (['a', 'b'] as const).map((end): Joint | null => {
    if (!keys.some((k) => dist(k.props[i][end], first.props[i][end]) > 2)) return null;
    const joint = { wrL: (k: Key) => k.arm.L.end, wrR: (k: Key) => k.arm.R.end, anL: (k: Key) => k.leg.L.end, anR: (k: Key) => k.leg.R.end, knL: (k: Key) => k.leg.L.mid, knR: (k: Key) => k.leg.R.mid };
    const near = (Object.keys(joint) as Joint[]).map((j) => ({ j, d: Math.max(...keys.map((k) => dist(k.props[i][end], joint[j](k)))) })).sort((a, b) => a.d - b.d)[0];
    return near.d < 24 ? near.j : null;
  }) as [Joint | null, Joint | null]);
  const drawn = first.props, loose = new Set<number>();
  let single: Side | null = null;
  for (const s of SIDES) {
    const mine = (i: number) => binds[i][0] === `wr${s}` && binds[i][1] === `wr${s}` && (drawn[i].kind === 'steel' || drawn[i].kind === 'plate') && dist(mix(drawn[i].a, drawn[i].b, 0.5), first.arm[s].end) < 13, parts = drawn.flatMap((_, i) => (mine(i) ? [i] : []));
    if (!/dumbbell/.test(equipment) && parts.length === 3 && parts.some((i) => drawn[i].kind === 'steel') && parts.filter((i) => drawn[i].kind === 'plate').length === 2) { single = s; for (const i of parts) loose.add(i); }
  }
  // ---- a bar in both hands
  const grip = (k: Key) => sub(k.arm.R.end, k.arm.L.end), shared = binds.findIndex((b, i) => first.props[i].kind === 'steel' && b[0] && b[1] && b[0] !== b[1] && b[0].startsWith('wr') && b[1].startsWith('wr'));
  let bar: Plan['bar'] = null;
  if ((equipment === 'barbell' && keys.every((k) => k.held)) || shared >= 0) {
    const half = mech.around ? 31 : keys.reduce((s, k) => s + len(grip(k)) / 2, 0) / keys.length, middle = (k: Key) => (k.held ? mix(k.held.a, k.held.b, 0.5) : mix(k.arm.L.end, k.arm.R.end, 0.5)), away = keys.reduce((s, k) => s + dist(middle(k), mix(k.arm.L.end, k.arm.R.end, 0.5)), 0) / keys.length;
    const length = equipment === 'barbell' ? keys.reduce((s, k) => s + dist(k.held!.a, k.held!.b) / 2, 0) / keys.length : half;
    const rides = (f: typeof chestFrame) => { const p = keys.map((k, i) => into(f(trunks[i]), middle(k))), mean = mul(p.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / p.length); return p.every((q) => dist(q, mean) < 7) ? mean : null; };
    const moved = Math.max(...trunks.map((t) => dist(t.neck, trunks[0].neck) + dist(t.hip, trunks[0].hip))) > 6, top = moved ? rides(chestFrame) : null, chest = top && top[1] > -44 ? top : null, pelvis = moved && !chest ? rides(pelvisFrame) : null, world = arms.L.every((a) => a.on === 'world') && arms.R.every((a) => a.on === 'world');
    const axis = norm(grip(first), X), turns = {} as Record<Side, number>;
    for (const s of SIDES) turns[s] = keys.reduce((sum, k, i) => { const a = arms[s][i], fore = foreOf(a), ax = norm(grip(k), X); return sum + dot(cross(ax, perp(fore, ax)), palmOf(s, fore, a.pole, a.roll)) / keys.length; }, 0);
    bar = { half, length, axis, on: world ? 'world' : chest ? 'chest' : pelvis ? 'pelvis' : 'hands', at: chest ?? (pelvis ? (frontOf(trunks[0])[1] > 0.3 ? onHips(pelvis) : pelvis) : [0, 0, 0]), side: mech.behind ? -1 : 1, turn: mech.around || mech.crook ? null : Math.min(Math.abs(turns.L), Math.abs(turns.R)) > 0.45 || equipment === 'barbell' ? { L: turns.L < 0 ? -1 : 1, R: turns.R < 0 ? -1 : 1 } : null, rail: null };
    const rails = /smith/i.test(`${ex.id} ${ex.name}`) ? first.props.filter((p) => Math.abs(p.a[1] - p.b[1]) > 100 && Math.abs(p.a[0] - p.b[0]) < 3 && Math.abs(p.a[2] - p.b[2]) < 3 && Math.abs(p.a[0]) > 30) : [];
    if (rails.length) {
      // On the hips it comes back a little towards the shoulders as they rise: the rails stand in the middle of that, or the arms would be too short.
      const back = bar.on === 'pelvis' ? 3.5 : 0;
      bar.rail = rails[0].a[2] - back;
      const at = first.props.flatMap((p, i) => (rails.includes(p) ? [i] : []));
      if (back) for (const n of nodes) n.props = n.props.map((p, i) => (at.includes(i) ? { ...p, a: mad(p.a, [0, 0, -back], 1), b: mad(p.b, [0, 0, -back], 1) } : p));
    }
    if (away > 14 && bar.on === 'hands' && !mech.crook) bar = null;
  }
  const between = (k: Key, p: V3) => Math.abs(p[0]) < 4 && dist(p, mix(k.arm.L.end, k.arm.R.end, 0.5)) < 12 && dist(k.arm.L.end, k.arm.R.end) > 14, yoke = !bar && drawn.some((_, i) => (['a', 'b'] as const).some((end, j) => binds[i][j] && keys.every((k) => between(k, k.props[i][end]))));
  const standing = !mech.flow && !mech.leans && mech.kind !== 'jump' && (['L', 'R'] as const).some((s) => legs[s].some((l) => l.kind === 'stand')) && arms.L.every((a) => a.on !== 'world') && arms.R.every((a) => a.on !== 'world') && keys.every((k, i) => k.up[1] > -0.2 && k.hip[1] > 24 && frontOf(trunks[i])[1] < 0.55) && !seated(keys, trunks);
  const before = standing && !bar && keys.every((k, i) => dist(k.arm.L.end, k.arm.R.end) < 15 && arms.L[i].on === 'free' && arms.R[i].on === 'free' && dot(sub(k.arm.L.end, k.hip), k.up) < 42);
  const grips = equipment !== 'none' && equipment !== 'mat' && equipment !== 'bench', fists = {} as Record<Side, boolean>;
  for (const s of SIDES) fists[s] = mech.fist || (grips && !(equipment === 'barbell' && !bar)) || arms[s].some((a) => a.on === 'world' && !a.flat && !a.elbow) || yoke || binds.some((b) => b.includes(`wr${s}`)) || keys.some((k) => k.props.some((p) => p.kind !== 'furniture' && Math.min(dist(p.a, k.arm[s].end), dist(p.b, k.arm[s].end)) < 9));
  return { nodes, ...time, mech, equipment, bar, binds, single, loose, yoke, steps, before, apart: keys.every((k) => SIDES.every((s) => dot(sub(k.arm[s].end, k.hip), k.pelvis) * (s === 'L' ? -1 : 1) > 4)), shared: keys.every((k) => dist(k.arm.L.end, k.arm.R.end) < 15), hang, standing, fists };
}
/** Hips or back on a seat, bench or pad. */
function seated(keys: Key[], trunks: Trunk[]): boolean {
  return keys[0].props.some((p) => p.kind === 'furniture' && Math.max(p.w, p.h) >= 9 && keys.every((k, i) => [k.hip, mix(k.hip, trunks[i].neck, 0.5)].some((q) => { const d = sub(k.props[0] === undefined ? p.b : p.b, p.a), l = dot(d, d), t = l < 1 ? 0 : clamp(dot(sub(q, p.a), d) / l, 0, 1); return Math.hypot(...(sub(mad(p.a, d, t), q).slice(1) as [number, number])) < 20; })));
}
export { hipFront, hipJoint, onStep };
