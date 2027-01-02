/**
 * Draws one moment of an exercise as a flat list of shapes, back to front. Both apps turn that list into SVG elements one by one, so the
 * picture is the same everywhere. Plain arithmetic: no 3D library, no images, no canvas.
 *
 * The camera looks along `yaw` (0 = from the front, 90 = from the person's L side, 180 = from behind) and slightly down. The light comes from the upper
 * left of the viewer and moves with the camera, so every view is lit in the same way.
 */
import type { FineMuscleId, MuscleRole } from '../../data/anatomy/muscles.ts';
import { MUSCLES, RELIEF, RINGS, denser, type Muscle, type Part, type Ring, type Row } from './body.ts';
import { GROUND, poseAt, type Limb, type Moment, type Motion, type Prop, type Skeleton } from './motion.ts';
import { frontOf, rollOf, type Hand } from './skeleton.ts';
import { add, clamp, cross, dist, dot, len, mad, mix, mul, norm, perp, slerp, smooth, spin, sub, type V3 } from './vec.ts';

export interface Camera { yaw: number; pitch: number }
/** Colour across a shape, from (x1, y1) to (x2, y2). */
export interface Gradient { x1: number; y1: number; x2: number; y2: number; stops: string[] }
export interface Shape {
  d: string;
  fill?: string | Gradient;
  stroke?: string;
  /** Stroke width. */
  sw?: number;
  opacity?: number;
  /** Set on lit muscles, for tapping. */
  muscle?: FineMuscleId;
}
export type Roles = ReadonlyMap<FineMuscleId, MuscleRole>;
export interface Box { x: number; y: number; w: number; h: number }

type RGB = readonly [number, number, number];
/** Dark, middle and light of each material, in the app's own greys and lime. */
const TONES: Record<'body' | 'primary' | 'secondary' | 'stabiliser' | 'pad' | 'steel' | 'plate', readonly [RGB, RGB, RGB]> = {
  body: [[44, 51, 47], [126, 136, 129], [214, 221, 215]],
  primary: [[86, 128, 30], [168, 226, 84], [214, 255, 150]],
  secondary: [[66, 92, 40], [124, 163, 78], [184, 216, 138]],
  stabiliser: [[62, 76, 58], [128, 146, 114], [196, 212, 180]],
  pad: [[24, 29, 26], [44, 52, 47], [70, 80, 73]],
  steel: [[74, 82, 77], [140, 149, 142], [214, 220, 214]],
  plate: [[20, 24, 22], [40, 47, 43], [84, 94, 87]],
};
const EDGE = '#101311';
/** Under every part of the body: a thin dark seam where it crosses another one. */
const seam = (d: string, small: boolean | undefined, k = 1): Shape => ({ d, stroke: EDGE, sw: (small ? 2.2 : 1.3) * k, opacity: small ? 0.85 : 0.7 });
const LIGHT: V3 = norm([-0.5, 0.72, 0.6]);

const hex = (c: RGB): string => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
const tone = (k: keyof typeof TONES, light: number): string => {
  const [a, b, c] = TONES[k], x = clamp(light, 0, 1), lo = x < 0.5 ? a : b, hi = x < 0.5 ? b : c, t = x < 0.5 ? x * 2 : x * 2 - 1;
  return hex([lo[0] + (hi[0] - lo[0]) * t, lo[1] + (hi[1] - lo[1]) * t, lo[2] + (hi[2] - lo[2]) * t]);
};
const n1 = (v: number): string => String(Math.round(v * 10) / 10);

// ---------- camera ----------
interface View { right: V3; top: V3; to: V3; light: V3 }
function viewOf(c: Camera): View {
  const y = (c.yaw * Math.PI) / 180, p = (c.pitch * Math.PI) / 180, flat: V3 = [-Math.sin(y), 0, Math.cos(y)], right: V3 = [Math.cos(y), 0, Math.sin(y)];
  const to: V3 = add(mul(flat, Math.cos(p)), [0, Math.sin(p), 0]), top: V3 = add([0, Math.cos(p), 0], mul(flat, -Math.sin(p)));
  return { right, top, to, light: add(add(mul(right, LIGHT[0]), mul(top, LIGHT[1])), mul(to, LIGHT[2])) };
}
type P2 = readonly [number, number];
const px = (v: View, p: V3): P2 => [dot(p, v.right), -dot(p, v.top)];
/** Soft light: it wraps around forms, and surfaces that turn away from the viewer get a little darker, which makes them read as round. */
const lit = (v: View, n: V3): number => 0.2 + 0.62 * (0.5 + 0.5 * dot(n, v.light)) ** 1.25 + 0.2 * smooth(dot(n, v.to), 0, 0.75);

