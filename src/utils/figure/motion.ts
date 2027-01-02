/**
 * From the stored exercise data to a moving 3D body.
 *
 * Every exercise keeps its key positions twice: seen from the front (x, y) and from the side (z, y). Together they are the full 3D position
 * of every joint, so nothing has to be stored again: `liftMotion` puts the two views together and corrects what was drawn by hand, and
 * `poseAt` gives the body at any moment. Limbs always keep their real length, and joints travel along arcs instead of straight lines.
 *
 * Left and right are as in the data: `L` is at negative x, which is the viewer's left when the person faces the viewer.
 */
import { redrawn } from '../../data/rig/coreLifts.ts';
import type { Exercise, StickPose } from '../../types/repwise.ts';
import { add, angle, clamp, cross, dist, dot, len, mad, mix, norm, perp, reject, slerp, spin, sub, type V3 } from './vec.ts';

/** Joint distances, in centimetres of a 1.80 m person. */
export const BODY = { torso: 66, shoulderDrop: 8, shoulder: 18, hip: 10, head: 18, upperArm: 30, forearm: 30, thigh: 42, shin: 42 } as const;
/** The soles are this much lower than the data's floor, which was drawn through the ankles. */
export const GROUND = -4;

export type Side = 'L' | 'R';
export interface Limb { root: V3; mid: V3; end: V3 }
export interface Skeleton {
  label: string;
  phase: StickPose['phase'];
  hip: V3; neck: V3; head: V3;
  /** Unit axes: up the spine, and towards the person's R side at the shoulders and at the pelvis. */
  up: V3; shoulders: V3; pelvis: V3;
  armL: Limb; armR: Limb; legL: Limb; legR: Limb;
}
/** A piece of equipment or furniture between two points. `w` and `h` are what it measures across, seen from the front and from the side. */
export interface Prop { a: V3; b: V3; w: number; h: number; kind: 'furniture' | 'steel' | 'cable' | 'band' | 'plate' }
interface Anchored { a: V3; b: V3 }
interface Key { body: Skeleton; props: Prop[]; held: Anchored | null }
type Joint = 'wrL' | 'wrR' | 'anL' | 'anR';
interface Bind { joint: Joint }

export interface Motion {
  keys: Key[];
  equipment: NonNullable<StickPose['equipment']>;
  /** Equipment that is in the hands moves with them; a bar on the back or hips moves with the body. */
  held: 'hands' | 'body' | 'fixed';
  binds: Array<[Bind | null, Bind | null]>;
  /** Dumbbells with the palms facing each other. */
  neutralGrip: boolean;
  /** Blocks somebody stands on. Like the floor, they are this much lower than in the data, so that feet stand on them and not in them. */
  steps: Set<number>;
}

