/**
 * The body as joints: sizes, types, and the geometry every movement is made of (limbs by inverse kinematics, the spine as an arc, shoulder
 * blades, hands and feet with a real orientation).
 *
 * Left and right are as in the exercise data: `L` is at negative x, which is the viewer's left when the person faces the viewer.
 */
import type { StickPose } from '../../types/repwise.ts';
import { add, angle, clamp, cross, dot, len, mad, mix, mul, norm, perp, reject, slerp, smooth, spin, sub, type V3 } from './vec.ts';

/** Joint distances, in centimetres of a 1.80 m person. `hand` is from the wrist to the middle of a closed hand. */
export const BODY = { torso: 66, shoulderDrop: 8, shoulder: 18, hip: 10, head: 18, upperArm: 30, forearm: 23.5, hand: 6.5, thigh: 42, shin: 42 } as const;
/** The soles are this much lower than the data's floor, which was drawn through the ankles. */
export const GROUND = -4;
/** Foot: the ankle sits this far above the sole, and the ball and the heel this far in front of and behind it. */
export const FOOT = { height: 6.2, ball: 12.5, heel: 5 } as const;
/** What joints can do, in degrees. */
export const RANGE = { elbow: 148, knee: 152, wristBack: 75, wristFront: 70, ankleUp: 38, heelUp: 62 } as const;
export const RAD = Math.PI / 180;

export type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];
export interface Limb {
  root: V3; mid: V3; end: V3;
  /** Where the elbow or knee points. Known also when the limb is straight, so that nothing turns when it straightens. */
  pole: V3;
}
/** `end` is where the hand holds something; the forearm ends at the wrist. */
export interface Arm extends Limb { wrist: V3 }
/** `dir` runs from the wrist to the knuckles, `palm` is the way the palm faces. */
export interface Hand { dir: V3; palm: V3; shape: 'fist' | 'flat' | 'open' }
/** `dir` runs along the foot, `up` from the sole to the instep, `toes` is the way the toes point (level while they stand on something). */
export interface Foot { dir: V3; up: V3; toes: V3 }
export interface Trunk {
  hip: V3; neck: V3;
  /** Straight from the hips to the neck, the direction of the pelvis, and the direction of the chest. They differ when the spine bends. */
  up: V3; low: V3; chest: V3;
  /** Towards the person's R side, at the shoulders and at the pelvis. */
  shoulders: V3; pelvis: V3;
  /** How far the middle of the spine leaves the straight line, and where to. */
  bulge: V3;
}
export interface Skeleton extends Trunk {
  label: string;
  phase: StickPose['phase'];
  head: V3;
  armL: Arm; armR: Arm; legL: Limb; legR: Limb;
  handL: Hand; handR: Hand; footL: Foot; footR: Foot;
  /** -1 breathed out, 1 breathed in. */
  breath: number;
}

/** Two bones from root to target; the middle joint goes where `pole` points. The end stops short when the target is out of reach. */
export function reach(root: V3, target: V3, l1: number, l2: number, pole: V3, most = 0.05): Limb {
  const d = sub(target, root), u = norm(d, [0, -1, 0]), far = clamp(len(d), Math.abs(l1 - l2) + 3, l1 + l2 - most), p = perp(pole, u);
  const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return { root, mid: mad(mad(root, u, along), p, out), end: mad(root, u, far), pole: p };
}

/** A target just out of reach is approached and never quite reached, so that a limb straightens softly instead of with a snap. */
export function within(root: V3, target: V3, most: number, soft = 2.2): V3 {
  const d = sub(target, root), l = len(d), from = most - soft;
  return l <= from ? target : mad(root, mul(d, 1 / l), most - soft * Math.exp((from - l) / soft));
}

