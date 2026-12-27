/**
 * REPWISE pose rig: a small 3D skeleton (x = lateral, y = up, z = forward, facing +z) with two-bone IK for arms
 * and legs. A Frame describes one keyframe in 3D; `renderViews` projects the SAME frames to the Front view
 * (looking at the athlete) and the Side view (athlete facing right), so both views always agree.
 *
 * Units are stage pixels (240x240 stage, floor at y=0 -> screen y=212). Bone lengths match the hand-authored
 * poses: torso (neck->hip) 66, upper arm 30, forearm 30, thigh 42, shin 42, shoulders +-18 and 8 below the neck,
 * hips +-12, head centre 18 above the neck.
 */
import type { EquipmentProp, Point2D, StickPose } from '../../types/repwise.ts';

export type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const rad = (d: number) => (d * Math.PI) / 180;
/** Rotate v about unit axis k by angle (deg) — Rodrigues. */
const rot = (v: V3, k: V3, deg: number): V3 => {
  const t = rad(deg);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
};

export const BONE = { torso: 66, shoulderDrop: 8, shoulderHalf: 18, hipHalf: 12, head: 18, upperArm: 30, forearm: 30, thigh: 42, shin: 42 };

export type Bend = 'fwd' | 'back' | 'in' | 'out' | 'up' | 'down';

/**
 * Arm: give EITHER a world-space `wrist` target (two-bone IK, elbow toward `bend`/`pole`),
 * OR joint angles relative to the torso:
 *  flex 0 = hanging down, 90 = forward horizontal, 180 = overhead;  abd 0 = in the sagittal plane, 90 = out to the side;
 *  elbow 0 = straight; the forearm folds toward `bend` (default fwd).
 */
export interface ArmSpec {
  wrist?: V3;
  flex?: number;
  abd?: number;
  elbow?: number;
  bend?: Bend;
  /** Explicit elbow direction hint in WORLD space (IK mode). */
  pole?: V3;
}

/**
 * Leg: give EITHER a world-space `ankle` target (IK, knee toward `pole`, default forward and slightly outward),
 * OR world-frame angles: flex 0 = straight down, +forward / -back;  abd = outward;  knee = flexion (shin folds toward `kneeHint`,
 * default behind/below the thigh).
 */
export interface LegSpec {
  ankle?: V3;
  flex?: number;
  abd?: number;
  knee?: number;
  kneeHint?: V3;
  pole?: V3;
}

export interface SceneSeg {
  a: V3;
  b: V3;
  width: number;
  /** Optional CSS colour; defaults to the dark furniture tone. Use LIGHT for cables/ropes. */
  color?: string;
}
export const FURNITURE = '#2A312D';
export const CABLE = '#7C867F';

export interface Frame {
  label: string;
  phase: StickPose['phase'];
  /** Pelvis centre. Floor is y = 0. */
  hip: V3;
  /** Torso lean from vertical toward +z in degrees (0 upright, 90 horizontal facing floor, -90 horizontal facing ceiling). */
  pitch?: number;
  /** Torso lean sideways (deg, + toward +x). */
  lean?: number;
  /** Shoulder-line rotation about the spine (deg). */
  twist?: number;
  /** Pelvis rotation about the vertical (deg), independent of the shoulders. */
  pelvisTwist?: number;
  /** Head tilt forward relative to the spine (deg). */
  neck?: number;
  armL?: ArmSpec;
  armR?: ArmSpec;
  legL?: LegSpec;
  legR?: LegSpec;
  prop?: EquipmentProp;
  /** Barbell sleeves: defaults to the wrists. */
  propA?: V3;
  propB?: V3;
  scene?: SceneSeg[];
  arrow?: { from: V3; to: V3 };
}

export interface ViewOptions {
  /** Front-view depth cue: far things drawn higher by k*(-z). Use ~0.6 for lying / planking bodies (looking from the feet). */
  frontTilt?: number;
  /** Shift the figure horizontally on the stage (px), per view. */
  frontShift?: number;
  sideShift?: number;
}

interface Solved {
  neck: V3; head: V3; shL: V3; shR: V3; elL: V3; elR: V3; wrL: V3; wrR: V3; hip: V3; knL: V3; knR: V3; anL: V3; anR: V3;
  frame: Frame; fwd: V3; up: V3; lat: V3;
}