// ---------- paths ----------
/** A smooth line through points, as the continuation of a path. */
function curve(p: readonly P2[], first: 'M' | 'L'): string {
  let d = `${first}${n1(p[0][0])} ${n1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return d;
}
const poly = (p: readonly P2[]): string => `M${p.map((q) => `${n1(q[0])} ${n1(q[1])}`).join('L')}Z`;
const circle = (c: P2, r: number): string => `M${n1(c[0] - r)} ${n1(c[1])}A${n1(r)} ${n1(r)} 0 1 0 ${n1(c[0] + r)} ${n1(c[1])}A${n1(r)} ${n1(r)} 0 1 0 ${n1(c[0] - r)} ${n1(c[1])}Z`;
/** The outline of an oval with half-axes `a` and `b` (3D), seen by the camera. */
function oval(v: View, c: V3, a: V3, b: V3): string {
  const o = px(v, c), p = px(v, a), q = px(v, b);
  // Half-axes of the projected ellipse, from its two conjugate radii.
  const s = p[0] * p[0] + p[1] * p[1] + q[0] * q[0] + q[1] * q[1], k = Math.abs(p[0] * q[1] - p[1] * q[0]), f = Math.sqrt(Math.max(0, s * s / 4 - k * k)), R = Math.sqrt(s / 2 + f), r = Math.sqrt(Math.max(0.0001, s / 2 - f));
  const t = 0.5 * Math.atan2(2 * (p[0] * q[0] + p[1] * q[1]), p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]), dx = p[0] * Math.cos(t) + q[0] * Math.sin(t), dy = p[1] * Math.cos(t) + q[1] * Math.sin(t);
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, rot = (Math.atan2(uy, ux) * 180) / Math.PI;
  const e = `A${n1(R)} ${n1(Math.max(r, 0.05))} ${n1(rot)} 1 0 `;
  return `M${n1(o[0] - ux * R)} ${n1(o[1] - uy * R)}${e}${n1(o[0] + ux * R)} ${n1(o[1] + uy * R)}${e}${n1(o[0] - ux * R)} ${n1(o[1] - uy * R)}Z`;
}
const area = (p: readonly P2[]): number => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);

// ---------- rounded segments ----------
/** A segment with oval cross-sections: where its bone runs and which way its width and depth point, at every `t`. */
interface Solid { rings: readonly Ring[]; at: (t: number) => { c: V3; u: V3; v: V3 }; a: V3; b: V3 }
const straight = (a: V3, b: V3, u: V3, v: V3, rings: readonly Ring[]): Solid => ({ rings, a, b, at: (t) => ({ c: mix(a, b, t), u, v }) });
const ringAt = (rings: readonly Ring[], t: number): Ring => {
  let i = 0;
  while (i < rings.length - 2 && rings[i + 1][0] < t) i++;
  const p = rings[i], q = rings[i + 1], k = clamp((t - p[0]) / (q[0] - p[0]), 0, 1);
  return [t, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k, p[3] + (q[3] - p[3]) * k];
};

const denses = new WeakMap<object, readonly Ring[]>();
const dense = (r: readonly Ring[]): readonly Ring[] => { let d = denses.get(r); if (!d) denses.set(r, (d = denser(r))); return d; };

interface Skin { outline: string; paint: (k: keyof typeof TONES, lift?: number) => Gradient }
function skin(v: View, s: Solid): Skin {
  const axis = norm(sub(s.b, s.a)), q = px(v, axis), ql = Math.hypot(q[0], q[1]), end = ql < 0.05, across: P2 = end ? [1, 0] : [-q[1] / ql, q[0] / ql];
  const p3 = add(mul(v.right, across[0]), mul(v.top, -across[1]));
  const left: P2[] = [], right: P2[] = [];
  let caps = '', wide = 0;
  const foreshortened = Math.abs(dot(axis, v.to)) > 0.45;
  const rings = foreshortened ? dense(s.rings) : s.rings;
  rings.forEach((r, i) => {
    const f = s.at(r[0]), c = mad(f.c, f.v, r[3]), up = dot(f.u, p3), vp = dot(f.v, p3), h = Math.hypot(r[1] * up, r[2] * vp) || 0.01;
    const o = add(mul(f.u, (r[1] * r[1] * up) / h), mul(f.v, (r[2] * r[2] * vp) / h));
    left.push(px(v, add(c, o))); right.push(px(v, sub(c, o)));
    wide = Math.max(wide, h);
    if (foreshortened || i === 0 || i === rings.length - 1) caps += oval(v, c, mul(f.u, r[1]), mul(f.v, r[2]));
  });
  const ring = [...left, ...right.slice().reverse()];
  // Every piece has to wind the same way, or overlaps would become holes.
  const body = area(ring) < 0 ? `${curve(left, 'M')}${curve(right.slice().reverse(), 'L')}Z` : `${curve(right, 'M')}${curve(left.slice().reverse(), 'L')}Z`;
  const facing = norm(cross(axis, p3)), toCamera = dot(facing, v.to) < 0 ? mul(facing, -1) : facing, mid = px(v, s.at(0.5).c);
  const light = (x: number) => lit(v, add(mul(p3, x), mul(toCamera, Math.sqrt(Math.max(0, 1 - x * x)))));
  const at = [1, 0.6, 0.1, -0.45, -1].map(light);
  return { outline: body + caps, paint: (k, lift = 0) => ({ x1: mid[0] + across[0] * wide, y1: mid[1] + across[1] * wide, x2: mid[0] - across[0] * wide, y2: mid[1] - across[1] * wide, stops: at.map((l) => tone(k, l + lift)) }) };
}

/** The visible part of a muscle area; empty when it is on the far side. `mirror` swaps the outer and inner side. */
function patch(v: View, s: Solid, rows: readonly Row[], mirror: boolean): string {
  const A: P2[] = [], B: P2[] = [];
  let widest = rows[0], most = 0;
  for (const r of rows) if (r[2] - r[1] > widest[2] - widest[1]) widest = r;
  const sign = mirror ? -1 : 1, centre = (sign * (widest[1] + widest[2])) / 2;
  const point = (t: number, deg: number) => { const r = ringAt(s.rings, t), f = s.at(t), x = (deg * Math.PI) / 180; return px(v, add(add(mad(f.c, f.v, r[3]), mul(f.u, r[1] * Math.sin(x))), mul(f.v, r[2] * Math.cos(x)))); };
  for (const [t, from, to, tOut = t] of rows) {
    const r = ringAt(s.rings, t), f = s.at(t), mid = (Math.atan2(dot(f.u, v.to) / r[1], dot(f.v, v.to) / r[2]) * 180) / Math.PI, turn = Math.round((mid - centre) / 360) * 360;
    const a = clamp(sign * from + turn, mid - 89, mid + 89), b = clamp(sign * to + turn, mid - 89, mid + 89), span = Math.abs(b - a);
    if (span < 1.5) { if (A.length) break; continue; }
    most = Math.max(most, span);
    A.push(point(t, a)); B.push(point(tOut, b));
  }
  if (A.length < 2 || most < 9) return '';
  // Rounded ends: a little beyond the first and the last row.
  const n = A.length, end = (i: number, j: number): string => {
    const mx = (A[i][0] + B[i][0]) / 2, my = (A[i][1] + B[i][1]) / 2, dx = mx - (A[j][0] + B[j][0]) / 2, dy = my - (A[j][1] + B[j][1]) / 2, l = Math.hypot(dx, dy) || 1, k = Math.min(1.5, Math.hypot(A[i][0] - B[i][0], A[i][1] - B[i][1]) * 0.22);
    return `${n1(mx + (dx / l) * k)} ${n1(my + (dy / l) * k)}`;
  };
  return `${curve(A, 'M')}Q${end(n - 1, n - 2)} ${n1(B[n - 1][0])} ${n1(B[n - 1][1])}${curve(B.slice().reverse(), 'L')}Q${end(0, 1)} ${n1(A[0][0])} ${n1(A[0][1])}Z`;
}

// ---------- the body, segment by segment ----------
interface Item {
  id: string;
  a: V3; b: V3;
  /** Thickness used to see whether two things overlap. */
  r: number;
  shapes: Shape[];
  /** The corners-and-sides kind, which needs its own depth test. */
  block?: Block;
  /** Joint it hangs on, for the order of neighbours. */
  on?: string;
  /** How it is drawn when it would hide the body: as if it were made of glass. */
  glass?: Shape[];
}
interface Block { c: V3; axes: [V3, V3, V3]; half: V3 }

/** Which way the front of both bones points. Knees point to the front, elbows to the back. */
function fronts(l: Limb, sign: 1 | -1): [V3, V3] {
  const f = mul(l.pole, sign);
  return [perp(f, norm(sub(l.mid, l.root))), perp(f, norm(sub(l.end, l.mid)))];
}

export interface DrawOptions {
  camera: Camera;
  roles?: Roles;
  /** Small pictures leave out what cannot be seen at that size. */
  small?: boolean;
  /** Draw the muscles of one role on one body part as one shape. Same picture with fewer shapes, but they cannot be told apart. */
  merge?: boolean;
  /** Outline this muscle. */
  selected?: FineMuscleId | null;
  /** Draw the floor. */
  floor?: boolean;
  /** Repetitions before everything starts over, see `poseAt`. */
  reps?: number;
}

function segment(v: View, id: string, part: Part, s: Solid, mirror: boolean, o: DrawOptions, r: number, on?: string): Item {
  const k = skin(v, s), shapes: Shape[] = [seam(k.outline, o.small), { d: k.outline, fill: k.paint('body') }];
  let relief = '';
  const lines: Record<MuscleRole, Array<[FineMuscleId, string]>> = { stabiliser: [], secondary: [], primary: [] };
  for (const m of MUSCLES) {
    if (m.part !== part) continue;
    const role = o.roles?.get(m.id);
    if (!role) continue;
    for (const side of part === 'torso' ? [false, true] : [mirror]) {
      const d = patch(v, s, m.rows, side);
      if (d) lines[role].push([m.id, d]);
    }
  }
  if (!o.small) for (const m of RELIEF) if (m.part === part) for (const side of part === 'torso' ? [false, true] : [mirror]) relief += patch(v, s, m.rows, side);
  if (relief) shapes.push({ d: relief, stroke: '#1d2420', sw: 0.55, opacity: 0.2 });
  if (o.merge) for (const role of ['stabiliser', 'secondary', 'primary'] as const) {
    const d = lines[role].map((l) => l[1]).join('');
    if (d) shapes.push({ d, fill: k.paint(role), stroke: '#1d2420', sw: 0.45 });
    for (const [id, one] of lines[role]) if (o.selected === id) shapes.push({ d: one, stroke: '#ffffff', sw: 1.1 });
  } else for (const role of ['stabiliser', 'secondary', 'primary'] as const) for (const [id, d] of lines[role]) shapes.push({ d, fill: k.paint(role), stroke: o.selected === id ? '#ffffff' : '#1d2420', sw: o.selected === id ? 1.1 : 0.45, muscle: id });
  return { id, a: s.a, b: s.b, r, shapes, on };
}

const HEAD: readonly Ring[] = [[-0.03, 3.2, 3.6, 2.4], [0.05, 4.9, 5.6, 1.9], [0.18, 6.2, 7.4, 1.2], [0.36, 7.1, 8.7, 0.6], [0.56, 7.7, 9.4, 0], [0.74, 7.4, 9.1, -0.4], [0.88, 5.7, 7, -0.6], [0.97, 3, 3.8, -0.6], [1, 1.2, 1.5, -0.6]];
const FIST: readonly Ring[] = [[-0.1, 2.7, 2.3, 0], [0.16, 3.8, 3.3, 0.3], [0.5, 4.5, 4.1, 0.6], [0.82, 4.2, 3.9, 0.6], [1.02, 3, 2.7, 0.4], [1.08, 1.6, 1.4, 0.3]];
const PALM: readonly Ring[] = [[-0.06, 2.6, 2, 0], [0.12, 3.3, 2, 0], [0.34, 4.1, 1.9, 0], [0.52, 4, 1.6, 0.2], [0.75, 3.5, 1.4, 0.6], [0.93, 2.6, 1.1, 1], [1, 1.3, 0.7, 1.1]];
const THUMB: readonly Ring[] = [[0, 1.5, 1.5, 0], [0.4, 1.45, 1.4, 0], [0.8, 1.2, 1.1, 0], [1, 0.6, 0.6, 0]];
const FOOT: readonly Ring[] = [[-0.07, 1.6, 1.4, 0.4], [-0.02, 2.9, 2.9, 0.7], [0.1, 3.5, 4, 1], [0.26, 3.6, 4.1, 1], [0.44, 4, 3.2, 0.2], [0.64, 4.6, 2.3, -0.7], [0.82, 4.6, 1.8, -1.1], [0.95, 3.5, 1.3, -1.4], [1.01, 1.6, 0.8, -1.6]];

/** A chest that breathes: a few millimetres deeper and wider. */
const breathing = (b: number): readonly Ring[] => (Math.abs(b) < 0.02 ? RINGS.torso : RINGS.torso.map((r): Ring => { const k = b * smooth(r[0], 0.3, 0.62) * (1 - smooth(r[0], 0.8, 0.92)); return [r[0], r[1] + k * 0.22, r[2] + k * 0.42, r[3] + k * 0.16]; }));

function bodyItems(v: View, b: Skeleton, o: DrawOptions): Item[] {
  const fwd = frontOf(b), out: Item[] = [], headWay = norm(sub(b.head, b.neck));
  const torso: Solid = { rings: breathing(b.breath), a: b.hip, b: b.neck, at: (t) => { const k = clamp(t, 0, 1), u = slerp(b.pelvis, b.shoulders, smooth(t, 0.05, 0.75)), w = slerp(b.low, b.chest, k), c = t > 1 ? mad(b.neck, headWay, (t - 1) * 66) : t < 0 ? mad(b.hip, b.low, t * 66) : mad(mix(b.hip, b.neck, t), b.bulge, 4 * t * (1 - t)); return { c, u, v: norm(cross(u, w)) }; } };
  out.push(segment(v, 'torso', 'torso', torso, false, o, 14));
  // Head: an egg with a narrower jaw in front, which is all it takes to see where someone looks.
  const crown = mad(b.head, headWay, 11.8), chin = mad(b.head, headWay, -11), face = perp(fwd, headWay), h = skin(v, straight(chin, crown, norm(cross(headWay, face)), face, HEAD));
  out.push({ id: 'head', a: chin, b: crown, r: 9, on: 'torso', shapes: [seam(h.outline, o.small), { d: h.outline, fill: h.paint('body') }] });

  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? -1 : 1, mirror = side === 'L', arm = b[`arm${side}`], leg = b[`leg${side}`], hand = b[`hand${side}`], foot = b[`foot${side}`];
    // The outer side is `u`; it is always R, so the L limbs read the angles mirrored.
    const ud = norm(sub(arm.mid, arm.root)), fd = norm(sub(arm.wrist, arm.mid)), af = perp(mul(arm.pole, -1), ud), ff = perp(mul(arm.pole, -1), fd);
    out.push(segment(v, `upperArm${side}`, 'upperArm', straight(arm.root, arm.mid, norm(cross(af, mul(ud, -1))), af, RINGS.upperArm), mirror, o, 6, 'torso'));
    // The forearm turns with the hand: not at the elbow, all the way at the wrist.
    let roll = rollOf(side, fd, arm.pole, hand.palm);
    if (roll < -0.9) roll += Math.PI * 2;
    const wristEnd = mad(arm.mid, fd, 26.2), fore: Solid = { rings: RINGS.forearm, a: arm.mid, b: wristEnd, at: (t) => { const f = spin(ff, fd, sign * roll * 0.7 * smooth(t, 0.05, 0.95)); return { c: mix(arm.mid, wristEnd, t), u: norm(cross(f, mul(fd, -1))), v: f }; } };
    out.push(segment(v, `forearm${side}`, 'forearm', fore, mirror, o, 4.5, `upperArm${side}`));
    out.push(handItem(v, `hand${side}`, hand, arm.wrist, sign, o, `forearm${side}`));

    const [tf, sf] = fronts(leg, 1), td = norm(sub(leg.mid, leg.root)), sd = norm(sub(leg.end, leg.mid));
    out.push(segment(v, `thigh${side}`, 'thigh', straight(leg.root, leg.mid, norm(cross(tf, mul(td, -1))), tf, RINGS.thigh), mirror, o, 8.5, 'torso'));
    out.push(segment(v, `shin${side}`, 'shin', straight(leg.mid, leg.end, norm(cross(sf, mul(sd, -1))), sf, RINGS.shin), mirror, o, 5.5, `thigh${side}`));
    // Foot: stiff up to the ball, where the toes bend.
    const heel = mad(mad(leg.end, foot.dir, -5), foot.up, -3), ball = mad(heel, foot.dir, 17), lat = norm(cross(foot.up, mul(foot.dir, -1))), rise = perp(foot.up, foot.toes), under = mad(ball, foot.up, -3);
    const ft: Solid = { rings: FOOT, a: heel, b: mad(mad(under, rise, 3), foot.toes, 8), at: (t) => { const k = smooth(t, 0.6, 0.8), stiff = mad(heel, foot.dir, t * 25), bent = mad(mad(under, rise, 3), foot.toes, t * 25 - 17); return { c: mix(stiff, bent, k), u: lat, v: slerp(foot.up, rise, k) }; } }, fk = skin(v, ft);
    out.push({ id: `foot${side}`, a: heel, b: ft.b, r: 4, on: `shin${side}`, shapes: [seam(fk.outline, o.small, 0.85), { d: fk.outline, fill: fk.paint('body') }] });
  }
  return out;
}
function handItem(v: View, id: string, hand: Hand, wrist: V3, sign: number, o: DrawOptions, on: string): Item {
  const { dir, palm } = hand, fist = hand.shape === 'fist', across = norm(cross(palm, mul(dir, -1))), thumbWay = mul(cross(dir, palm), -sign);
  const from = mad(mad(wrist, dir, fist ? 0.6 : -0.6), palm, hand.shape === 'flat' ? 1.2 : 0), to = mad(from, dir, fist ? 10 : 17), k = skin(v, straight(from, to, across, palm, fist ? FIST : PALM));
  // The thumb closes over the fingers, or lies beside an open hand.
  const a = fist ? mad(mad(mad(from, dir, 1.8), thumbWay, 3.1), palm, 1.6) : mad(mad(from, dir, 3.5), thumbWay, 2.6), b = fist ? mad(mad(mad(from, dir, 6.2), thumbWay, 2.6), palm, 4.3) : mad(mad(a, dir, 5.6), thumbWay, 3), t = skin(v, straight(a, b, norm(cross(norm(sub(b, a)), palm)), palm, THUMB)), d = fist ? k.outline : k.outline + t.outline;
  return { id, a: from, b: to, r: 4, on, shapes: [seam(d, o.small, 0.85), { d, fill: k.paint('body') }, ...(fist && !o.small && dot(palm, v.to) > -0.25 ? [{ d: t.outline, stroke: '#1d2420', sw: 0.5, opacity: 0.35 }, { d: t.outline, fill: t.paint('body', 0.03) }] : [])] };
}

// ---------- equipment ----------
function rod(v: View, id: string, a: V3, b: V3, w: number, k: keyof typeof TONES): Item {
  const p = px(v, a), q = px(v, b), d = `M${n1(p[0])} ${n1(p[1])}L${n1(q[0] + (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.1 ? 0.1 : 0))} ${n1(q[1])}`, u = norm(sub(b, a)), up = perp(v.light, u), l = lit(v, norm(add(up, v.to)));
  return { id, a, b, r: w / 2, ...(k === 'pad' && dist(a, b) > 40 && Math.abs(a[1] - b[1]) / dist(a, b) > 0.8 ? { glass: [{ d, stroke: tone('steel', 0.3), sw: w, opacity: 0.28 }] } : {}), shapes: [{ d, stroke: EDGE, sw: w + 1.2 }, { d, stroke: tone(k, l - 0.16), sw: w }, ...(w > 2.4 ? [{ d, stroke: tone(k, l + 0.16), sw: w * 0.4, opacity: 0.8 }] : [])] };
}
/** A flat cylinder: a plate on a bar, or the head of a dumbbell. */
function disc(v: View, id: string, c: V3, axis: V3, R: number, h: number, k: keyof typeof TONES): Item {
  const u = perp([0, 1, 0], axis, [1, 0, 0]), w = norm(cross(axis, u)), near = dot(axis, v.to) >= 0 ? 1 : -1, f = mad(c, axis, (near * h) / 2), g = mad(c, axis, (-near * h) / 2), A = mul(u, R), B = mul(w, R);
  const q = px(v, axis), ql = Math.hypot(q[0], q[1]), face = oval(v, f, A, B), back = oval(v, g, A, B), shapes: Shape[] = [];
  let side = back;
  if (ql > 0.05) { const e = add(mul(v.right, -q[1] / ql), mul(v.top, -q[0] / ql)), t = norm(sub(e, mul(axis, dot(e, axis)))), ring = [px(v, mad(f, t, R)), px(v, mad(g, t, R)), px(v, mad(g, t, -R)), px(v, mad(f, t, -R))]; side += poly(area(ring) < 0 ? ring : ring.slice().reverse()); }
  const l = lit(v, norm(add(v.light, v.to)));
  shapes.push({ d: side + face, stroke: EDGE, sw: 1.6, fill: tone(k, l - 0.25) }, { d: side, fill: tone(k, l - 0.1) }, { d: face, fill: tone(k, lit(v, mul(axis, near)) + 0.06), stroke: tone(k, 0.95), sw: 0.7 });
  if (R > 7) shapes.push({ d: oval(v, f, mul(A, 0.62), mul(B, 0.62)), stroke: tone(k, 0.8), sw: 0.5, opacity: 0.7 }, { d: oval(v, f, mul(A, 0.2), mul(B, 0.2)), fill: tone('steel', 0.6) });
  return { id, a: mad(c, axis, -h / 2), b: mad(c, axis, h / 2), r: R * 0.8, shapes, ...(R > 9 ? { glass: [{ d: back, stroke: tone('steel', 0.4), sw: 0.6, opacity: 0.3 }, { d: face, fill: tone('steel', 0.4), opacity: 0.16 }, { d: face, stroke: tone('steel', 0.5), sw: 0.9, opacity: 0.6 }, { d: oval(v, f, mul(A, 0.2), mul(B, 0.2)), fill: tone('steel', 0.6), opacity: 0.7 }] } : {}) };
}
function block(v: View, id: string, c: V3, axes: [V3, V3, V3], half: V3, k: keyof typeof TONES): Item {
  const shapes: Shape[] = [], corner = (i: number, j: number, l: number) => px(v, mad(mad(mad(c, axes[0], i * half[0]), axes[1], j * half[1]), axes[2], l * half[2]));
  const faces: Array<[V3, P2[]]> = [];
  for (let n = 0; n < 3; n++) for (const s of [-1, 1]) {
    const normal = mul(axes[n], s);
    if (dot(normal, v.to) < 0.01) continue;
    const q = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => (n === 0 ? corner(s, x, y) : n === 1 ? corner(x, s, y) : corner(x, y, s)));
    faces.push([normal, q]);
  }
  for (const [, q] of faces) shapes.push({ d: poly(q), stroke: EDGE, sw: 3.4 });
  for (const [normal, q] of faces) { const t = tone(k, lit(v, normal) + 0.05); shapes.push({ d: poly(q), fill: t, stroke: t, sw: 1.8 }); }
  const d = faces.map(([, q]) => poly(q)).join('');
  return { id, a: mad(c, axes[2], -half[2]), b: mad(c, axes[2], half[2]), r: Math.max(half[0], half[1]), shapes, block: { c, axes, half }, glass: [{ d, fill: tone('steel', 0.35), opacity: 0.14 }, { d, stroke: tone('steel', 0.4), sw: 0.8, opacity: 0.4 }] };
}

const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
function propItems(v: View, now: Moment, m: Motion): Item[] {
  const out: Item[] = [], body = mix(now.body.hip, now.body.neck, 0.5), props = now.props;
  const done = new Set<number>();
  // Benches were drawn as thick lines: a leg that ended inside one now reaches the underside of the pad.
  const under = (q: V3): V3 => {
    for (const p of props) {
      const d = sub(p.b, p.a), L = Math.hypot(d[1], d[2]);
      if (p.kind !== 'furniture' || Math.max(p.w, p.h) < 15 || Math.abs(d[0]) > 4 || L < 20 || Math.abs(d[2]) < 8) continue;
      const k = (q[2] - p.a[2]) / d[2], y = p.a[1] + d[1] * k + p.h / 2 - 6;
      if (k > -0.12 && k < 1.12 && q[1] < y && y - q[1] < 34) return [q[0], y, q[2]];
    }
    return q;
  };
  for (const i of m.loose) done.add(i);
  if (m.yoke) { const l = now.body.armL.end, r = now.body.armR.end, w = norm(sub(r, l), X); out.push(rod(v, 'handle', mad(l, w, -6), mad(r, w, 6), 2.6, 'steel')); }
  props.forEach((p, i) => {
    if (done.has(i)) return;
    const id = `prop${i}`, d = sub(p.b, p.a), L = len(d);
    if (p.kind === 'cable' || p.kind === 'band') {
      const a = px(v, p.a), b = px(v, p.b), line = `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`;
      out.push({ id, a: p.a, b: p.b, r: 0.8, shapes: [{ d: line, stroke: p.kind === 'band' ? '#7FA9C9' : '#7C867F', sw: p.kind === 'band' ? 2 : 1.3 }] });
      return;
    }
    const fat = Math.max(p.w, p.h);
    // Level slabs on top of each other are one box (or one wall); two that cover the same place are one pad.
    if (p.kind === 'furniture' && Math.abs(d[0]) > 12 && Math.abs(d[1]) < 3) {
      const mid = mix(p.a, p.b, 0.5), twin = (q: Prop, k: number) => { const e = sub(q.b, q.a), c = mix(q.a, q.b, 0.5); return k >= i && !done.has(k) && q.kind === 'furniture' && Math.abs(e[1]) < 3 && Math.abs(Math.abs(e[0]) - Math.abs(d[0])) + Math.abs(Math.abs(e[2]) - Math.abs(d[2])) < 2 && Math.abs(c[0] - mid[0]) + Math.abs(c[2] - mid[2]) < 2; };
      let low = mid[1] - p.h / 2, high = mid[1] + p.h / 2, stood = m.steps.has(i), count = 1;
      props.forEach((q, k) => { if (k === i || !twin(q, k)) return; const y = (q.a[1] + q.b[1]) / 2; if (y - q.h / 2 > high + 1.5 || y + q.h / 2 < low - 1.5) return; low = Math.min(low, y - q.h / 2); high = Math.max(high, y + q.h / 2); stood ||= m.steps.has(k); count++; done.add(k); });
      const box = high - low > 14 || low < 5;
      if (box && fat >= 8 && (count > 2 || low < 5)) {
        if (stood) high += GROUND;
        if (low < 5) low = GROUND;
        out.push(block(v, id, [mid[0], (low + high) / 2, mid[2]], [X, Y, Z], [Math.abs(d[0]) / 2, (high - low) / 2, Math.abs(d[2]) > 6 ? Math.abs(d[2]) / 2 : p.w / 2], 'pad'));
        return;
      }
    }
    if (p.kind === 'plate') { out.push(L < 2 ? disc(v, id, p.a, X, p.w / 2, 4, 'plate') : p.w > 14 ? disc(v, id, mix(p.a, p.b, 0.5), norm(d), p.w / 2, Math.min(L, 9), 'plate') : rod(v, id, p.a, p.b, Math.max(4, p.w), 'plate')); return; }
    if (p.kind === 'steel' || fat < 8) {
      // A row of parallel bars is one plate (the foot plate of a leg press).
      if (p.kind === 'furniture' && Math.abs(d[0]) > 20 && Math.abs(d[1]) + Math.abs(d[2]) < 2) {
        let last = i;
        while (props[last + 1] && props[last + 1].kind === 'furniture' && Math.abs(props[last + 1].a[0] - p.a[0]) < 1 && dist(props[last + 1].a, props[last].a) < p.w * 1.6) last++;
        if (last - i >= 3) {
          for (let k = i; k <= last; k++) done.add(k);
          const e = props[last], along = norm(sub(e.a, p.a)), n = norm(cross(X, along));
          out.push(block(v, id, mix(mix(p.a, p.b, 0.5), mix(e.a, e.b, 0.5), 0.5), [X, n, along], [Math.abs(d[0]) / 2, 2.2, dist(p.a, e.a) / 2 + 2], 'pad'));
          return;
        }
      }
      out.push(L < 1 ? (p.kind === 'steel' ? rod(v, id, mad(p.a, X, -4), mad(p.b, X, 4), 3, 'steel') : rod(v, id, mad(p.a, X, -12), mad(p.b, X, 12), p.w, 'pad')) : rod(v, id, Math.abs(d[1]) / L > 0.9 && d[1] > 0 ? p.a : Math.abs(d[1]) / L > 0.9 ? under(p.a) : p.a, Math.abs(d[1]) / L > 0.9 && d[1] > 0 ? under(p.b) : p.b, p.kind === 'steel' ? Math.max(2.4, Math.min(p.w, 4)) : p.w * 0.8, p.kind === 'steel' ? 'steel' : 'pad'));
      return;
    }
    const mid = mix(p.a, p.b, 0.5);
    if (L < 1) { out.push(rod(v, id, mad(mid, X, -15), mad(mid, X, 15), p.w, 'pad')); return; }
    if (Math.abs(d[0]) > 12 && Math.abs(d[2]) > 6 && Math.abs(d[1]) < 3) { out.push(block(v, id, m.steps.has(i) ? mad(mid, Y, GROUND) : mid, [X, Y, Z], [Math.abs(d[0]) / 2, p.h / 2, Math.abs(d[2]) / 2], 'pad')); return; }
    if (Math.abs(d[0]) / L > 0.9) {
      if (p.h > 60) { out.push(block(v, id, mid, [X, Y, Z], [Math.abs(d[0]) / 2, p.h / 2, p.w / 2], 'pad')); return; }
      if (fat < 16) { const low = m.steps.has(i) ? GROUND : 0; out.push(m.steps.has(i) ? block(v, id, mad(mid, Y, low), [X, Y, Z], [Math.abs(d[0]) / 2, p.h / 2, p.w / 2], 'pad') : rod(v, id, p.a, p.b, fat, 'pad')); return; }
      out.push(block(v, id, mad(mid, Y, p.h / 2 - 3.5 + (m.steps.has(i) ? GROUND : 0)), [X, Y, Z], [Math.abs(d[0]) / 2, 3.5, p.w / 2], 'pad'));
      return;
    }
    if (Math.abs(d[0]) < 4) {
      // A pad along the body: its face is where the drawing had its edge, and it is as wide as a back.
      const along = norm(d), slanted = m.mech.armPad && Math.abs(along[1]) > 0.4, n = mul(perp(sub(body, mid), along, Y), slanted ? -1 : 1), face = slanted ? 10 : p.h / 2, upright = Math.abs(along[1]) > 0.97, thick = fat >= 15 ? 6 : p.h, wide = slanted ? 25 : fat >= 15 ? 13 : upright ? p.w / 2 : 11;
      const lat = norm(cross(n, along));
      out.push(block(v, id, mad(mid, n, face - thick / 2), [lat, n, along], [wide, thick / 2, L / 2 + (fat >= 15 ? 4 : 2)], 'pad'));
      return;
    }
    out.push(rod(v, id, p.a, p.b, Math.min(fat, 9), 'pad'));
  });

  if (m.equipment === 'mat') {
    const z = m.keys.flatMap((k) => [k.body.head[2], k.body.armL.end[2], k.body.legL.end[2], k.body.legR.end[2]]), z0 = Math.min(...z) - 14, z1 = Math.max(...z) + 14;
    out.push(block(v, 'mat', [0, GROUND - 0.6, (z0 + z1) / 2], [X, Y, Z], [34, 0.6, (z1 - z0) / 2], 'pad'));
  }
  const { armL, armR } = now.body, h = now.held;
  if (m.equipment === 'barbell' && h) {
    const axis = norm(sub(h.b, h.a), X), half = dist(h.a, h.b) / 2, c = mix(h.a, h.b, 0.5), reach = m.mech.around ? half + 19 : Math.max(half + 10, 42), at = (s: number, e: number) => mad(c, axis, s * e);
    if (m.mech.around) {
      // A trap bar: a six-sided frame around the legs, with a handle on each side and the sleeves for the plates.
      const ahead = norm(cross(axis, Y)), p = (x: number, z: number) => mad(mad(c, axis, x), ahead, z), ring = [p(half + 9, 0), p(half - 6, 27), p(6 - half, 27), p(-half - 9, 0), p(6 - half, -27), p(half - 6, -27)];
      ring.forEach((a, i) => out.push(rod(v, `frame${i}`, a, ring[(i + 1) % 6], 2.8, 'steel')));
      for (const s of [-1, 1]) out.push(rod(v, `handle${s}`, p(s * half, -9), p(s * half, 9), 2.6, 'steel'), rod(v, `arm${s}a`, p(s * half, 9), p(s * (half + 4.5), 9), 2.4, 'steel'), rod(v, `arm${s}b`, p(s * half, -9), p(s * (half + 4.5), -9), 2.4, 'steel'), rod(v, `sleeve${s}`, p(s * (half + 9), 0), p(s * (reach + 9), 0), 2.8, 'steel'));
    } else out.push(rod(v, 'bar', at(-1, reach + 9), at(1, reach + 9), 2.6, 'steel'));
    for (const s of [-1, 1]) out.push(disc(v, `plate${s}`, at(s, reach), axis, m.mech.plates, 4.5, 'plate'), disc(v, `plateB${s}`, at(s, reach + 4.6), axis, m.mech.plates - 3, 3, 'plate'));
  } else if (m.equipment === 'pullup_bar' && h) { const ax = norm(sub(h.b, h.a), X), c = mix(h.a, h.b, 0.5), half = Math.max(dist(h.a, h.b) / 2, dist(armL.end, armR.end) / 2 + 14); out.push(rod(v, 'bar', mad(c, ax, -half), mad(c, ax, half), 3.4, 'steel')); }
  for (const { id, kind, at: c, axis: ax } of now.loads) {
    if (kind === 'dumbbell') {
      out.push(rod(v, `${id}bar`, mad(c, ax, -8), mad(c, ax, 8), 2.6, 'steel'));
      for (const s of [-1, 1]) out.push(disc(v, `${id}${s}`, mad(c, ax, s * 9), ax, 6, 6, 'plate'));
      continue;
    }
    const hang = ax, ball = mad(c, hang, 11), q = px(v, ball), s = skin(v, straight(mad(ball, hang, -8), mad(ball, hang, 8), perp(X, hang), norm(cross(hang, perp(X, hang))), [[0, 3.6, 3.6, 0], [0.12, 6, 6, 0], [0.34, 8.2, 8.2, 0], [0.6, 8.6, 8.6, 0], [0.85, 6.6, 6.6, 0], [1, 4.4, 4.4, 0]]));
    const side = perp(X, hang), g = curve([px(v, mad(mad(c, hang, 4.6), side, -4.6)), px(v, mad(c, side, -4.2)), px(v, mad(c, hang, -1.4)), px(v, mad(c, side, 4.2)), px(v, mad(mad(c, hang, 4.6), side, 4.6))], 'M');
    out.push({ id, a: c, b: mad(ball, hang, 6), r: 8, shapes: [{ d: g, stroke: EDGE, sw: 4 }, { d: g, stroke: tone('steel', 0.5), sw: 2.6 }, { d: s.outline, stroke: EDGE, sw: 1.6, fill: s.paint('plate', 0.12) }, { d: s.outline, fill: s.paint('plate', 0.12) }, { d: circle(q, 3), stroke: tone('plate', 0.9), sw: 0.6 }] });
  }
  return out;
}

// ---------- order ----------
/** 1 when `a` is in front of `b`, -1 when it is behind, 0 when they do not touch in the picture. */
function order(v: View, a: Item, b: Item): number {
  if (a.block || b.block) {
    const p = a.block && splits(v, a.block, b), q = b.block && splits(v, b.block, a);
    if (p?.apart || q?.apart || (p && q && flatGap(v, a, b) > a.r + b.r + 8)) return 0;
    return (p && (!q || p.room >= q.room) ? -p.front : q!.front) || Math.sign(dot(mix(a.a, a.b, 0.5), v.to) - dot(mix(b.a, b.b, 0.5), v.to));
  }
  const near = (x: Item) => dot(mix(x.a, x.b, 0.5), v.to);
  // Neighbours share a joint: what counts is which way they go from there.
  if (a.on === b.id || b.on === a.id) {
    const child = a.on === b.id ? a : b, other = child === a ? b : a, s = child === a ? 1 : -1;
    const joint = child.id.startsWith('upperArm') ? 4 : child.id.startsWith('thigh') ? -5 : child.id === 'head' ? 6 : child.id.startsWith('hand') ? 3 : child.id.startsWith('foot') ? -1.5 : -1.5;
    const ref = other.id === 'torso' ? (child.id.startsWith('thigh') ? dot(other.a, v.to) : child.id === 'head' ? dot(other.b, v.to) : dot(mix(other.a, other.b, 0.8), v.to)) : near(other);
    return near(child) - ref + joint > 0 ? s : -s;
  }
  const A0 = px(v, a.a), A1 = px(v, a.b), B0 = px(v, b.a), B1 = px(v, b.b), c = closest(A0, A1, B0, B1);
  if (c.d > a.r + b.r + (a.id.startsWith('prop') !== b.id.startsWith('prop') ? 1 : 3)) return 0;
  const holds = (x: Item, y: Item) => x.id.startsWith('hand') && (y.id === 'bar' || y.id.startsWith('handle') || y.id.startsWith('db') || y.id.startsWith('kb') || y.id.startsWith('prop'));
  if (holds(a, b) && dist(mix(a.a, a.b, 0.4), mix(b.a, b.b, c.t)) < 7) return b.id.match(/^db[LR]?-?1$/) ? (dot(b.a, v.to) + dot(b.b, v.to) > dot(a.a, v.to) + dot(a.b, v.to) ? -1 : 1) : 1;
  if (holds(b, a) && dist(mix(b.a, b.b, 0.4), mix(a.a, a.b, c.s)) < 7) return -order(v, b, a);
  const gap = dot(mix(a.a, a.b, c.s), v.to) - dot(mix(b.a, b.b, c.t), v.to);
  return Math.abs(gap) < 0.01 ? 0 : gap > 0 ? 1 : -1;
}
const flatGap = (v: View, a: Item, b: Item): number => closest(px(v, a.a), px(v, a.b), px(v, b.a), px(v, b.b)).d;
/**
 * A block against something outside one of its sides: `front` is 1 when that thing is in front of the block. A side that faces the camera has
 * everything beyond it in front. When two sides disagree, the two cannot overlap in the picture and their order does not matter.
 */
function splits(v: View, k: Block, o: Item): { front: number; room: number; apart: boolean } {
  let best = 0, room = -16, before = false, after = false;
  const a = sub(o.a, k.c), b = sub(o.b, k.c);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const n = mul(k.axes[i], s), gap = Math.min(dot(a, n), dot(b, n)) - k.half[i];
    const faces = dot(n, v.to);
    if (gap > o.r) { if (faces >= 0) before = true; if (faces <= 0) after = true; }
    if (gap > room && Math.abs(faces) > 0.02) { room = gap; best = faces > 0 ? 1 : -1; }
  }
  return { front: best, room, apart: before && after };
}
function closest(a: P2, b: P2, c: P2, d: P2): { s: number; t: number; d: number } {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], wx = a[0] - c[0], wy = a[1] - c[1], A = ux * ux + uy * uy, B = ux * vx + uy * vy, C = vx * vx + vy * vy, D = ux * wx + uy * wy, E = vx * wx + vy * wy, den = A * C - B * B;
  let s = den > 1e-6 ? clamp((B * E - C * D) / den, 0, 1) : 0.5, t = C > 1e-6 ? clamp((B * s + E) / C, 0, 1) : 0;
  s = A > 1e-6 ? clamp((B * t - D) / A, 0, 1) : 0;
  return { s, t, d: Math.hypot(wx + ux * s - vx * t, wy + uy * s - vy * t) };
}

/** The leg of a bench and the person on it: the pad lies between them, so whichever is on the camera's side of the pad is in front. */
function parted(v: View, blocks: readonly Block[], a: Item, b: Item): number {
  const post = (x: Item) => x.id.startsWith('prop') && !x.block;
  if (post(a) === post(b) || a.block || b.block) return 0;
  const p = post(a) ? a : b, o = p === a ? b : a;
  if (flatGap(v, a, b) > a.r + b.r + 1) return 0;
  for (const k of blocks) {
    const n = k.axes[1], side = (x: Item): number => { const s = dot(sub(x.a, k.c), n), t = dot(sub(x.b, k.c), n); return s > 1 && t > 1 ? 1 : s < 1 && t < 1 ? -1 : 0; }, sp = side(p), so = side(o);
    if (sp && so && sp !== so && dist(p.a, k.c) < 90) { const front = Math.sign(dot(n, v.to)) * so; return o === a ? front : -front; }
  }
  return 0;
}

/**
 * Back to front. Three things can each be in front of the next one in a circle; then the order that is broken is the one that shows least, which
 * is the pair that overlaps least in the picture.
 */
function sorted(v: View, items: Item[]): Item[] {
  const n = items.length, behind: Array<Array<[number, number]>> = items.map(() => []), wait = new Array<number>(n).fill(0), depth = items.map((i) => dot(mix(i.a, i.b, 0.5), v.to));
  const blocks = items.flatMap((i) => (i.block && i.id.startsWith('prop') ? [i.block] : []));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = items[i], b = items[j], o = parted(v, blocks, a, b) || order(v, a, b);
    if (!o) continue;
    const overlap = Math.max(0.5, a.r + b.r - flatGap(v, a, b)) * (a.on === b.id || b.on === a.id ? 2 : 1), [front, back] = o > 0 ? [i, j] : [j, i];
    behind[back].push([front, overlap]);
    wait[front] += overlap;
  }
  const out: Item[] = [], used = new Array<boolean>(n).fill(false);
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!used[i] && (pick < 0 || wait[i] < wait[pick] - 1e-6 || (wait[i] < wait[pick] + 1e-6 && depth[i] < depth[pick]))) pick = i;
    used[pick] = true;
    for (const [f, w] of behind[pick]) wait[f] -= w;
    out.push(items[pick]);
  }
  return out;
}

// ---------- picture ----------
/** Everything to draw at `clock` (repetitions, see `poseAt`), back to front. */
export function drawFigure(m: Motion, clock: number, o: DrawOptions): Shape[] {
  const v = viewOf(o.camera), now = poseAt(m, clock, o.reps), items = [...propItems(v, now, m), ...bodyItems(v, now.body, o)], out: Shape[] = [];
  if (o.floor !== false) {
    const c = ground(m), R = c.r, f = (k: number) => oval(v, [c.x, GROUND - 0.5, c.z], mul(X, R * k), mul(Z, R * k));
    out.push({ d: f(1), fill: '#F4F6F2', opacity: 0.035 }, { d: f(0.72), fill: '#F4F6F2', opacity: 0.03 }, { d: f(1), stroke: '#F4F6F2', sw: 0.6, opacity: 0.14 });
    for (const i of items) if (!i.id.startsWith('prop') || i.block) {
      // Contact shadow: closer to the floor is darker.
      const low = Math.min(i.a[1], i.b[1]) - i.r * 0.6 - GROUND, k = 1 - smooth(low, 0, 34);
      if (k > 0.04 && !i.block) { const a: V3 = [i.a[0], GROUND - 0.4, i.a[2]], b: V3 = [i.b[0], GROUND - 0.4, i.b[2]], along = norm(sub(b, a), X), side = norm(cross(Y, along)); out.push({ d: oval(v, mix(a, b, 0.5), mul(along, dist(a, b) / 2 + i.r), mul(side, i.r * 1.1)), fill: '#000000', opacity: 0.2 * k }); }
    }
  }
  const glass = seeThrough(m, o.camera);
  for (const i of sorted(v, items)) out.push(...(i.glass && glass.has(i.id) ? i.glass : i.shapes));
  return out;
}

/** Equipment that stands in front of the body from this side at any point of the movement. Decided for the whole movement, so that nothing flickers. */
const seen = new WeakMap<Motion, Map<number, Set<string>>>();
function seeThrough(m: Motion, c: Camera): Set<string> {
  let byYaw = seen.get(m);
  if (!byYaw) seen.set(m, (byYaw = new Map()));
  const key = Math.round(c.yaw / 6);
  let out = byYaw.get(key);
  if (!out) {
    byYaw.set(key, (out = new Set()));
    const v = viewOf({ ...c, yaw: key * 6 }), v0 = v;
    for (const now of m.keys) {
      const b = now.body, body = bodyBones(b), things = propItems(v0, now, m).filter((t) => t.glass);
      for (const t of things) if (!out.has(t.id) && body.some((p) => !(t.block && p.id === 'upperArm') && covers(v, t, p))) out.add(t.id);
    }
  }
  return out;
}
const bone = (id: string, a: V3, b: V3, r: number): Item => ({ id, a, b, r, shapes: [] });
const bodyBones = (b: Skeleton): Item[] => [bone('torso', b.hip, b.neck, 11), bone('head', b.head, mad(b.head, b.up, 1), 9), ...[b.legL, b.legR].map((l) => bone('thigh', l.root, l.mid, 6)), ...[b.armL, b.armR].map((l) => bone('upperArm', l.root, l.mid, 3))];
/** Really in the way: in front of the middle of that part, not just touching its edge. */
function covers(v: View, t: Item, p: Item): boolean {
  if (order(v, t, p) <= 0) return false;
  if (t.block) { const q = px(v, mix(p.a, p.b, 0.5)), c = t.block, flat = (['0', '1', '2'] as const).map((_, i) => px(v, mul(c.axes[i], c.half[i]))), o = px(v, c.c), w = Math.abs(flat[0][0]) + Math.abs(flat[1][0]) + Math.abs(flat[2][0]), h = Math.abs(flat[0][1]) + Math.abs(flat[1][1]) + Math.abs(flat[2][1]); return Math.abs(q[0] - o[0]) < w && Math.abs(q[1] - o[1]) < h; }
  return flatGap(v, t, p) < t.r + p.r * 0.6;
}

const grounds = new WeakMap<Motion, { x: number; z: number; r: number }>();
function ground(m: Motion): { x: number; z: number; r: number } {
  const hit = grounds.get(m);
  if (hit) return hit;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const k of m.keys) for (const p of joints(k.body)) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  const g = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.max(58, Math.hypot(x1 - x0, z1 - z0) / 2 + 20) };
  grounds.set(m, g);
  return g;
}
const joints = (b: Skeleton): V3[] => [b.hip, b.neck, mad(b.head, norm(sub(b.head, b.neck)), 12), b.head, b.armL.root, b.armR.root, b.armL.mid, b.armR.mid, b.armL.end, b.armR.end, b.legL.mid, b.legR.mid, b.legL.end, b.legR.end];

/** The key positions and what lies between them: on its way, an arm can reach further than at either end. */
const between = new WeakMap<Motion, Moment[]>();
function moments(m: Motion): Moment[] {
  let l = between.get(m);
  if (!l) between.set(m, (l = [...m.keys, ...Array.from({ length: 20 }, (_, i) => poseAt(m, i / 20))]));
  return l;
}

/** The part of the picture that holds the whole movement, or only the moment `at`, for a stage of this width-to-height ratio. */
export function frameOf(m: Motion, camera: Camera, aspect = 1, margin = 9, at?: number): Box {
  const v = viewOf(camera);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const take = (p: V3, r: number) => { const q = px(v, p); x0 = Math.min(x0, q[0] - r); x1 = Math.max(x1, q[0] + r); y0 = Math.min(y0, q[1] - r); y1 = Math.max(y1, q[1] + r); };
  for (const k of at === undefined ? moments(m) : [poseAt(m, at)]) {
    for (const p of joints(k.body)) take(p, 7);
    for (const [e, h] of [[k.body.armL, k.body.handL], [k.body.armR, k.body.handR]] as const) take(mad(e.end, h.dir, h.shape === 'fist' ? 3 : 10), m.equipment === 'dumbbell' ? 12 : m.equipment === 'kettlebell' ? 15 : 5);
    for (const [l, f] of [[k.body.legL, k.body.footL], [k.body.legR, k.body.footR]] as const) {
      take(mad(mad(l.end, f.dir, 12), f.toes, 8), 4);
      take(mad(l.end, f.dir, -5), 4);
      if (at === undefined || l.end[1] < 12) take([l.end[0], GROUND, l.end[2]], 5);
    }
    if (k.held && (m.equipment === 'barbell' || m.equipment === 'pullup_bar')) { const ax = norm(sub(k.held.b, k.held.a), X), c = mix(k.held.a, k.held.b, 0.5), h = m.equipment === 'barbell' ? Math.max(dist(k.held.a, k.held.b) / 2 + 10, 42) : 30; const r = m.equipment === 'barbell' ? m.mech.plates + 1.5 : 6; take(mad(c, ax, h), r); take(mad(c, ax, -h), r); }
    if (at === undefined) for (const p of k.props) if (p.kind === 'furniture' && Math.max(p.w, p.h) >= 8) { take(p.a, 6); take(p.b, 6); }
  }
  let w = x1 - x0 + margin * 2, h = y1 - y0 + margin * 2;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, least = at === undefined ? 118 : 96;
  h = Math.max(h, least); w = Math.max(w, least * Math.min(1, aspect));
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  if (at !== undefined) return { x: cx - w / 2, y: cy - h / 2, w, h };
  // What there is room for goes above the movement, so that people stand on the floor of the picture and not in its middle.
  const below = y1 + margin + 4;
  return { x: cx - w / 2, y: Math.min(below - h, cy - h / 2 + (below - (cy + h / 2)) * 0.5), w, h };
}

/** The side to look from: 1 for the person's L side, -1 when only the R side works. */
export function workingSide(m: Motion): 1 | -1 {
  const travel = { L: 0, R: 0 };
  for (const k of m.keys) for (const s of ['L', 'R'] as const) travel[s] = Math.max(travel[s], dist(sub(k.body[`arm${s}`].end, k.body.neck), sub(m.keys[0].body[`arm${s}`].end, m.keys[0].body.neck)) + dist(sub(k.body[`leg${s}`].end, k.body.hip), sub(m.keys[0].body[`leg${s}`].end, m.keys[0].body.hip)));
  return travel.R > travel.L * 1.6 + 4 ? -1 : 1;
}

/**
 * The view that explains a movement best when nothing else was asked: turned more to the side for what happens from front to back, and from
 * behind when that is where the working muscles are.
 */
export function bestCamera(m: Motion, roles?: Roles): Camera {
  let side = 0, wide = 0, lying = 0, up = 0;
  for (const k of m.keys) {
    up = Math.max(up, norm(cross(k.body.shoulders, k.body.up))[1]);
    lying = Math.max(lying, 1 - Math.abs(k.body.up[1]));
    for (const l of ['armL', 'armR', 'legL', 'legR'] as const) { const a = k.body[l].end, b = m.keys[0].body[l].end, c = k.body[l].mid, d = m.keys[0].body[l].mid; side = Math.max(side, Math.abs(a[2] - b[2]), Math.abs(c[2] - d[2])); wide = Math.max(wide, Math.abs(a[0] - b[0]), Math.abs(c[0] - d[0])); }
  }
  const s = workingSide(m), yaw = s * (lying > 0.5 ? 58 : wide > side * 1.3 ? 24 : 38), front: Camera = { yaw, pitch: up > 0.6 ? 24 : 9 }, back: Camera = { yaw: s * 180 - yaw, pitch: lying > 0.5 ? 16 : 9 };
  // On the back, what lies underneath cannot be seen from either side.
  return roles && up < 0.6 && behind(roles) > 0.55 && shown(m, back, roles) > shown(m, front, roles) * 1.15 ? back : front;
}
const sizeOf = (k: Muscle): number => { const row = k.rows[Math.floor(k.rows.length / 2)], r = ringAt(RINGS[k.part], row[0]); return (row[2] - row[1]) * (r[1] + r[2]) * (k.rows[k.rows.length - 1][0] - k.rows[0][0]) * (k.part === 'torso' ? 66 : k.part === 'thigh' || k.part === 'shin' ? 42 : k.part === 'forearm' ? 26 : 30); };
const middle = (k: Muscle): number => { const row = k.rows[Math.floor(k.rows.length / 2)]; return (row[1] + row[2]) / 2; };
/** The share of the main muscles that lies on the back of the body. */
function behind(roles: Roles): number {
  let back = 0, all = 0;
  for (const k of MUSCLES) if (roles.get(k.id) === 'primary' && k.part !== 'forearm') { const size = sizeOf(k); all += size; if (middle(k) > 90) back += size; }
  return all ? back / all : 0;
}
/** How much of the main muscles this camera sees, halfway through the movement. */
function shown(m: Motion, c: Camera, roles: Roles): number {
  const v = viewOf(c), b = poseAt(m, (m.times[1] ?? 0) / 2).body, fwd = frontOf(b);
  let sum = 0;
  for (const k of MUSCLES) {
    if (roles.get(k.id) !== 'primary') continue;
    const deg = middle(k) * (Math.PI / 180), size = sizeOf(k);
    for (const s of [-1, 1]) {
      const arm = s < 0 ? b.armL : b.armR, leg = s < 0 ? b.legL : b.legR, [af, ff] = fronts(arm, -1), [tf, sf] = fronts(leg, 1);
      const f = k.part === 'torso' ? fwd : k.part === 'upperArm' ? af : k.part === 'forearm' ? ff : k.part === 'thigh' ? tf : sf, axis = k.part === 'torso' ? mul(b.up, -1) : norm(k.part === 'upperArm' ? sub(arm.mid, arm.root) : k.part === 'forearm' ? sub(arm.end, arm.mid) : k.part === 'thigh' ? sub(leg.mid, leg.root) : sub(leg.end, leg.mid));
      sum += size * Math.max(0, dot(add(mul(norm(cross(f, mul(axis, -1))), Math.sin(deg) * s), mul(f, Math.cos(deg))), v.to));
    }
  }
  return sum;
}