// ---------- reading the two views ----------
const at = (f: StickPose, s: StickPose, k: 'hip' | 'neck' | 'head' | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR' | 'kneeL' | 'kneeR' | 'ankleL' | 'ankleR'): V3 =>
  [f[k].x - 120, 212 - s[k].y, s[k].x - 120];

/** Root, target and the direction the middle joint points to; gives back the middle joint and the end that can really be reached. */
export function reach(root: V3, target: V3, l1: number, l2: number, pole: V3): Limb {
  const d = sub(target, root), want = len(d), far = clamp(want, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.05), u = norm(d, [0, -1, 0]);
  const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return { root, mid: mad(mad(root, u, along), perp(pole, u), out), end: mad(root, u, far) };
}

/** How far `mid` sticks out of the straight line from root to end: the way the joint points. Nothing when the limb is straight. */
const pointing = (root: V3, mid: V3, end: V3): V3 => reject(sub(mid, root), norm(sub(end, root)));

/** A limb drawn straight stays straight at its full length, also when the drawing was a little short. */
const outstretched = (root: V3, end: V3, l1: number, l2: number): Limb => { const u = norm(sub(end, root), [0, -1, 0]); return { root, mid: mad(root, u, l1), end: mad(root, u, l1 + l2 - 0.05) }; };
const straightArm = (root: V3, mid: V3, end: V3): boolean => len(pointing(root, mid, end)) < 1 && dist(root, end) > 55 && !planted(end, mid);
/** A hand that carries the body on the floor. */
export const planted = (wrist: V3, elbow: V3): boolean => wrist[1] < 9 && elbow[1] > wrist[1] + 6;

function solve(f: StickPose, s: StickPose): Skeleton {
  const hip = at(f, s, 'hip'), up = norm(sub(at(f, s, 'neck'), hip)), neck = mad(hip, up, BODY.torso);
  const shoulders = perp(sub(at(f, s, 'shoulderR'), at(f, s, 'shoulderL')), up, [1, 0, 0]), fwd = norm(cross(shoulders, up));
  const head = mad(neck, norm(sub(at(f, s, 'head'), at(f, s, 'neck')), up), BODY.head);
  const line = mad(neck, up, -BODY.shoulderDrop);
  const arm = (k: Side): Limb => {
    const sign = k === 'L' ? -1 : 1, root = mad(line, shoulders, sign * BODY.shoulder), raw = at(f, s, `shoulder${k}`), el = at(f, s, `elbow${k}`), wr = at(f, s, `wrist${k}`), p = pointing(raw, el, wr);
    if (straightArm(raw, el, wr)) return outstretched(root, wr, BODY.upperArm, BODY.forearm);
    return reach(root, planted(wr, el) && !f.equipment?.match(/bell/) ? [wr[0], GROUND + 4.4, wr[2]] : wr, BODY.upperArm, BODY.forearm, len(p) > 1.2 ? p : [sign * 0.5 * shoulders[0] - fwd[0] - up[0] * 0.4, sign * 0.5 * shoulders[1] - fwd[1] - up[1] * 0.4, sign * 0.5 * shoulders[2] - fwd[2] - up[2] * 0.4]);
  };
  // The pelvis is not in the data, but both thighs start on it and have a known length: turn it until they fit.
  const kL = at(f, s, 'kneeL'), kR = at(f, s, 'kneeR');
  let pelvis = shoulders, best = Infinity;
  for (let i = -18; i <= 18; i++) {
    const t = (i * Math.PI) / 36, p = spin(shoulders, up, t), e = (dist(mad(hip, p, -12), kL) - BODY.thigh) ** 2 + (dist(mad(hip, p, 12), kR) - BODY.thigh) ** 2 + t * t * 2;
    if (e < best - 1e-9) { best = e; pelvis = p; }
  }
  const front = norm(cross(pelvis, up));
  const leg = (k: Side): Limb => {
    const sign = k === 'L' ? -1 : 1, root = mad(hip, pelvis, sign * BODY.hip), kn = k === 'L' ? kL : kR;
    let an = at(f, s, `ankle${k}`);
    // On the toes, face down: the data puts the ankle on the floor, where the foot would have to be inside it.
    const shin = norm(sub(an, kn));
    if (an[1] < 11 && Math.abs(shin[1]) < 0.55 && front[1] < -0.35) an = [an[0], 11, an[2]];
    const p = pointing(mad(hip, pelvis, sign * 12), kn, an);
    if (len(p) < 1.6 && dist(root, an) > 78) return outstretched(root, an, BODY.thigh, BODY.shin);
    return reach(root, an, BODY.thigh, BODY.shin, len(p) > 1.2 ? p : front);
  };
  return { label: f.label, phase: f.phase, hip, neck, head, up, shoulders, pelvis, armL: arm('L'), armR: arm('R'), legL: leg('L'), legR: leg('R') };
}

const KIND = (color: string | undefined, width: number): Prop['kind'] =>
  !color ? 'furniture' : width < 3 ? (color === '#B7F36B' ? 'band' : 'cable') : color === '#B7F36B' || color === '#6B756E' || color === '#4B544E' ? 'plate' : color === '#929B94' ? 'steel' : 'furniture';

function propsOf(f: StickPose, s: StickPose): Prop[] {
  const a = f.scenery ?? [], b = s.scenery ?? [];
  // Both views list the same things in the same order. Where one was drawn with extra detail, only the pairs that agree in height are used.
  return a.flatMap((g, i) => {
    const t = b[i];
    if (!t || (a.length !== b.length && Math.abs(g.from.y - t.from.y) + Math.abs(g.to.y - t.to.y) > 24)) return [];
    return [{ a: [g.from.x - 120, 212 - t.from.y, t.from.x - 120] as V3, b: [g.to.x - 120, 212 - t.to.y, t.to.x - 120] as V3, w: g.width, h: t.width, kind: KIND(g.color, g.width) }];
  });
}

const jointOf = (b: Skeleton, j: Joint): V3 => (j === 'wrL' ? b.armL.end : j === 'wrR' ? b.armR.end : j === 'anL' ? b.legL.end : b.legR.end);

/** Key positions in 3D. Cheap, and the same exercise always gives the same object back. */
const cache = new WeakMap<object, Motion>();
export function liftMotion(ex: Pick<Exercise, 'name' | 'poses' | 'sidePoses'> & { id?: string }): Motion {
  const hit = cache.get(ex.poses);
  if (hit) return hit;
  const better = redrawn(ex.id, ex.poses), poses = better?.poses ?? ex.poses, views = better?.sidePoses ?? ex.sidePoses, n = poses.length, side = views?.length === n ? views : null;
  const keys: Key[] = poses.map((f, i) => {
    // Without a side view the body is flat: everything keeps its place from left to right, and depth is only what bent limbs need.
    const s = side ? side[i] : flat(f), body = solve(f, s);
    const held = f.propAnchorA && f.propAnchorB && s.propAnchorA && s.propAnchorB ? { a: [f.propAnchorA.x - 120, 212 - s.propAnchorA.y, s.propAnchorA.x - 120] as V3, b: [f.propAnchorB.x - 120, 212 - s.propAnchorB.y, s.propAnchorB.x - 120] as V3 } : null;
    return { body, props: propsOf(f, s), held };
  });
  const equipment = poses.find((p) => p.equipment)?.equipment ?? 'none';
  const near = keys.every((k) => k.held && Math.abs(k.held.a[1] - k.body.armL.end[1]) + Math.abs(k.held.a[2] - k.body.armL.end[2]) < 9);
  const held: Motion['held'] = equipment === 'pullup_bar' ? 'fixed' : near || keys.every((k) => !k.held) ? 'hands' : 'body';
  const same = keys.every((k) => k.props.length === keys[0].props.length);
  if (!same) for (const k of keys) k.props = keys[0].props;
  const binds = keys[0].props.map((_, i) => (['a', 'b'] as const).map((end): Bind | null => {
    if (!keys.some((k) => dist(k.props[i][end], keys[0].props[i][end]) > 2)) return null;
    const near = (['wrL', 'wrR', 'anL', 'anR'] as const).map((joint) => ({ joint, d: Math.max(...keys.map((k) => dist(k.props[i][end], jointOf(k.body, joint)))) })).sort((x, y) => x.d - y.d)[0];
    return near.d < 24 ? { joint: near.joint } : null;
  }) as [Bind | null, Bind | null]);
  const steps = new Set<number>();
  keys[0].props.forEach((_, i) => { if (keys.some((k) => stepTop(k.props[i]) !== null && [k.body.legL.end, k.body.legR.end].some((a) => onStep(k.props[i], a)))) steps.add(i); });
  const motion: Motion = { keys, equipment, held, binds, neutralGrip: /hammer|neutral|farmer|suitcase|carry|goblet|lunge|split|step/i.test(`${ex.id ?? ''} ${ex.name}`), steps };
  cache.set(ex.poses, motion);
  return motion;
}

/** Height of the top of a block or pad that lies level; null for everything else. */
const stepTop = (p: Prop): number | null => (p.kind === 'furniture' && p.h >= 5 && Math.abs(p.a[1] - p.b[1]) < 3 && Math.abs(p.a[0] - p.b[0]) > 12 && p.a[1] < 60 ? (p.a[1] + p.b[1]) / 2 + p.h / 2 : null);
const onStep = (p: Prop, ankle: V3): boolean => {
  const top = stepTop(p), z0 = Math.min(p.a[2], p.b[2]), z1 = Math.max(p.a[2], p.b[2]), deep = z1 - z0 > 6 ? 0 : p.w / 2;
  return top !== null && ankle[1] > top - 7 && ankle[1] < top + 16 && ankle[0] > Math.min(p.a[0], p.b[0]) - 2 && ankle[0] < Math.max(p.a[0], p.b[0]) + 2 && ankle[2] > z0 - deep - 20 && ankle[2] < z1 + deep + 2;
};
/** What is under this foot: the floor, or the top of the block it stands on. */
export function support(m: Motion, props: readonly Prop[], ankle: V3): number {
  let y: number = GROUND;
  for (const i of m.steps) if (onStep(props[i], ankle)) y = Math.max(y, stepTop(props[i])! + GROUND);
  return y;
}

const flat = (f: StickPose): StickPose => {
  const o = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(f)) o[k] = v && typeof v === 'object' && 'x' in v ? { x: 120, y: (v as { y: number }).y } : v;
  return { ...(o as unknown as StickPose), scenery: f.scenery?.map((s) => ({ ...s, from: { x: 120, y: s.from.y }, to: { x: 120, y: s.to.y } })) };
};