const BEND_LOCAL: Record<Bend, V3> = { fwd: [0, 0, 1], back: [0, 0, -1], in: [1, 0, 0], out: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

function twoBone(root: V3, target: V3, a: number, b: number, pole: V3): { mid: V3; end: V3 } {
  const d = sub(target, root);
  const full = len(d);
  const dist = Math.min(Math.max(full, 1e-3), a + b - 0.02);
  const dir = norm(d);
  const along = (a * a - b * b + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(a * a - along * along, 0));
  let pp = sub(pole, mul(dir, dot(pole, dir)));
  if (len(pp) < 1e-4) pp = sub([0, 0, 1], mul(dir, dir[2]));
  if (len(pp) < 1e-4) pp = sub([1, 0, 0], mul(dir, dir[0]));
  const mid = add(add(root, mul(dir, along)), mul(norm(pp), h));
  return { mid, end: add(root, mul(dir, dist)) };
}

function solve(f: Frame): Solved {
  const pitch = f.pitch ?? 0;
  const lean = f.lean ?? 0;
  // Spine direction (hip -> neck)
  let up = norm([Math.sin(rad(lean)) * Math.cos(rad(pitch)), Math.cos(rad(lean)) * Math.cos(rad(pitch)), Math.sin(rad(pitch))]);
  // Lateral axis perpendicular to the spine
  let lat: V3 = sub([1, 0, 0], mul(up, up[0]));
  if (len(lat) < 1e-3) lat = sub([0, 0, 1], mul(up, up[2]));
  lat = norm(lat);
  if (f.twist) lat = rot(lat, up, f.twist);
  const fwd = norm(cross(lat, up));
  const hip = f.hip;
  const neck = add(hip, mul(up, BONE.torso));
  const shMid = sub(neck, mul(up, BONE.shoulderDrop));
  const shL = sub(shMid, mul(lat, BONE.shoulderHalf));
  const shR = add(shMid, mul(lat, BONE.shoulderHalf));
  const headDir = f.neck ? rot(up, lat, -f.neck) : up;
  const head = add(neck, mul(headDir, BONE.head));

  // pelvis axis
  let pl: V3 = [1, 0, 0];
  if (f.pelvisTwist) pl = rot(pl, [0, 1, 0], f.pelvisTwist);
  // when the torso is horizontal the pelvis follows the torso's lateral axis
  const pelvisLat = Math.abs(up[1]) < 0.5 ? lat : norm(sub(pl, mul(up, dot(pl, up))));
  const hpL = sub(hip, mul(pelvisLat, BONE.hipHalf));
  const hpR = add(hip, mul(pelvisLat, BONE.hipHalf));

  const arm = (sh: V3, s: ArmSpec | undefined, side: -1 | 1) => {
    const spec: ArmSpec = s ?? { flex: 0, abd: 8 };
    if (spec.wrist) {
      const hint = spec.pole ?? add(mul(lat, side * 0.6), mul(sub([0, 0, 0], fwd), 0.2));
      const poleV = spec.pole ?? (spec.bend ? toWorld(BEND_LOCAL[spec.bend], lat, up, fwd, side) : add(mul(lat, side * 0.7), mul(up, -0.7)));
      void hint;
      const r = twoBone(sh, spec.wrist, BONE.upperArm, BONE.forearm, poleV);
      return { el: r.mid, wr: r.end };
    }
    const flex = spec.flex ?? 0;
    const abd = spec.abd ?? 8;
    // local (lat,up,fwd): outward is side * lat
    let v: V3 = [Math.sin(rad(abd)), -Math.cos(rad(abd)), 0];
    const y2 = v[1] * Math.cos(rad(flex)) + v[2] * Math.sin(rad(flex));
    const z2 = -v[1] * Math.sin(rad(flex)) + v[2] * Math.cos(rad(flex));
    v = [v[0], y2, z2];
    const u = norm(add(add(mul(lat, side * v[0]), mul(up, v[1])), mul(fwd, v[2])));
    const e = spec.elbow ?? 0;
    const hint = toWorld(BEND_LOCAL[spec.bend ?? 'fwd'], lat, up, fwd, side);
    let hp = sub(hint, mul(u, dot(hint, u)));
    if (len(hp) < 1e-3) hp = sub(mul(up, -1), mul(u, dot(mul(up, -1), u)));
    const fdir = norm(add(mul(u, Math.cos(rad(e))), mul(norm(hp), Math.sin(rad(e)))));
    const el = add(sh, mul(u, BONE.upperArm));
    return { el, wr: add(el, mul(fdir, BONE.forearm)) };
  };

  const leg = (hp: V3, s: LegSpec | undefined, side: -1 | 1) => {
    const spec: LegSpec = s ?? { flex: 0, abd: 4 };
    if (spec.ankle) {
      const pole = spec.pole ?? [side * 0.25, 0, 1];
      const r = twoBone(hp, spec.ankle, BONE.thigh, BONE.shin, pole);
      return { kn: r.mid, an: r.end };
    }
    const flex = spec.flex ?? 0;
    const abd = spec.abd ?? 4;
    let t: V3 = [Math.sin(rad(abd)) * side, -Math.cos(rad(abd)), 0];
    const y2 = t[1] * Math.cos(rad(flex)) + t[2] * Math.sin(rad(flex));
    const z2 = -t[1] * Math.sin(rad(flex)) + t[2] * Math.cos(rad(flex));
    t = norm([t[0], y2, z2]);
    const k = spec.knee ?? 0;
    const hint = spec.kneeHint ?? [0, -0.2, -1];
    let hpp = sub(hint, mul(t, dot(hint, t)));
    if (len(hpp) < 1e-3) hpp = [0, 0, -1];
    const s2 = norm(add(mul(t, Math.cos(rad(k))), mul(norm(hpp), Math.sin(rad(k)))));
    const kn = add(hp, mul(t, BONE.thigh));
    return { kn, an: add(kn, mul(s2, BONE.shin)) };
  };

  const aL = arm(shL, f.armL, -1);
  const aR = arm(shR, f.armR, 1);
  const lL = leg(hpL, f.legL, -1);
  const lR = leg(hpR, f.legR, 1);
  return { neck, head, shL, shR, elL: aL.el, elR: aR.el, wrL: aL.wr, wrR: aR.wr, hip, knL: lL.kn, knR: lR.kn, anL: lL.an, anR: lR.an, frame: f, fwd, up, lat };
}

function toWorld(l: V3, lat: V3, up: V3, fwd: V3, side: -1 | 1): V3 {
  return add(add(mul(lat, l[0] * side), mul(up, l[1])), mul(fwd, l[2]));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function projector(view: 'front' | 'side', o: ViewOptions) {
  const tilt = view === 'front' ? o.frontTilt ?? 0 : 0;
  const shift = view === 'front' ? o.frontShift ?? 0 : o.sideShift ?? 0;
  return (p: V3): Point2D => {
    const sx = view === 'front' ? p[0] : p[2];
    return { x: r1(120 + shift + sx), y: r1(212 - p[1] - tilt * -p[2]) };
  };
}

function toPose(s: Solved, view: 'front' | 'side', o: ViewOptions): StickPose {
  const P = projector(view, o);
  const f = s.frame;
  const pose: StickPose = {
    label: f.label,
    phase: f.phase,
    head: P(s.head), neck: P(s.neck),
    shoulderL: P(s.shL), shoulderR: P(s.shR),
    elbowL: P(s.elL), elbowR: P(s.elR),
    wristL: P(s.wrL), wristR: P(s.wrR),
    hip: P(s.hip),
    kneeL: P(s.knL), kneeR: P(s.knR),
    ankleL: P(s.anL), ankleR: P(s.anR),
  };
  if (f.prop && f.prop !== 'none') {
    pose.equipment = f.prop;
    pose.propAnchorA = P(f.propA ?? s.wrL);
    pose.propAnchorB = P(f.propB ?? s.wrR);
  }
  if (f.scene?.length) {
    pose.scenery = f.scene.map((g) => ({ from: P(g.a), to: P(g.b), width: g.width, ...(g.color ? { color: g.color } : {}) }));
  }
  if (f.arrow) pose.motionArrow = { from: P(f.arrow.from), to: P(f.arrow.to) };
  return pose;
}

/** Project keyframes to both views. */
export function renderViews(frames: Frame[], opts: ViewOptions = {}): { front: StickPose[]; side: StickPose[] } {
  const solved = frames.map(solve);
  return { front: solved.map((s) => toPose(s, 'front', opts)), side: solved.map((s) => toPose(s, 'side', opts)) };
}

/** Linear blend of two frames' numeric fields is NOT done here; keyframes are interpolated in 2D by the player. */

// ---------- scenery helpers ----------
export const seg = (a: V3, b: V3, width: number, color?: string): SceneSeg => ({ a, b, width, ...(color ? { color } : {}) });

/** A bench pad from `a` (head end) to `b` (foot end) with two legs to the floor. Centered laterally. */
export function bench(a: V3, b: V3, width = 36): SceneSeg[] {
  const legAt = (p: V3, x: number): SceneSeg => seg([x, 0, p[2]], [x, Math.max(p[1] - 6, 0), p[2]], 5);
  return [seg(a, b, width), legAt(a, 0), legAt(b, 0)];
}
/** Cable from a fixed pulley point to a hand. */
export const cable = (pulley: V3, hand: V3): SceneSeg => seg(pulley, hand, 1.6, CABLE);
/** A vertical post (pulley tower / machine column). */
export const post = (x: number, z: number, h = 190): SceneSeg => seg([x, 0, z], [x, h, z], 6);

/** World point from the hip along the torso: handy for chest-relative targets. */
export function bodyFrame(f: Frame) {
  const s = solve(f);
  return { up: s.up, fwd: s.fwd, lat: s.lat, neck: s.neck, shoulderL: s.shL, shoulderR: s.shR, hip: s.hip };
}

/** Stage helpers. */
export const FLOOR = 0;
export const ANKLE_H = 2;
export const STAND_HIP_Y = ANKLE_H + BONE.thigh + BONE.shin; // 86 with straight legs
export const feet = (halfWidth = 16, z = 0): { legL: LegSpec; legR: LegSpec } => ({
  legL: { ankle: [-halfWidth, ANKLE_H, z] },
  legR: { ankle: [halfWidth, ANKLE_H, z] },
});
