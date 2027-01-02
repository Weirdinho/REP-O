/**
 * The body at any moment of an exercise.
 *
 * Order of work, from what decides to what follows: the time table gives the place in the movement; the trunk moves; feet, knees, hands and
 * elbows that carry weight stay exactly where they are and pull the trunk into reach; the whole body is kept in balance; arms and legs are then
 * solved from the trunk to the contacts, and hands and feet get their own direction from the grip and the floor. Nothing is animated on its own.
 */
import { support, type Anchored, type Prop, type Readable } from './keys.ts';
import { makePlan, type ArmPlan, type Joint, type LegPlan, type Node, type Plan, type Stroke } from './plan.ts';
import { BODY, FOOT, GROUND, RAD, RANGE, SIDES, ballOf, bendOf, centreOfMass, chestFrame, footAt, freeFoot, frontOf, handAround, handOn, hipJoint, mixFeet, mixHands, outOf, palmOf, pelvisFrame, reach, shoulderJoint, span, trunkOf, upperOf, within, type Arm, type Foot, type Hand, type Limb, type Side, type Skeleton, type Trunk } from './skeleton.ts';
import { add, angle, carry, clamp, cross, dist, dot, len, mad, mix, mul, norm, perp, slerp, smooth, spin, sub, turnAbout, type V3 } from './vec.ts';

export { BODY, GROUND } from './skeleton.ts';
export type { Limb, Side, Skeleton } from './skeleton.ts';
export type { Prop } from './keys.ts';

export interface Load { kind: 'dumbbell' | 'kettlebell'; id: string; at: V3; axis: V3 }
export interface Moment { body: Skeleton; props: Prop[]; held: Anchored | null; loads: Load[] }
export interface Motion extends Plan {
  /** The body at each position of the exercise. */
  keys: Moment[];
  /** Where the weight of the body has to be at each position, to stand without falling over. */
  balance: Array<readonly [number, number]>;
}
/** Repetitions differ a little from each other; after this many they start over. */
export const REPS = 3;

// ---------- between positions ----------
/** Goes along a stroke: through the positions on the way without stopping at them. */
class Path {
  constructor(private nodes: readonly Node[], private s: Stroke, private share: number) {}
  /** Something that goes first (k > 0) or last (k < 0) is further or less far along, but starts and ends with the rest. */
  ahead(k: number): number { if (this.s.loop) return this.share; const x = this.s.back ? 1 - this.share : this.share, y = x + k * x * (1 - x); return this.s.back ? 1 - y : y; }
  get first(): Node { return this.nodes[this.s.list[0]]; }
  get last(): Node { return this.nodes[this.s.list[this.s.list.length - 1]]; }
  part(x: number): { a: Node; b: Node; t: number; i: number } {
    const { list, at } = this.s;
    let i = 0;
    while (i < list.length - 2 && at[i + 1] <= x) i++;
    return { a: this.nodes[list[i]], b: this.nodes[list[i + 1]], t: clamp((x - at[i]) / Math.max(1e-6, at[i + 1] - at[i]), 0, 1), i };
  }
  point(f: (n: Node) => V3, x: number): V3 {
    const { list, at } = this.s, { i, t } = this.part(x), v = (k: number) => f(this.nodes[list[k]]), p = v(i), q = v(i + 1);
    if (list.length === 2) return mix(p, q, t);
    if (this.s.loop) return [0, 1, 2].map((c) => this.flow((n) => f(n)[c], i, t)) as unknown as V3;
    const h = at[i + 1] - at[i], chord = mul(sub(q, p), 1 / h), last = list.length - 1;
    const inner = (k: number): V3 => mul(sub(v(k + 1), v(k - 1)), 1 / (at[k + 1] - at[k - 1]));
    const m1 = i + 1 < last ? inner(i + 1) : null, m0 = i > 0 ? inner(i) : null, free = (m: V3): V3 => mul(sub(mul(chord, 3), m), 0.5), A = m0 ?? free(m1!), B = m1 ?? free(m0!);
    const t2 = t * t, t3 = t2 * t;
    return add(add(mul(p, 2 * t3 - 3 * t2 + 1), mul(A, (t3 - 2 * t2 + t) * h)), add(mul(q, 3 * t2 - 2 * t3), mul(B, (t3 - t2) * h)));
  }
  /** Through all positions without stopping, and never beyond them: where a value turns round it does so at a position (Fritsch-Carlson). */
  private flow(f: (n: Node) => number, i: number, t: number, slope?: (k: number) => number | null): number {
    const { list, at } = this.s, n = list.length - 1, v = (k: number) => f(this.nodes[list[((k % n) + n) % n]]), h = (k: number) => { const j = ((k % n) + n) % n; return at[j + 1] - at[j]; }, d = (k: number) => (v(k + 1) - v(k)) / h(k);
    const m = (k: number): number => { const own = slope?.(((k % n) + n) % n); if (own !== null && own !== undefined) return own; const a = d(k - 1), b = d(k), w = 2 * h(k) + h(k - 1), u = h(k) + 2 * h(k - 1); return a * b <= 0 ? 0 : (w + u) / (w / a + u / b); };
    const t2 = t * t, t3 = t2 * t;
    return v(i) * (2 * t3 - 3 * t2 + 1) + m(i) * h(i) * (t3 - 2 * t2 + t) + v(i + 1) * (3 * t2 - 2 * t3) + m(i + 1) * h(i) * (t3 - t2);
  }
  /** Height of the hips. While nothing touches the floor it is a throw: the speed at take-off and landing follows from how high it goes. */
  height(x: number): number {
    const { list, at } = this.s, n = list.length - 1, { i, t } = this.part(x);
    if (!this.s.loop) return this.point((q) => q.hip, x)[1];
    const up = (k: number) => this.nodes[list[((k % n) + n) % n]].flies, y = (k: number) => this.nodes[list[((k % n) + n) % n]].hip[1], h = (k: number) => { const j = ((k % n) + n) % n; return at[j + 1] - at[j]; };
    return this.flow((q) => q.hip[1], i, t, (k) => (!up(k) && up(k + 1) ? (2 * (y(k + 1) - y(k))) / h(k) : up(k - 1) && !up(k) ? (2 * (y(k) - y(k - 1))) / h(k - 1) : null));
  }
  number(f: (n: Node) => number, x: number): number { if (this.s.loop) { const { i, t } = this.part(x); return this.flow(f, i, t); } return this.point((n) => [f(n), 0, 0], x)[0]; }
  way(f: (n: Node) => V3, x: number): V3 { if (this.s.list.length === 2) { const { a, b, t } = this.part(x); return slerp(f(a), f(b), t); } return norm(this.point(f, x), f(this.part(x).a)); }
}