// ---------- between two keys ----------
function limbBetween(a: Limb, b: Limb, root: V3, l1: number, l2: number, t: number): Limb {
  const u0 = norm(sub(a.mid, a.root)), u1 = norm(sub(b.mid, b.root)), v0 = norm(sub(a.end, a.mid)), v1 = norm(sub(b.end, b.mid)), u = slerp(u0, u1, t);
  // A hand on the floor or a foot under a squat stays where it is.
  if (dist(a.end, b.end) < 2.5) return reach(root, mix(a.end, b.end, t), l1, l2, pointing(root, mad(root, u, l1), mix(a.end, b.end, t)));
  // Pressing and pulling bend two joints at once and move the hand in a line; raises, curls and kicks turn about one joint and move it in an arc.
  const bend = Math.abs(angle(u0, v0) - angle(u1, v1)), swing = angle(u0, u1);
  const arc = mad(mad(root, u, l1), slerp(v0, v1, t), l2), k = smooth2(Math.min(bend, swing), 0.25, 0.5);
  if (k <= 0) return { root, mid: mad(root, u, l1), end: arc };
  const line = add(root, mix(sub(a.end, a.root), sub(b.end, b.root), t)), end = mix(arc, line, k);
  return reach(root, end, l1, l2, pointing(root, mad(root, u, l1), end));
}
const smooth2 = (v: number, lo: number, hi: number) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