/** The spine as an arc of constant length. `fold` is its forward bend and `lean` its bend to the R side, in radians. */
export function trunkOf(hip: V3, up: V3, shoulders: V3, pelvis: V3, fold: number, lean: number): Trunk {
  const lat = perp(shoulders, up, [1, 0, 0]), fwd = norm(cross(lat, up)), b = Math.hypot(fold, lean);
  if (b < 1e-4) return { hip, neck: mad(hip, up, BODY.torso), up, low: up, chest: up, shoulders: lat, pelvis: perp(pelvis, up, [1, 0, 0]), bulge: [0, 0, 0] };
  const e = norm(add(mul(fwd, fold), mul(lat, lean))), c = Math.cos(b / 2), s = Math.sin(b / 2), chest = add(mul(up, c), mul(e, s)), low = sub(mul(up, c), mul(e, s));
  return { hip, neck: mad(hip, up, (BODY.torso * s) / (b / 2)), up, low, chest, shoulders: perp(lat, chest, [1, 0, 0]), pelvis: perp(pelvis, low, [1, 0, 0]), bulge: mul(e, (-BODY.torso / b) * (1 - c)) };
}
export const frontOf = (t: Trunk): V3 => norm(cross(t.shoulders, t.chest));
export const hipFront = (t: Trunk): V3 => norm(cross(t.pelvis, t.low));
export const hipJoint = (t: Trunk, s: Side): V3 => mad(t.hip, t.pelvis, s === 'L' ? -BODY.hip : BODY.hip);

/**
 * The shoulder joint rides on the shoulder blade, which moves with the arm: up when the arm goes overhead, forward when it reaches, back when
 * the elbow is pulled behind the body. `upper` is the direction of the upper arm, `shrug` is added on top.
 */
export function shoulderJoint(t: Trunk, s: Side, upper: V3, shrug: number): V3 {
  const sign = s === 'L' ? -1 : 1, fwd = frontOf(t), raised = angle(upper, mul(t.chest, -1)) / RAD, front = dot(upper, fwd);
  const lift = 4.4 * smooth(raised, 45, 175) + shrug, ahead = front > 0 ? 2.6 * smooth(front, 0.15, 0.95) * (1 - 0.5 * smooth(raised, 110, 170)) : -2.4 * smooth(-front, 0.05, 0.8), inward = 1.6 * smooth(raised, 100, 175);
  return mad(mad(mad(mad(t.neck, t.chest, lift - BODY.shoulderDrop), t.shoulders, sign * (BODY.shoulder - inward)), fwd, ahead), t.shoulders, 0);
}

/** Direction of the upper bone when two equal bones span `dir` with this bend at the joint. */
export const upperOf = (dir: V3, pole: V3, bend: number): V3 => norm(add(mul(dir, Math.cos(bend / 2)), mul(perp(pole, dir), Math.sin(bend / 2))));
/** Distance that two equal bones of length `l` span with this bend. */
export const span = (l: number, bend: number): number => 2 * l * Math.cos(bend / 2);
export const bendOf = (l: number, d: number): number => 2 * Math.acos(clamp(d / (2 * l), 0, 1));

/** The way the palm faces when the forearm is turned by `roll` (radians): 0 towards the inside of the elbow, a quarter turn towards the other hand. */
export function palmOf(s: Side, forearm: V3, pole: V3, roll: number): V3 {
  const inside = perp(mul(pole, -1), forearm), medial = mul(cross(forearm, inside), s === 'R' ? 1 : -1);
  return add(mul(inside, Math.cos(roll)), mul(medial, Math.sin(roll)));
}
/** The forearm turn that makes the palm face `want` as well as it can. */
export function rollOf(s: Side, forearm: V3, pole: V3, want: V3): number {
  const inside = perp(mul(pole, -1), forearm), medial = mul(cross(forearm, inside), s === 'R' ? 1 : -1), w = reject(want, forearm);
  return Math.atan2(dot(w, medial), dot(w, inside));
}
/** A hand on its forearm: the knuckles bend towards the back of the hand by `back` radians. */
export const handOn = (forearm: V3, palm: V3, back: number, shape: Hand['shape']): Hand => ({ dir: norm(sub(mul(forearm, Math.cos(back)), mul(palm, Math.sin(back)))), palm: norm(add(mul(palm, Math.cos(back)), mul(forearm, Math.sin(back)))), shape });
/** A hand around a bar: the bar lies across the palm, and the wrist gives way as much as it has to. `turn` says which side the palm is on. */
/** `reach` is the way from the shoulder to the bar: a forearm that runs along the bar says nothing about the hand, and then this does. */
export function handAround(forearm: V3, bar: V3, turn: 1 | -1, back: number, reach: V3): Hand {
  const own = reject(forearm, bar), l = len(own), dir = l > 0.55 ? mul(own, 1 / l) : norm(add(own, mul(perp(reach, bar), 0.55 - l)));
  return handOn(dir, mul(norm(cross(bar, dir)), turn), back, 'fist');
}
export const mixHands = (a: Hand, b: Hand, t: number): Hand => { const dir = slerp(a.dir, b.dir, t); return { dir, palm: perp(slerp(a.palm, b.palm, t), dir), shape: t < 0.5 ? a.shape : b.shape }; };