/** Speed within a stroke: it builds up, holds, and fades out. A weight is let down with a longer brake, and slows a little at its hardest point on the way up. */
function ease(x: number, kind: Plan['mech']['kind'], type: Stroke['type']): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (kind === 'swing' || kind === 'cycle' || kind === 'jump') return 0.5 - 0.5 * Math.cos(Math.PI * x);
  const [a, b, stick] = type === 'lower' ? [0.34, 0.5, 0] : [0.3, 0.46, 0.16], all = 1 - a / 2 - b / 2, u = x - (1 - b);
  const y = (x < a ? x / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * x) / a) : u < 0 ? a / 2 + x - a : a / 2 + 1 - a - b + u / 2 + (b / (2 * Math.PI)) * Math.sin((Math.PI * u) / b)) / all;
  return y + (stick * Math.sin(2 * Math.PI * y)) / (2 * Math.PI);
}

// ---------- the trunk and what it stands or hangs on ----------
/** Something the trunk must stay within reach of: a planted ankle or knee, or a hand on a bar. */
interface Tie { /** Gives way softly, for a foot that is not standing yet. */ soft?: boolean; leg: boolean; joint: (t: Trunk) => V3; to: V3; least: number; most: number }
/** Moves the trunk as little as needed until everything is in reach. With hands and feet both fixed it also tilts. */
function fit(make: (hip: V3, up: V3) => Trunk, t: Trunk, ties: Tie[]): Trunk {
  if (!ties.length) return t;
  const both = ties.some((k) => k.leg) && ties.some((k) => !k.leg);
  for (let n = 0; n < (both ? 18 : 6); n++) {
    let low: V3 = [0, 0, 0], high: V3 = [0, 0, 0], a = 0, b = 0, worst = 0;
    for (const k of ties) {
      const d = sub(k.to, k.joint(t)), l = len(d), want = k.soft && l > k.most - 3 ? k.most - 3 * Math.exp((k.most - 3 - l) / 3) : clamp(l, k.least, k.most);
      if (k.leg) a++; else b++;
      if (Math.abs(l - want) < 1e-3) continue;
      worst = Math.max(worst, Math.abs(l - want));
      const move = mul(d, (l - want) / l);
      if (k.leg) low = add(low, move); else high = add(high, move);
    }
    if (worst < 0.01) break;
    low = mul(low, 1.15 / Math.max(1, a)); high = mul(high, 1.15 / Math.max(1, b));
    if (!both) { t = make(add(t.hip, add(low, high)), t.up); continue; }
    const hip = add(t.hip, low), neck = add(t.neck, high), chord = dist(t.hip, t.neck), up = norm(sub(neck, hip)), mid = mix(hip, neck, 0.5);
    t = make(mad(mid, up, -chord / 2), up);
  }
  return t;
}

// ---------- feet that take a step ----------
/** Rises from 0 to 1 and falls back between `a` and `b`, without a corner anywhere. */
const bump = (x: number, a: number, b: number): number => (x <= a || x >= b ? 0 : Math.sin((Math.PI * (x - a)) / (b - a)) ** 2);
/** The foot leaves the floor heel first, travels close to it (or over the edge of a box), and comes down. `x` runs from `a` to `b`. */
function step(a: LegPlan, b: LegPlan, x: number): { ankle: V3; foot: Foot } {
  const far = Math.hypot(a.ball[0] - b.ball[0], a.ball[2] - b.ball[2]), up = b.ball[1] - a.ball[1], arch = bump(x, 0, 1), hop = (4 + Math.min(7, far * 0.09) + Math.abs(up) * 0.16) * arch;
  // Onto a box the foot rises first and then goes forward; down from it the other way round.
  const rise = clamp(Math.abs(up) / 26, 0, 1) * Math.sign(up), vertical = clamp(x + rise * 0.85 * x * (1 - x), 0, 1), flat = clamp(x - rise * 0.75 * x * (1 - x), 0, 1);
  const ball: V3 = [a.ball[0] + (b.ball[0] - a.ball[0]) * flat, a.ball[1] + up * vertical + hop, a.ball[2] + (b.ball[2] - a.ball[2]) * flat], ahead = slerp(a.ahead, b.ahead, x), forward = dot(sub(b.ball, a.ball), ahead) > 0 ? 1 : -1;
  const heel = a.heel + (b.heel - a.heel) * x + 0.55 * bump(x, 0, 0.7) * (forward > 0 ? 1 : 0.7) - (forward > 0 ? 0.3 : 0) * bump(x, 0.4, 1) * (1 - clamp(b.heel, 0, 1));
  return footAt(ball, ahead, [0, 1, 0], heel);
}

// ---------- one moment ----------
const nearest = (p: V3, a: V3, b: V3): number => { const d = sub(b, a), l = dot(d, d); return l < 1e-6 ? 0 : clamp(dot(sub(p, a), d) / l, 0, 1); };
const stands = (l: LegPlan) => l.kind === 'stand';