function bodyBetween(a: Skeleton, b: Skeleton, t: number): Skeleton {
  const hip = mix(a.hip, b.hip, t), up = slerp(a.up, b.up, t), neck = mad(hip, up, BODY.torso), shoulders = perp(slerp(a.shoulders, b.shoulders, t), up, [1, 0, 0]), pelvis = perp(slerp(a.pelvis, b.pelvis, t), up, [1, 0, 0]);
  const head = mad(neck, slerp(norm(sub(a.head, a.neck)), norm(sub(b.head, b.neck)), t), BODY.head), line = mad(neck, up, -BODY.shoulderDrop);
  const arm = (k: 'armL' | 'armR', s: number) => limbBetween(a[k], b[k], mad(line, shoulders, s * BODY.shoulder), BODY.upperArm, BODY.forearm, t);
  const leg = (k: 'legL' | 'legR', s: number) => limbBetween(a[k], b[k], mad(hip, pelvis, s * BODY.hip), BODY.thigh, BODY.shin, t);
  const first = t < 0.5 ? a : b;
  return { label: first.label, phase: first.phase, hip, neck, head, up, shoulders, pelvis, armL: arm('armL', -1), armR: arm('armR', 1), legL: leg('legL', -1), legR: leg('legR', 1) };
}

export interface Moment { body: Skeleton; props: Prop[]; held: Anchored | null }

/** The body, its equipment and the furniture at `progress` (0-1, a full repetition; wraps around). Same timing as the older 2D player. */
export function poseAt(m: Motion, progress: number): Moment {
  const n = m.keys.length;
  if (n === 1) return settle(m, m.keys[0], m.keys[0], 0);
  const x = (((progress % 1) + 1) % 1) * n, i = Math.floor(x) % n, raw = x - Math.floor(x);
  return settle(m, m.keys[i], m.keys[(i + 1) % n], 0.5 - 0.5 * Math.cos(Math.PI * raw));
}

/** World point to the body's own axes and back, for things that rest on the body. */
const local = (b: Skeleton, p: V3): V3 => { const d = sub(p, b.neck), f = norm(cross(b.shoulders, b.up)); return [dot(d, b.shoulders), dot(d, b.up), dot(d, f)]; };
const world = (b: Skeleton, q: V3): V3 => mad(mad(mad(b.neck, b.shoulders, q[0]), b.up, q[1]), norm(cross(b.shoulders, b.up)), q[2]);

function settle(m: Motion, a: Key, b: Key, t: number): Moment {
  const body = t === 0 ? a.body : bodyBetween(a.body, b.body, t);
  const props = a.props.map((p, i): Prop => {
    const q = b.props[i] ?? p, point = (end: 'a' | 'b', bind: Bind | null): V3 =>
      bind ? add(jointOf(body, bind.joint), mix(sub(p[end], jointOf(a.body, bind.joint)), sub(q[end], jointOf(b.body, bind.joint)), t)) : mix(p[end], q[end], t);
    return { ...p, a: point('a', m.binds[i][0]), b: point('b', m.binds[i][1]) };
  });
  let held: Anchored | null = null;
  if (a.held && b.held) {
    const end = (k: 'a' | 'b'): V3 => {
      const arm = k === 'a' ? 'armL' : 'armR';
      if (m.held === 'hands') return add(body[arm].end, mix(sub(a.held![k], a.body[arm].end), sub(b.held![k], b.body[arm].end), t));
      if (m.held === 'body') return world(body, mix(local(a.body, a.held![k]), local(b.body, b.held![k]), t));
      return mix(a.held![k], b.held![k], t);
    };
    held = { a: end('a'), b: end('b') };
  }
  return { body, props, held };
}