/** A foot with its heel raised by `heel` radians over its ball. `ahead` is the level direction of the foot, `sky` the way up from what it stands on. */
export function footAt(ball: V3, ahead: V3, sky: V3, heel: number): { ankle: V3; foot: Foot } {
  const dir = sub(mul(ahead, Math.cos(heel)), mul(sky, Math.sin(heel))), up = add(mul(sky, Math.cos(heel)), mul(ahead, Math.sin(heel)));
  return { ankle: mad(mad(ball, dir, -FOOT.ball), up, FOOT.height), foot: { dir, up, toes: heel > 0 ? ahead : dir } };
}
export const ballOf = (ankle: V3, f: Foot): V3 => mad(mad(ankle, f.dir, FOOT.ball), f.up, -FOOT.height);
/** A foot in the air, at `point` radians from a right angle to the shin. */
export function freeFoot(shin: V3, pole: V3, point: number): Foot {
  const front = perp(pole, shin), dir = add(mul(front, Math.cos(point)), mul(shin, Math.sin(point)));
  return { dir, up: perp(mul(shin, -1), dir), toes: dir };
}
export const mixFeet = (a: Foot, b: Foot, t: number): Foot => { const dir = slerp(a.dir, b.dir, t); return { dir, up: perp(slerp(a.up, b.up, t), dir), toes: slerp(a.toes, b.toes, t) }; };

/** A point in the axes of the chest or of the pelvis, and back. */
export type Frame = { at: V3; x: V3; y: V3; z: V3 };
export const chestFrame = (t: Trunk): Frame => ({ at: t.neck, x: t.shoulders, y: t.chest, z: frontOf(t) });
export const pelvisFrame = (t: Trunk): Frame => ({ at: t.hip, x: t.pelvis, y: t.low, z: hipFront(t) });
export const into = (f: Frame, p: V3): V3 => { const d = sub(p, f.at); return [dot(d, f.x), dot(d, f.y), dot(d, f.z)]; };
export const outOf = (f: Frame, q: V3): V3 => mad(mad(mad(f.at, f.x, q[0]), f.y, q[1]), f.z, q[2]);

/** Nearest point on a bone, 0 at `a` and 1 at `b`. */
export const along = (p: V3, a: V3, b: V3): number => { const d = sub(b, a), l = dot(d, d); return l < 1e-6 ? 0 : clamp(dot(sub(p, a), d) / l, 0, 1); };

/** Share of the body weight of each part and where its weight sits (Winter, Biomechanics and Motor Control of Human Movement). */
export function centreOfMass(b: Skeleton, load: ReadonlyArray<{ at: V3; w: number }> = []): V3 {
  const parts: Array<[V3, number]> = [[b.head, 0.081], [mad(mix(b.hip, b.neck, 0.5), b.bulge, 0.7), 0.497]];
  for (const s of SIDES) { const a = b[`arm${s}`], l = b[`leg${s}`], f = b[`foot${s}`]; parts.push([mix(a.root, a.mid, 0.44), 0.028], [mix(a.mid, a.wrist, 0.43), 0.016], [a.end, 0.006], [mix(l.root, l.mid, 0.43), 0.1], [mix(l.mid, l.end, 0.43), 0.0465], [mad(l.end, f.dir, 5), 0.0145]); }
  for (const k of load) parts.push([k.at, k.w]);
  let sum: V3 = [0, 0, 0], all = 0;
  for (const [p, w] of parts) { sum = mad(sum, p, w); all += w; }
  return mul(sum, 1 / all);
}