interface Extra { sway: V3; tilt: number; breath: number }
const STILL: Extra = { sway: [0, 0, 0], tilt: 0, breath: 0 };

function evaluate(m: Motion, s: Stroke, share: number, e: Extra, balanced = true): Moment {
  const { nodes, mech } = m, path = new Path(nodes, s, share), first = path.first, last = path.last, canon = s.back ? 1 - share : share;
  // ---- does a foot move to another place in this stroke?
  const here = path.part(share), [from, to] = s.loop ? [here.a, here.b] : [first, last];
  const moves = (k: Side) => { const a = from.leg[k], b = to.leg[k]; return stands(a) && stands(b) && a.spot !== b.spot; }, stepping = SIDES.some(moves), stride = Math.max(...SIDES.map((k) => (moves(k) ? Math.abs(from.leg[k].ball[1] - to.leg[k].ball[1]) : 0)));
  // On level ground the foot arrives early and the body sinks over it; down from a box the other leg lowers the body all the way.
  const until = 0.66 + 0.3 * clamp(stride / 18, 0, 1), walk = !stepping ? 0 : s.loop ? smoother(here.t) : s.back ? 1 - smoother((1 - share) / until) : smoother(share / until);
  const xh = path.ahead(stepping ? 0.15 : mech.hips), xy = path.ahead(stepping ? -0.3 : 0), xt = path.ahead(mech.trunk), xa = path.ahead(mech.arms), xl = path.ahead(mech.legs);
  const flat = path.point((n) => n.hip, xh), high = path.height(xy), fold = path.number((n) => n.fold, xt) + mech.round * RAD * 4 * canon * (1 - canon), lean = path.number((n) => n.lean, xt), shrug = path.number((n) => n.shrug, xa);
  const shoulders = path.way((n) => n.shoulders, xt), pelvis = path.way((n) => n.pelvis, xt);
  let up = path.way((n) => n.up, xt);
  if (e.tilt) up = norm(add(up, [e.tilt, 0, 0]));
  const make = (h: V3, u: V3): Trunk => trunkOf(h, u, shoulders, pelvis, fold, lean);

  // ---- what stays in its place
  const ties: Tie[] = [], legs = {} as Record<Side, LegNow>;
  for (const k of SIDES) {
    const { a: pa, b: pb, t } = path.part(xl), a = pa.leg[k], b = pb.leg[k], pole = polar(a, b, path.way((n) => n.leg[k].dir, xl), t);
    if (a.kind === 'kneel' && b.kind === 'kneel') { legs[k] = { ankle: a.ankle, foot: a.foot, pole, knee: a.knee }; ties.push({ leg: true, joint: (q) => hipJoint(q, k), to: a.knee, least: BODY.thigh, most: BODY.thigh }); continue; }
    if (moves(k)) { const q = step(from.leg[k], to.leg[k], walk); legs[k] = { ankle: q.ankle, foot: q.foot, pole, steps: true }; ties.push({ leg: true, joint: (t2) => hipJoint(t2, k), to: q.ankle, least: 21, most: 83.6, soft: true }); continue; }
    if (stands(a) && stands(b) && a.spot === b.spot) {
      const q = a.rests ? a : footAt(a.ball, a.ahead, a.sky, a === b ? a.heel : path.number((n) => n.leg[k].heel, xl)), straight = a.bend < 0.14 && b.bend < 0.14, bend = path.number((n) => n.leg[k].bend, xl), far = span(BODY.thigh, straight ? bend : 0.1);
      legs[k] = { ankle: q.ankle, foot: q.foot, pole, ball: a.ball, fixed: a.rests || !!mech.heel };
      ties.push({ leg: true, joint: (t2) => hipJoint(t2, k), to: q.ankle, least: straight ? far : 21, most: far });
      continue;
    }
    if (a.kind === 'plate' && b.kind === 'plate') { legs[k] = { ankle: path.point((n) => n.leg[k].ankle, xl), foot: a.foot, pole, fixed: true }; continue; }
    // In the air, or on the way up from the floor.
    const point = (Array.isArray(mech.point) ? path.number((n) => (mech.point as readonly number[])[nodes.indexOf(n)] ?? 0, xl) : (mech.point as number)) * RAD, grounded = (stands(a) ? 1 - smooth(t, 0, 0.45) : 0) + (stands(b) ? smooth(t, 0.55, 1) : 0);
    legs[k] = { ankle: [0, 0, 0], foot: grounded > 0.001 ? (stands(a) && (t < 0.5 || !stands(b)) ? a.foot : b.foot) : null, pole, free: { bend: path.number((n) => n.leg[k].bend, xl), dir: path.way((n) => n.leg[k].dir, xl) }, lift: point, ground: grounded };
    // A foot does not start or stop at once: it leaves its place slowly and settles into the next one.
    const slow = pa.flies || pb.flies ? 0 : 0.4, leaves = slow && stands(a) ? 1 - smooth(t, 0, slow) : 0, lands = slow && stands(b) ? smooth(t, 1 - slow, 1) : 0;
    if (leaves > 0) legs[k].keep = { at: a.ankle, k: leaves }; else if (lands > 0) legs[k].keep = { at: b.ankle, k: lands };
  }
  const holds = (k: Side): ArmPlan | null => { const { a, b } = path.part(xa), p = a.arm[k], q = b.arm[k]; return p.on === 'world' && q.on === 'world' && p.spot === q.spot ? p : null; };
  const hold = { L: holds('L'), R: holds('R') };
  const seen = {} as Record<Side, { dir: V3; bend: number; pole: V3 }>;
  for (const k of SIDES) { const { a, b, t } = path.part(xa), dir = path.way((n) => n.arm[k].dir, xa); seen[k] = { dir, bend: path.number((n) => n.arm[k].bend, xa), pole: polar(a.arm[k], b.arm[k], dir, t) }; }
  for (const k of SIDES) {
    const h = hold[k];
    if (!h) continue;
    const joint = (q: Trunk) => shoulderJoint(q, k, upperOf(seen[k].dir, seen[k].pole, seen[k].bend), shrug);
    if (h.elbow) ties.push({ leg: false, joint, to: h.elbow, least: BODY.upperArm, most: BODY.upperArm });
    else ties.push({ leg: false, joint, to: h.at, least: h.straight && path.part(xa).b.arm[k].straight && !h.flat ? 59 : 16, most: h.flat ? BODY.upperArm + BODY.forearm - 0.2 : BODY.upperArm + BODY.forearm + BODY.hand - 0.25 });
  }

  let target = balanced && m.standing ? path.point((n) => { const q = m.balance[nodes.indexOf(n)] ?? [0, 0]; return [q[0], 0, q[1]]; }, stepping ? xh : path.ahead(SIDES.some((k) => stands(first.leg[k]) && !stands(last.leg[k])) ? 0.9 : 0)) : null;
  // While one foot is on its way the other one carries everything.
  if (target && stepping) { const k = SIDES.find((q) => stands(from.leg[q]) && !moves(q)); if (k) { const on = from.leg[k], lean = 0.8 * Math.max(0, Math.sin(Math.PI * clamp(walk, 0, 1))) ** 0.7, z = clamp(target[2], on.ball[2] - 14, on.ball[2] + 2); target = [target[0] + (on.ball[0] - target[0]) * lean, 0, target[2] + (z - target[2]) * (s.list.length ? lean * 0.35 : 0)]; } }
  let shift: V3 = e.sway, out!: Moment;
  const rail = m.standing ? m.bar?.rail ?? null : null;
  for (let round = 0; round < (rail !== null ? 4 : target ? 3 : 1); round++) {
    const t = fit(make, make(add([flat[0], high, flat[2]], shift), up), ties);
    out = limbs(m, path, t, legs, hold, seen, { xa, shrug, fold, e, canon, share, ties });
    // A bar on rails stays where it is, so the body goes under it or behind it.
    if (rail !== null && out.held) { const miss = rail - (out.held.a[2] + out.held.b[2]) / 2; if (Math.abs(miss) < 0.1) break; shift = mad(shift, [0, 0, miss], 1); continue; }
    if (!target) break;
    const c = centreOfMass(out.body, weights(m, out)), miss: V3 = [target[0] + e.sway[0] - c[0], 0, target[2] + e.sway[2] - c[2]];
    if (Math.hypot(miss[0], miss[2]) < 0.12) break;
    shift = mad(shift, miss, 1.08);
  }
  return out;
}
const smoother = (v: number): number => { const t = clamp(v, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
/** Where elbow or knee point between two positions: it turns with the limb, plus the turn that is really in the exercise, spread evenly. */
function polar(a: { dir: V3; pole: V3 }, b: { dir: V3; pole: V3 }, dir: V3, t: number): V3 {
  const q = carry(a.pole, a.dir, b.dir), turn = turnAbout(q, b.pole, b.dir);
  return perp(spin(carry(a.pole, a.dir, dir), dir, turn * t), dir);
}
export function weights(m: Motion, now: Moment): Array<{ at: V3; w: number }> {
  if (m.equipment === 'barbell' && now.held) return [{ at: mix(now.held.a, now.held.b, 0.5), w: m.mech.load }];
  return now.loads.map((l) => ({ at: l.at, w: l.kind === 'dumbbell' ? 0.2 : 0.3 }));
}

interface LegNow {
  ankle: V3; foot: Foot | null; pole: V3; knee?: V3;
  /** Standing: where the ball of the foot is; on its way to another place; a foot whose angle is given. */
  ball?: V3; steps?: boolean; fixed?: boolean;
  /** A leg in the air: bend and direction from the hip, how far the toes point, and how much the foot is still (or already) on the floor. */
  free?: { bend: number; dir: V3 }; lift?: number; ground?: number; keep?: { at: V3; k: number };
}
interface Now { xa: number; shrug: number; fold: number; e: Extra; canon: number; share: number; ties: Tie[] }
function limbs(m: Motion, path: Path, t: Trunk, legs: Record<Side, LegNow>, hold: Record<Side, ArmPlan | null>, seen: Record<Side, { dir: V3; bend: number; pole: V3 }>, n: Now): Moment {
  const { mech, bar } = m, leg = {} as Record<Side, Limb>, foot = {} as Record<Side, Foot>, { a: na, b: nb, t: nt } = path.part(n.xa), fwd = frontOf(t);
  const head = mad(t.neck, spin(path.way((q) => q.head, n.xa), t.shoulders, n.fold / 2), BODY.head);
  // ---- legs
  for (const k of SIDES) {
    const root = hipJoint(t, k), l = legs[k];
    if (l.knee) { leg[k] = { root, mid: l.knee, end: l.ankle, pole: l.pole }; foot[k] = l.foot!; continue; }
    let ankle = l.free ? mad(root, l.free.dir, span(BODY.thigh, l.free.bend)) : l.ankle;
    if (l.keep) ankle = mix(ankle, l.keep.at, l.keep.k);
    // In the air a leg straightens softly; a foot that stands is where it is.
    const loose = l.free ? 1 - Math.max(l.keep?.k ?? 0, l.ground ?? 0) : 0;
    if (loose > 0) ankle = mix(ankle, within(root, ankle, 83.9), loose);
    let q = reach(root, ankle, BODY.thigh, BODY.shin, l.pole);
    if (l.free) {
      const shin = norm(sub(q.end, q.mid)), free = freeFoot(shin, q.pole, l.lift ?? 0.3), floor = support(m.steps, na.props, q.end), hover = mad(ballOf(q.end, free), free.dir, 6)[1] - floor;
      let f = l.foot ? mixFeet(free, l.foot, l.ground ?? 0) : free;
      // Close to the floor a hanging foot levels out instead of digging its toes in.
      const level = (1 - (l.foot ? l.ground ?? 0 : 0)) * smooth(-hover, -2, 3) * smooth(-shin[1], 0.6, 0.95);
      if (level > 0) { const ahead = norm([q.pole[0], 0, q.pole[2]], [0, 0, 1]); f = mixFeet(f, { dir: ahead, up: [0, 1, 0], toes: ahead }, level); }
      // Neither heel nor toes go through the floor.
      const ball = ballOf(q.end, f), low = Math.min(mad(mad(q.end, f.dir, -FOOT.heel), f.up, -FOOT.height)[1], ball[1], ball[1] + f.toes[1] * 7), under = floor - low;
      if (under > 0) { ankle = add(q.end, [0, under, 0]); q = reach(root, ankle, BODY.thigh, BODY.shin, l.pole); }
      foot[k] = f;
    } else foot[k] = l.foot!;
    // An ankle bends only so far; then the heel comes up.
    const over = Math.PI / 2 - angle(norm(sub(q.mid, q.end)), foot[k].dir) - (RANGE.ankleUp + 3) * RAD;
    if (over > 0 && !l.fixed) {
      const axis = norm(cross(foot[k].dir, foot[k].up)), lower = spin(foot[k].dir, axis, -over);
      if (l.ball) { const f: Foot = { dir: lower, up: perp(foot[k].up, lower), toes: foot[k].toes }; q = reach(root, mad(mad(l.ball, f.dir, -FOOT.ball), f.up, FOOT.height), BODY.thigh, BODY.shin, l.pole); foot[k] = f; }
      else foot[k] = { dir: lower, up: perp(foot[k].up, lower), toes: l.steps ? foot[k].toes : lower };
    }
    leg[k] = q;
  }

  // ---- where the hands are
  const grip = {} as Record<Side, V3>, root = {} as Record<Side, V3>, chest = chestFrame(t), pelvis = pelvisFrame(t);
  for (const k of SIDES) {
    const v = seen[k], h = hold[k];
    root[k] = shoulderJoint(t, k, upperOf(v.dir, v.pole, v.bend), n.shrug);
    const on = na.arm[k].on;
    grip[k] = h ? h.at : on === 'chest' ? outOf(chest, na.arm[k].at) : on === 'pelvis' ? outOf(pelvis, na.arm[k].at) : mad(root[k], v.dir, span(30, v.bend));
    if (!h && on === 'world' && nb.arm[k].on === 'world') {
      // From one place to the next: up a little, over, and down.
      const a = na.arm[k].end, b = nb.arm[k].end, x = smoother(nt);
      grip[k] = add(mix(a, b, x), [0, (2.5 + Math.min(6, dist(a, b) * 0.18)) * Math.sin(Math.PI * x), 0]);
    } else if (!h && grip[k][1] < GROUND + 7) grip[k] = [grip[k][0], Math.max(grip[k][1], Math.min(GROUND + 7, ...[na, nb].flatMap((q) => (q.arm[k].on === 'world' ? [q.arm[k].end[1]] : [])))), grip[k][2]];
    if (!h && on !== 'free' && on !== 'world') root[k] = shoulderJoint(t, k, norm(sub(grip[k], root[k])), n.shrug);
  }
  let axis: V3 | null = null, held: Anchored | null = null;
  if (bar) {
    axis = bar.on === 'hands' ? path.way((q) => norm(sub(q.grip.R, q.grip.L), bar.axis), n.xa) : bar.on === 'chest' ? t.shoulders : bar.on === 'pelvis' ? t.pelvis : bar.axis;
    if (mech.crook) for (const k of SIDES) grip[k] = outOf(chest, na.arm[k].at);
    let c = bar.on === 'chest' ? outOf(chest, bar.at) : bar.on === 'pelvis' ? outOf(pelvis, bar.at) : mix(grip.L, grip.R, 0.5);
    if (bar.on === 'hands') {
      const b = 4 * n.canon * (1 - n.canon);
      c = mad(mad(c, t.chest, mech.bow[0] * b), fwd, mech.bow[1] * b);
      if (!mech.around) c = clear(c, 1.5, bar.side, t, head, leg, fwd, m.standing);
      // Where the arms hang down, their bend decides how high the bar is, also where the body pushed it away.
      const d = sub(mix(root.L, root.R, 0.5), c), wide = dist(root.L, root.R) / 2 - bar.half, far = m.hang ? 59.8 : Math.min(59.8, span(30, (seen.L.bend + seen.R.bend) / 2)), down = smooth(d[1] / Math.max(1, len(d)), 0.45, 0.75), drop = far * far - d[0] ** 2 - d[2] ** 2 - wide * wide;
      if (down > 0) c = [c[0], c[1] + (d[1] - Math.sqrt(Math.max(0, drop))) * down * smooth(drop, 0, 120), c[2]];
      for (let i = 0; i < 2; i++) { let pull: V3 = [0, 0, 0]; for (const k of SIDES) { const d = sub(root[k], mad(c, axis, k === 'L' ? -bar.half : bar.half)), l = len(d); if (l > 59.7) pull = mad(pull, d, (0.5 * (l - 59.7)) / l); } c = add(c, pull); }
    }
    if (bar.rail !== null && !m.standing) c = [c[0], c[1], bar.rail];
    if (bar.on !== 'world') { grip.L = mad(c, axis, -bar.half); grip.R = mad(c, axis, bar.half); }
    held = { a: mad(c, axis, -bar.length), b: mad(c, axis, bar.length) };
  } else {
    if (mech.bow[1]) for (const k of SIDES) grip[k] = mad(grip[k], fwd, mech.bow[1] * 4 * n.canon * (1 - n.canon));
    if (m.before) {
      // Both hands on one weight: it stays in front of the body.
      const c = mix(grip.L, grip.R, 0.5), v = sub(clear(c, m.equipment === 'kettlebell' ? 7.5 : m.equipment === 'dumbbell' ? 6 : 3, 1, t, head, leg, fwd, false), c);
      for (const k of SIDES) { grip[k] = add(grip[k], v); const d = sub(root[k], grip[k]), l = len(d); if (l > 59.7) grip[k] = mad(grip[k], d, (l - 59.7) / l); }
    }
    if (m.equipment === 'dumbbell' && m.apart) for (const k of SIDES) if (!hold[k] && na.arm[k].on === 'free' && m.standing && dist(grip.L, grip.R) > 15) grip[k] = beside(grip[k], k, t, leg);
    if (na.held && nb.held) held = { a: path.point((q) => q.held!.a, n.xa), b: path.point((q) => q.held!.b, n.xa) };
  }

  // ---- arms and hands
  const arm = {} as Record<Side, Arm>, hand = {} as Record<Side, Hand>;
  for (const k of SIDES) {
    const v = seen[k], h = hold[k], roll = path.number((q) => q.arm[k].roll, n.xa), back = path.number((q) => q.arm[k].back, n.xa);
    if (h?.elbow) {
      const along = norm(sub(h.at, h.elbow)), wrist = mad(h.elbow, along, BODY.forearm);
      hand[k] = lies(h)!;
      arm[k] = { root: root[k], mid: h.elbow, wrist, end: mad(wrist, along, BODY.hand), pole: v.pole };
      continue;
    }
    const open = !holdsSomething(m, k), make = (fore: V3, pole: V3): Hand => { return bar?.turn && axis ? handAround(fore, axis, bar.turn[k], back, v.dir) : handOn(fore, palmOf(k, fore, pole, roll), back, open ? 'open' : 'fist'); };
    if (h?.flat) { const limb = reach(root[k], h.at, BODY.upperArm, BODY.forearm, v.pole); hand[k] = { dir: h.flat, palm: h.press, shape: 'flat' }; arm[k] = { ...limb, wrist: limb.end, end: mad(limb.end, h.flat, BODY.hand) }; continue; }
    // On its way to or from the floor the hand opens flat.
    const fa = lies(na.arm[k]), fb = lies(nb.arm[k]), floor = fa && fb ? mixHands(fa, fb, smooth(nt, 0.2, 0.8)) : fa ?? fb, w = fa && fb ? 1 : fa ? 1 - smooth(nt, 0.02, 0.75) : smooth(nt, 0.25, 0.98);
    const turned = (fore: V3): Hand => { const g = make(fore, v.pole); return floor ? mixHands(g, floor, w) : g; };
    let limb = reach(root[k], grip[k], 30, 30, v.pole), g = turned(norm(sub(limb.end, limb.mid)));
    if (mech.wristOnly) {
      const fore = norm(sub(limb.end, limb.mid)), wrist = mad(limb.mid, fore, BODY.forearm);
      limb = reach(root[k], wrist, BODY.upperArm, BODY.forearm, v.pole); g = turned(norm(sub(limb.end, limb.mid)));
    } else for (let i = 0; i < (bar ? 5 : 3); i++) { limb = reach(root[k], mad(grip[k], g.dir, -BODY.hand), BODY.upperArm, BODY.forearm, v.pole); g = turned(norm(sub(limb.end, limb.mid))); }
    hand[k] = g; arm[k] = { ...limb, wrist: limb.end, end: mad(limb.end, g.dir, BODY.hand) };
  }
  if (bar && mech.crook && axis) { const fold = (k: Side): V3 => mad(arm[k].mid, norm(sub(mix(arm[k].root, arm[k].wrist, 0.5), arm[k].mid)), 6.5), c = mix(fold('L'), fold('R'), 0.5); held = { a: mad(c, axis, -bar.length), b: mad(c, axis, bar.length) }; }
  if (bar && mech.wristOnly && axis) { const c = mix(arm.L.end, arm.R.end, 0.5); held = { a: mad(c, axis, -bar.length), b: mad(c, axis, bar.length) }; }

  // ---- equipment
  const joint = (j: Joint): V3 => (j === 'wrL' ? arm.L.end : j === 'wrR' ? arm.R.end : j === 'anL' ? leg.L.end : j === 'anR' ? leg.R.end : j === 'knL' ? leg.L.mid : leg.R.mid), drawn = (q: Node, j: Joint): V3 => { const s = j.endsWith('L') ? 'L' : 'R'; return (j.startsWith('wr') ? q.grip : j.startsWith('an') ? q.ankle : q.knee)[s]; };
  const props = na.props.map((p, i): Prop => { const at = (end: 'a' | 'b', j: Joint | null): V3 => (j ? add(joint(j), path.point((q) => sub(q.props[i][end], drawn(q, j)), n.xa)) : path.point((q) => q.props[i][end], n.xa)); return { ...p, a: at('a', m.binds[i][0]), b: at('b', m.binds[i][1]) }; });
  const loads: Load[] = [];
  if (m.equipment === 'dumbbell') {
    if (m.shared) { const fore = norm(add(sub(arm.L.end, arm.L.mid), sub(arm.R.end, arm.R.mid))); loads.push({ kind: 'dumbbell', id: 'db', at: mix(arm.L.end, arm.R.end, 0.5), axis: na.arm.R.on === 'pelvis' ? t.pelvis : norm(add([0, 1, 0], mul(fore, dot(fore, [0, 1, 0]) < 0 ? -0.6 : 0.6))) }); }
    else for (const k of SIDES) loads.push({ kind: 'dumbbell', id: `db${k}`, at: arm[k].end, axis: norm(cross(hand[k].dir, hand[k].palm)) });
  } else if (m.single) loads.push({ kind: 'dumbbell', id: `db${m.single}`, at: arm[m.single].end, axis: norm(cross(hand[m.single].dir, hand[m.single].palm)) });
  else if (m.equipment === 'kettlebell') {
    const hangs = (k: Side): V3 => { const d = hand[k].dir; return norm(add(mul(d, 0.9), d[1] > 0.3 ? mul(hand[k].palm, -0.9) : [0, -0.55, 0]), [0, -1, 0]); };
    if (m.shared) loads.push({ kind: 'kettlebell', id: 'kb0', at: mix(arm.L.end, arm.R.end, 0.5), axis: norm(add(hangs('L'), hangs('R'))) });
    else { const h = m.nodes[0].held, wide = h && dist(h.a, h.b) > 15, g = m.nodes[0].grip; for (const k of wide ? SIDES : [h && dist(h.a, g.L) < dist(h.a, g.R) ? 'L' : 'R'] as Side[]) loads.push({ kind: 'kettlebell', id: `kb${k}`, at: arm[k].end, axis: hangs(k) }); }
  }
  const near = path.part(n.share), label = near.t < 0.5 ? near.a : near.b;
  return { body: { ...t, label: label.label, phase: label.phase, head, armL: arm.L, armR: arm.R, legL: leg.L, legR: leg.R, handL: hand.L, handR: hand.R, footL: foot.L, footR: foot.R, breath: n.e.breath }, props, held, loads };
}
/** A hand that lies on something: flat on its palm, or closed when the forearm lies there too. */
function lies(a: ArmPlan): Hand | null {
  if (a.flat) return { dir: a.flat, palm: a.press, shape: 'flat' };
  if (!a.elbow) return null;
  const dir = norm(sub(a.at, a.elbow));
  return { dir, palm: perp([0, -1, 0], dir), shape: 'fist' };
}
/** Whether the hand is closed around something. */
const holdsSomething = (m: Motion, k: Side): boolean => m.fists[k];

/**
 * Keeps a bar in front of the thighs, shins, belly, chest and face (or behind them, for exercises done behind the back): it slides along them
 * instead of going through. Only depth and height matter, a bar is long.
 */
function clear(c: V3, r: number, side: 1 | -1, t: Trunk, head: V3, leg: Record<Side, Limb>, fwd: V3, standing: boolean): V3 {
  const flat = (v: V3): V3 => [0, v[1], v[2]];
  const push = (a: V3, b: V3, ra: number, rb: number, front: V3) => {
    const A = flat(a), B = flat(b), l = dist(A, B), u = norm(sub(B, A)), f = mul(perp(flat(front), u), side), d = sub(flat(c), A), along = dot(d, u), k = clamp(along / Math.max(1, l), 0, 1), want = ra + (rb - ra) * k + r, past = Math.max(0, -along, along - l);
    if (past >= want + 1 || l < 4) return;
    if (past > 0) { const e = sub(flat(c), along < 0 ? A : B), far = len(e); const by = gently(want - far); if (by > 0) c = mad(c, norm(e, f), by); return; }
    const s = dot(d, f);
    if (s > -want) c = mad(c, f, gently(want - s));
  };
  push(mix(t.hip, t.neck, 0.1), mix(t.hip, t.neck, 0.6), 9.6, 11, fwd); push(mix(t.hip, t.neck, 0.6), mix(t.hip, t.neck, 0.86), 11, 10.2, fwd); push(t.neck, head, 6.4, 9.4, fwd);
  // Along the legs it can only give way to the front (or to the back).
  if (standing) {
    let edge = -Infinity;
    for (const k of SIDES) edge = Math.max(edge, edgeAt(c[1], mix(leg[k].root, leg[k].mid, 0.04), leg[k].mid, 9.4 + r, 6.4 + r, side), edgeAt(c[1], leg[k].mid, leg[k].end, 6.3 + r, 4.2 + r, side));
    if (edge > -Infinity) c = [c[0], c[1], c[2] + side * gently(edge - c[2] * side)];
  }
  return c;
}
/** As `Math.max(0, v)`, but without the corner. */
const gently = (v: number): number => (v >= 1 ? v : v <= -1 ? 0 : (v + 1) ** 2 / 4);
/** How far forward (`side` 1) or back (-1) a limb of these radii reaches at height `y`. */
function edgeAt(y: number, a: V3, b: V3, ra: number, rb: number, side: 1 | -1): number {
  const A = a[2] * side, B = b[2] * side, ball = (h: number, z: number, q: number) => (Math.abs(y - h) < q ? z + Math.sqrt(q * q - (y - h) ** 2) : -Infinity), dy = b[1] - a[1], dz = B - A, l = Math.hypot(dy, dz);
  let out = Math.max(ball(a[1], A, ra), ball(b[1], B, rb));
  if (l > 1) { const n = dy < 0 ? [dz / l, -dy / l] : [-dz / l, dy / l], y0 = a[1] + n[0] * ra, y1 = b[1] + n[0] * rb, t = (y - y0) / (y1 - y0 || 1); if (t >= 0 && t <= 1) out = Math.max(out, A + n[1] * ra + (B + n[1] * rb - A - n[1] * ra) * t); }
  return out;
}
/** Keeps a dumbbell beside the hips and thighs instead of inside them. */
function beside(p: V3, k: Side, t: Trunk, leg: Record<Side, Limb>): V3 {
  const out = mul(t.pelvis, k === 'L' ? -1 : 1), l = leg[k], push = (a: V3, b: V3, r: number) => { const q = mix(a, b, nearest(p, a, b)), d = sub(p, q), side = dot(d, out), rest = len(mad(d, out, -side)); if (rest < r) { const want = Math.sqrt(r * r - rest * rest); if (side < want) p = mad(p, out, (want - side) * smooth(side, -12, -3)); } };
  push(l.root, l.mid, 14.5); push(mad(t.hip, out, 5), mad(mix(t.hip, t.neck, 0.5), out, 3), 16);
  return p;
}

// ---------- the exercise as a whole ----------
/** Where the weight has to be: as the drawing has it, but inside the area the feet cover. */
function footing(now: Moment, n: Node, c: V3): readonly [number, number] {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const k of SIDES) {
    const l = n.leg[k];
    if (l.kind !== 'stand') continue;
    const a = now.body[`leg${k}`].end, flat = l.heel < 0.2, back = flat ? mad(a, l.ahead, -2) : mad(l.ball, l.ahead, -1), front = mad(l.ball, l.ahead, flat ? -3 : 3);
    for (const p of [back, front]) { x0 = Math.min(x0, p[0] - 1); x1 = Math.max(x1, p[0] + 1); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  }
  if (x0 === Infinity) return [c[0], c[2]];
  return [clamp(c[0], x0, x1), clamp(c[2], z0, z1)];
}

const cache = new WeakMap<object, Motion>();
/** Everything about the movement of an exercise, worked out once. The same exercise gives the same object back. */
export function liftMotion(ex: Readable): Motion {
  const hit = cache.get(ex.poses);
  if (hit) return hit;
  const plan = makePlan(ex), m: Motion = { ...plan, keys: [], balance: [] };
  // Positions on the way are reached when the speed of the movement gets there.
  for (const s of m.strokes) if (!s.loop) s.list.forEach((node, i) => {
    if (i === 0 || i === s.list.length - 1 || (s.back && m.strokes[0].list.includes(node))) return;
    let a = 0, b = 1;
    for (let n = 0; n < 24; n++) { const x = (a + b) / 2; if (ease(x, m.mech.kind, s.type) < s.at[i]) a = x; else b = x; }
    m.times[node] = s.start + s.time * b;
  });
  const at = (i: number, balanced: boolean): Moment => evaluate(m, { list: [i, i], at: [0, 1], start: 0, time: 1, type: 'lower', back: false }, 0, STILL, balanced);
  if (m.standing) m.balance = m.nodes.map((n, i) => { const now = at(i, false); return footing(now, n, centreOfMass(now.body, weights(m, now))); });
  m.keys = m.nodes.map((_, i) => at(i, true));
  // The positions as they came out, balanced and with every contact in reach, are what the movement runs through.
  m.nodes.forEach((n, i) => {
    const b = m.keys[i].body;
    n.hip = b.hip; n.up = b.up;
    for (const k of SIDES) {
      const l = n.leg[k], a = n.arm[k];
      if (l.kind === 'stand') { const root = b[`leg${k}`].root; if (!l.rests) { l.ankle = b[`leg${k}`].end; l.foot = b[`foot${k}`]; l.heel = Math.asin(clamp(-dot(l.foot.dir, l.sky), -1, 1)); } l.dir = norm(sub(l.ankle, root)); l.bend = bendOf(BODY.thigh, dist(l.ankle, root)); l.pole = perp(l.pole, l.dir); }
      if (a.on === 'world') { const root = b[`arm${k}`].root, to = b[`arm${k}`].end; a.end = to; a.dir = norm(sub(to, root)); a.bend = bendOf(30, dist(to, root)); a.pole = perp(a.pole, a.dir); }
    }
  });
  cache.set(ex.poses, m);
  return m;
}

/** Small movements that are never quite the same: slow waves that do not fit into one repetition, but do fit into all of them together. */
const wave = (turn: number, a: number, b: number, c: number): number => 0.5 * Math.sin(2 * Math.PI * a * turn + 0.7) + 0.32 * Math.sin(2 * Math.PI * b * turn + 2.1) + 0.18 * Math.sin(2 * Math.PI * c * turn + 4.4);

/** The body, its equipment and the furniture. `clock` counts repetitions: 0 is the start, 1 the start of the next one; after `reps` of them everything starts over. */
export function poseAt(m: Motion, clock: number, reps = REPS): Moment {
  const p = ((clock % 1) + 1) % 1, rep = ((clock % reps) + reps) % reps, turn = rep / reps, { mech, strokes } = m;
  let s = strokes[strokes.length - 1] ?? { list: [0, 0], at: [0, 1], start: 0, time: 1, type: 'lower' as const, back: false }, x = strokes.length ? 1 : 0;
  // Repetitions take slightly different times.
  const hurry = 1 + 0.035 * Math.sin((2 * Math.PI * Math.floor(rep)) / reps + 1) * (mech.kind === 'cycle' ? 0 : 1), q = p + (hurry - 1) * p * (1 - p) * (1 - 2 * p) * 2;
  for (const k of strokes) { if (q < k.start) { s = k; x = 0; break; } if (q < k.start + k.time) { s = k; x = (q - k.start) / k.time; break; } }
  const share = s.loop ? x : ease(x, mech.kind, s.type), k = 0.3 * mech.sway, steady = mech.kind === 'hold' || mech.kind === 'cycle' || mech.kind === 'jump';
  const calm = Math.max(1, Math.round((m.seconds * reps) / 3.6)), breath = steady ? Math.sin(2 * Math.PI * calm * turn) * 0.7 : (s.type === 'lower' ? -1 : 1) * Math.cos(Math.PI * share);
  // About one slow sway in two seconds, with a faster one on top, however long a repetition takes.
  const pace = (m.seconds * reps) / 10.8, f = (n: number) => Math.max(1, Math.round(n * pace));
  const e: Extra = { sway: [k * wave(turn, f(2), f(5), f(7)), steady ? 0.12 * breath : 0, k * 0.8 * wave(turn + 0.12, f(1), f(4), f(7))], tilt: 0.0035 * mech.sway * wave(turn + 0.27, f(2), f(4), f(7)), breath };
  return evaluate(m, s, share, m.standing || SIDES.some((i) => m.nodes[0].arm[i].on === 'world') ? e : { ...e, sway: [0, 0, 0], tilt: 0 });
}
