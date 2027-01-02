/**
 * Movements that two or three positions cannot describe: jumps with a take-off, a flight and a landing, steps, and exercises whose stored
 * positions skip a part. Each one is written here as the positions a person really goes through. `of` says which stored position each belongs
 * to, so names and phases stay those of the exercise; the stored data is not touched. How long each part takes is in utils/figure/mechanics.ts
 * (`flow`). See docs/FIGURES.md.
 */
import type { StickPose } from '../../types/repwise.ts';
import { ANKLE_H, bodyFrame, renderViews, seg, type ArmSpec, type Frame, type LegSpec, type V3 } from './rig.ts';

const D = Math.PI / 180;
type Step = Omit<Frame, 'label' | 'phase'> & { of: number };
type S = -1 | 1;
const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];
/** The same position with left and right exchanged. */
const swap = (f: Step, of = f.of): Step => {
  const arm = (a?: ArmSpec): ArmSpec | undefined => a && { ...a, ...(a.wrist ? { wrist: mirror(a.wrist) } : {}), ...(a.pole ? { pole: mirror(a.pole) } : {}) }, leg = (l?: LegSpec): LegSpec | undefined => l && { ...l, ...(l.ankle ? { ankle: mirror(l.ankle) } : {}), ...(l.pole ? { pole: mirror(l.pole) } : {}) };
  return { ...f, of, hip: mirror(f.hip), lean: f.lean && -f.lean, twist: f.twist && -f.twist, pelvisTwist: f.pelvisTwist && -f.pelvisTwist, armL: arm(f.armR), armR: arm(f.armL), legL: leg(f.legR), legR: leg(f.legL) };
};
/** An ankle over a foot that stands flat with its ankle at `z`, with the heel raised by `h` degrees; the ball stays where it is. */
const foot = (x: number, z: number, h = 0, floor = 0): LegSpec => ({ ankle: [x, floor + (h ? -4 + 12.5 * Math.sin(h * D) + 6.2 * Math.cos(h * D) : ANKLE_H), z + (h ? 12.5 - 12.5 * Math.cos(h * D) + 6.2 * Math.sin(h * D) : 0)], pole: [x * 0.016, 0, 1] });
const legs = (f: (s: S) => LegSpec) => ({ legL: f(-1), legR: f(1) });
const arms = (f: (s: S) => ArmSpec) => ({ armL: f(-1), armR: f(1) });
/** Hanging from the hips: thigh forward by `flex`, knee bent by `knee`. */
const hang = (flex: number, knee: number, abd = 3): LegSpec => ({ flex, knee, abd });
/** Running arms, elbows at a right angle. */
const swing = (flex: number, elbow = 88): ArmSpec => ({ flex, abd: 10, elbow });

function jumpSquat(): Step[] {
  const arm = (flex: number, elbow: number) => arms(() => ({ flex, abd: 10, elbow }));
  return [
    { of: 0, hip: [0, 85.5, 0], pitch: 2, ...legs((s) => foot(s * 14, 0)), ...arm(8, 22) },
    { of: 0, hip: [0, 85.5, 0], pitch: 2, ...legs((s) => foot(s * 14, 0)), ...arm(4, 20) },
    { of: 0, hip: [0, 52, -20], pitch: 40, neck: -14, ...legs((s) => foot(s * 14, 0)), ...arm(-52, 26) },
    { of: 0, hip: [0, 72, -9], pitch: 24, neck: -8, ...legs((s) => foot(s * 14, 0)), ...arm(24, 24) },
    { of: 1, hip: [0, 92.5, 4], pitch: 3, ...legs((s) => foot(s * 14, 0, 52)), ...arm(112, 30) },
    { of: 1, hip: [0, 123, 4], pitch: 1, ...legs(() => hang(4, 10)), ...arm(150, 26) },
    { of: 1, hip: [0, 89.5, 0], pitch: 7, ...legs((s) => foot(s * 14, 0, 38)), ...arm(96, 34) },
    { of: 0, hip: [0, 64, -14], pitch: 30, neck: -10, ...legs((s) => foot(s * 14, 0)), ...arm(26, 30) },
  ];
}

function jumpingJack(): Step[] {
  const arm = (abd: number, elbow: number) => arms(() => ({ flex: 6, abd, elbow, bend: abd > 120 ? 'in' : 'fwd' })), at = (of: number, x: number, hip: number, heel: number, abd: number): Step => ({ of, hip: [0, hip, 0], pitch: 2, ...legs((s) => foot(s * x, 0, heel)), ...arm(abd, abd > 120 ? 18 : 16) });
  const fly = (x: number, abd: number): Step => ({ of: 1, hip: [0, 92.5, 0], pitch: 1, ...legs(() => hang(3, 14, x)), ...arm(abd, 14) });
  return [at(0, 8, 84, 24, 16), at(0, 8, 78, 8, 9), at(0, 8, 88.5, 34, 18), fly(9, 86), at(1, 30, 81.5, 24, 148), at(1, 30, 75, 8, 166), at(1, 30, 84.5, 34, 150), fly(9, 86)];
}

function highKnees(): Step[] {
  const half: Step[] = [
    { of: 0, hip: [1, 85.5, 0], pitch: 4, legR: foot(7, 1, 24), legL: hang(48, 92), armL: swing(-22), armR: swing(18) },
    { of: 0, hip: [2, 84.5, 0], pitch: 4, legR: foot(7, 1, 12), legL: hang(92, 96), armL: swing(-38), armR: swing(46) },
    { of: 0, hip: [1, 91.5, 2], pitch: 4, legR: foot(7, 1, 44), legL: hang(70, 86), armL: swing(-20), armR: swing(24) },
  ];
  return [...half, ...half.map((f) => swap(f, 1))];
}

function march(): Step[] {
  const up: Step = { of: 0, hip: [4, 86, 0], pitch: 1, legR: foot(9, 0), legL: hang(84, 88), armL: swing(-26, 74), armR: swing(42, 84) }, down: Step = { of: 0, hip: [0, 85, 2], pitch: 2, legR: foot(9, 0, 30), legL: foot(-9, 0), armL: swing(6, 66), armR: swing(8, 66) };
  return [up, down, swap(up, 1), swap(down, 1)];
}

/** Left foot in front. The lead hand snaps out and back; the rear hand comes with the hips and the rear heel. */
function boxing(): Step[] {
  const guard = (s: S, hip: V3, twist: number): ArmSpec => { const a = 0.5; return { wrist: [hip[0] + s * 9 + twist * 0.05, hip[1] + 62 + s * 0.5, hip[2] + 25 + (s < 0 ? 5 : 0)], pole: [s * a, -1, 0.05] }; };
  const at = (of: number, o: { hip: V3; pitch: number; twist: number; pelvis: number; heel: number; hit?: S }): Step => {
    const { hip, twist } = o, b = bodyFrame({ label: '', phase: 'Setup', hip, pitch: o.pitch, twist }), from = o.hit === -1 ? b.shoulderL : b.shoulderR, punch: ArmSpec | undefined = o.hit && { wrist: [(o.hit === -1 ? -2 : 1), from[1] + 3, from[2] + 56.5], pole: [o.hit * 0.9, -0.8, 0] };
    return { of, hip, pitch: o.pitch, twist, pelvisTwist: o.pelvis, legL: { ...foot(-11, 20), pole: [-0.05, 0, 1] }, legR: { ...foot(13, -20, o.heel), pole: [0.35 - o.pelvis * 0.008, 0, 1] }, armL: o.hit === -1 ? punch : guard(-1, hip, twist), armR: o.hit === 1 ? punch : guard(1, hip, twist) };
  };
  const ready = { hip: [0, 80, 0] as V3, pitch: 7, twist: -16, pelvis: -12, heel: 22 };
  return [at(0, { ...ready, hip: [0, 80.5, 0] }), at(0, { hip: [-1, 79, 5], pitch: 8, twist: -36, pelvis: -18, heel: 26, hit: -1 }), at(0, { ...ready, hip: [0.5, 80, -1] }), at(1, { ...ready, hip: [0.5, 79.5, -2], twist: -20 }), at(1, { hip: [-1, 79, 7], pitch: 9, twist: 32, pelvis: 20, heel: 48, hit: 1 }), at(1, { ...ready })];
}

/** On the way down to the floor: the hands go ahead, in front of the knees. */
const halfway = (of: number, x: number): Step => ({ of, hip: [0, 60, -19], pitch: 50, neck: -12, legL: foot(-x, 0), legR: foot(x, 0), armL: { flex: 62, abd: 6, elbow: 14 }, armR: { flex: 62, abd: 6, elbow: 14 } });
const SQUAT_HANDS = { hip: [0, 34, -13] as V3, pitch: 72, neck: -22 };
const onFloor = (x: number, z: number) => arms((s) => ({ wrist: [s * x, 2, z], pole: [s * 0.6, 0.3, -0.8] }));
/** A straight body from the toes to the head over hands at `z`. */
function plank(z: number, shoulder: number): Pick<Frame, 'hip' | 'pitch'> & { ankle: [number, number] } {
  const ay = 11, L = 142, back = L * Math.sin(Math.acos((54 - ay) / L)), p = Math.acos((shoulder - ay) / L), az = z - back;
  return { hip: [0, ay + 84 * Math.cos(p), az + 84 * Math.sin(p)], pitch: p / D, ankle: [ay, az] };
}
const plankLegs = (z: number, x = 10) => { const a = plank(z, 54).ankle; return (s: S): LegSpec => ({ ankle: [s * x, a[0], a[1]], pole: [0, -1, 0.4] }); };

function burpee(): Step[] {
  const H = 31, top = plank(H, 54), low = plank(H, 27), arm = (flex: number, elbow: number) => arms(() => ({ flex, abd: 10, elbow }));
  const stand: Step = { of: 2, hip: [0, 85.5, 0], pitch: 2, ...legs((s) => foot(s * 12, 0)), ...arm(5, 20) }, down: Step = { of: 0, ...SQUAT_HANDS, ...legs((s) => ({ ...foot(s * 13, 0, 32), pole: [s * 0.45, 0.2, 1] })), ...onFloor(20, H) }, fly: Step = { of: 0, hip: [0, 50, -21], pitch: 84, neck: -14, ...legs((s) => ({ ankle: [s * 12, 18, -44], pole: [s * 0.3, -0.15, 1] })), ...onFloor(20, H) };
  const high: Step = { of: 1, hip: top.hip, pitch: top.pitch, ...legs(plankLegs(H)), ...onFloor(20, H) };
  return [stand, halfway(0, 12), down, fly, high, { ...high, hip: low.hip, pitch: low.pitch, armL: { wrist: [-20, 2, H], pole: [-0.7, 0.4, -0.7] }, armR: { wrist: [20, 2, H], pole: [0.7, 0.4, -0.7] } }, high, fly, down,
    { of: 2, hip: [0, 66, -12], pitch: 32, neck: -8, ...legs((s) => foot(s * 12, 0)), ...arm(46, 20) },
    { of: 2, hip: [0, 92.3, 4], pitch: 3, ...legs((s) => foot(s * 12, 0, 50)), ...arm(120, 26) },
    { of: 2, hip: [0, 117, 4], pitch: 1, ...legs(() => hang(4, 12)), ...arm(164, 20) },
    { of: 2, hip: [0, 89, 0], pitch: 7, ...legs((s) => foot(s * 12, 0, 36)), ...arm(96, 30) },
    { of: 2, hip: [0, 72, -9], pitch: 20, neck: -6, ...legs((s) => foot(s * 12, 0)), ...arm(24, 28) }];
}

function stepBackBurpee(): Step[] {
  const H = 31, top = plank(H, 54), pl = plankLegs(H), near = (s: S): LegSpec => ({ ...foot(s * 13, 0, 32), pole: [s * 0.45, 0.2, 1] }), stand: Step = { of: 0, hip: [0, 85.5, 0], pitch: 2, ...legs((s) => foot(s * 13, 0)), ...arms(() => ({ flex: 5, abd: 10, elbow: 20 })) };
  const down: Step = { of: 1, ...SQUAT_HANDS, ...legs(near), ...onFloor(20, H) }, half: Step = { of: 2, hip: [0, 44, -25], pitch: 80, neck: -18, legL: near(-1), legR: pl(1), ...onFloor(20, H) }, high: Step = { of: 2, hip: top.hip, pitch: top.pitch, ...legs(pl), ...onFloor(20, H) };
  const lift = (f: Step, s: S): Step => ({ ...f, hip: [0, 47, -21], pitch: 80, [s < 0 ? 'legL' : 'legR']: { ankle: [s * 13, 19, -44], pole: [s * 0.3, -0.15, 1] } });
  return [stand, stand, halfway(1, 13), down, lift(down, 1), half, lift(half, -1), high, high, lift(half, -1), half, lift(down, 1), down, halfway(1, 13)];
}

/** Sideways from one foot to the other, landing on a bent knee with the free leg behind. */
function skater(): Step[] {
  const free = (x: number, y: number, z: number): LegSpec => ({ ankle: [x, y, z], pole: [-0.35, -0.3, 1] }), X0 = 32;
  const half: Step[] = [
    { of: 0, hip: [22, 76, -6], pitch: 20, lean: -3, legR: foot(X0, 2, 14), legL: free(6, 20, -28), armL: swing(34, 50), armR: swing(-16, 46) },
    { of: 0, hip: [25, 62, -14], pitch: 42, lean: -3, neck: -14, legR: foot(X0, 2), legL: free(44, 14, -36), armL: { flex: 62, abd: -6, elbow: 34 }, armR: { flex: -48, abd: 18, elbow: 34 } },
    { of: 0, hip: [9, 84, -2], pitch: 16, lean: -6, legR: foot(X0, 2, 46), legL: free(4, 20, -16), armL: swing(10, 48), armR: swing(4, 46) },
    { of: 1, hip: [0, 93, 0], pitch: 10, legR: free(24, 24, -6), legL: free(-24, 18, 0), armL: { flex: 4, abd: 34, elbow: 30 }, armR: { flex: 4, abd: 34, elbow: 30 } },
  ];
  half[3].legR = { ankle: [24, 24, -8], pole: [0.3, -0.1, 1] }; half[3].legL = { ankle: [-23, 17, -2], pole: [-0.3, -0.1, 1] };
  return [...half, ...half.map((f) => swap(f, f.of === 0 ? 1 : 0))];
}

function jumpLunge(): Step[] {
  const front = (s: S, h = 0): LegSpec => ({ ...foot(s * 9, 26, h), pole: [s * 0.1, 0, 1] }), rear = (s: S, h: number): LegSpec => ({ ...foot(s * 9, -48, h), pole: [s * 0.06, -0.3, 1] }), arm = (a: number, b: number) => ({ armL: swing(a, 82), armR: swing(b, 82) });
  // R leg in front first.
  const half: Step[] = [
    { of: 0, hip: [0, 48, -8], pitch: 9, legR: front(1), legL: rear(-1, 62), ...arm(42, -34) },
    { of: 1, hip: [0, 84, -4], pitch: 5, legR: front(1, 44), legL: rear(-1, 58), ...arm(18, -6) },
    { of: 1, hip: [0, 104, -4], pitch: 3, legR: hang(6, 26), legL: hang(8, 30), ...arm(6, 6) },
    { of: 1, hip: [0, 80, -6], pitch: 6, legL: front(-1, 12), legR: rear(1, 50), ...arm(-10, 20) },
  ];
  return [...half, ...half.map((f) => swap(f, f.of === 0 ? 2 : 1))];
}

function explosivePushUp(): Step[] {
  const H = 53, at = (of: number, shoulder: number, hand: number, out: number): Step => { const b = plank(H, shoulder); return { of, hip: b.hip, pitch: b.pitch, neck: -4, ...legs(plankLegs(H)), ...arms((s) => ({ wrist: [s * out, hand, H + (hand > 2 ? 2 : 0)], pole: [s * 0.7, 0.4, -0.7] })) }; };
  return [at(0, 27, 2, 23), at(1, 54, 2, 23), at(1, 64, 13, 22), at(1, 52, 2, 23), at(0, 29, 2, 23)];
}

/** Small steps with the heels, away from the hips and back, while the hips stay up. */
function walkout(): Step[] {
  const at = (l: number, r: number): Step => {
    const mean = (l + r) / 2, hip = 37 - (mean - 40) * 0.3, leg = (s: S, z: number): LegSpec => ({ ankle: [s * 12, ANKLE_H, z], pole: [s * 0.15, 1, 0.2] });
    return { of: mean > 56 ? 1 : 0, hip: [0, hip, 0], pitch: -90 - Math.asin((hip - 8) / 66) / D, neck: -26, legL: leg(-1, l), legR: leg(1, r), ...arms((s) => ({ wrist: [s * 34, 4, -10], pole: [s, 0.4, 0] })) };
  };
  return [at(40, 40), at(57, 40), at(57, 57), at(74, 57), at(74, 74), at(57, 74), at(57, 57), at(40, 57)];
}

/** One hand after the other: from the forearms up to the hands and back down. */
function upDown(): Step[] {
  const ay = 11, L = 142, az = -69, line = (shoulder: number): Pick<Frame, 'hip' | 'pitch'> => { const p = Math.acos((shoulder - ay) / L); return { hip: [0, ay + 84 * Math.cos(p), az + 84 * Math.sin(p)], pitch: p / D }; };
  const legsAt = legs((s) => ({ ankle: [s * 13, ay, az], pole: [0, -1, 0.4] })), down = (s: S): ArmSpec => ({ wrist: [s * 15, 4, 91], pole: [s * 0.25, -1, -0.6] }), up = (s: S): ArmSpec => ({ wrist: [s * 18, 2, 66], pole: [s * 0.5, 0.4, -0.8] });
  const low: Step = { of: 0, ...line(35), ...legsAt, armL: down(-1), armR: down(1) }, tilt: Step = { of: 1, ...line(40), twist: 21, ...legsAt, armL: down(-1), armR: up(1) }, high: Step = { of: 2, ...line(53), ...legsAt, armL: up(-1), armR: up(1) };
  return [low, low, tilt, high, high, swap(tilt, 3)];
}

/** Driving one knee forward while the other leg goes back; they pass each other in the air. */
function climber(): Step[] {
  const body = { hip: [0, 50, 3] as V3, pitch: 88 }, hands = onFloor(19, 62), back = (s: S): LegSpec => ({ ankle: [s * 9, 11, -71], pole: [0, -1, 0.5] }), front = (s: S): LegSpec => ({ ankle: [s * 9, 14, 3], pole: [s * 0.15, -0.15, 1] }), pass = (s: S, z: number, y: number): LegSpec => ({ ankle: [s * 9, y, z], pole: [s * 0.1, -0.35, 1] });
  const half: Step[] = [{ of: 0, ...body, neck: -6, ...hands, legL: back(-1), legR: front(1) }, { of: 0, ...body, hip: [0, 53, 1], pitch: 91, neck: -6, ...hands, legL: pass(-1, -36, 19), legR: pass(1, -31, 17) }];
  return [...half, ...half.map((f) => swap(f, 1))];
}

/** From the floor: hips above the knees, shoulders just over the bar, straight arms, and the bar close to the legs all the way up. */
function deadlift(): Step[] {
  const at = (of: number, hip: V3, pitch: number, x: number, neck: number): Step => { const b = bodyFrame({ label: '', phase: 'Setup', hip, pitch }), y = b.shoulderL[1] - 59, z = Math.max(5, b.shoulderL[2] - 4); return { of, hip, pitch, neck, prop: 'barbell', propA: [-27, y, z], propB: [27, y, z], ...legs((s) => ({ ...foot(s * x, 0), pole: [s * 0.3, 0, 1] })), ...arms((s) => ({ wrist: [s * 26, y, z], pole: [s * 0.3, 0, -1] })) }; };
  return [at(0, [0, 48, -41], 62, 15, -18), at(1, [0, 70, -35], 50, 15, -14), at(2, [0, 86, 0], -1, 15, 0), at(3, [0, 72, -33], 47, 15, -12)];
}

/** The bar lies in the bend of the elbows, close to the body, with the fists up in front of the chest. */
function zercher(): Step[] {
  const at = (of: number, hip: V3, pitch: number): Step => { const b = bodyFrame({ label: '', phase: 'Setup', hip, pitch }), p = (sh: V3, s: S): V3 => [sh[0] - s * 5, sh[1] + b.fwd[1] * 30 - b.up[1] * 2, sh[2] + b.fwd[2] * 30 - b.up[2] * 2]; return { of, hip, pitch, neck: -pitch * 0.35, prop: 'barbell', propA: [-22, p(b.shoulderL, -1)[1], p(b.shoulderL, -1)[2]], propB: [22, p(b.shoulderR, 1)[1], p(b.shoulderR, 1)[2]], ...legs((s) => ({ ...foot(s * 17, 0), pole: [s * 0.45, 0, 1] })), armL: { wrist: p(b.shoulderL, -1), pole: [-b.up[0] - 0.04, -b.up[1], -b.up[2]] }, armR: { wrist: p(b.shoulderR, 1), pole: [-b.up[0] + 0.04, -b.up[1], -b.up[2]] } }; };
  return [at(0, [0, 85.5, 0], 1), at(1, [0, 44, -20], 24)];
}

/** From side to side over a wide stance: one leg bends completely, the other one stays straight. */
function cossack(): Step[] {
  const at = (of: number, x: number): Step => { const hip: V3 = x ? [x * 29, 42, -17] : [0, 76, -2], b = bodyFrame({ label: '', phase: 'Setup', hip, pitch: x ? 27 : 2 }), hands = (s: S): V3 => [hip[0] + s * 4, b.neck[1] - 17 * b.up[1] + b.fwd[1] * 23, b.neck[2] - 17 * b.up[2] + b.fwd[2] * 23]; return { of, hip, pitch: x ? 27 : 2, neck: x ? -12 : 0, ...legs((s) => ({ ankle: [s * 50, ANKLE_H, 0], pole: [s * 0.75, 0.25, 1] })), ...arms((s) => ({ wrist: hands(s), pole: [s * 0.7, -1, 0] })) }; };
  return [at(0, 0), at(1, -1), at(2, 0), at(3, 1)];
}

/** Feet on a chair, hips over the hands: the head comes down in front of the hands while the legs stay straight. */
function elevatedPike(): Step[] {
  const at = (of: number, hip: V3, pitch: number, out: number): Step => ({ of, hip, pitch, neck: 8, ...legs((s) => ({ ankle: [s * 9, 50, -56], pole: [0, -0.3, 1] })), ...arms((s) => ({ wrist: [s * 21, 2, 6], pole: [s * out, 0.2, -0.5] })) });
  return [at(0, [0, 110, 1], 177, 0.3), at(1, [0, 88, 18], 184, 0.9)];
}

/** A bench at 45 degrees: feet low, hips on the pad. The trunk hangs down from the hips and comes up into line with the legs. */
function backExtension(): Step[] {
  const q = Math.SQRT1_2, A: V3 = [0, 20, -52], along = (k: number, off: number): V3 => [0, A[1] + k * q - off * q, A[2] + k * q + off * q], hip = along(84, 0), base = -4 + 2;
  const scene = [seg(along(52, 12.5), along(80, 12.5), 8), seg(along(66, 17), [0, base, along(66, 17)[2]], 6), seg([0, base, along(66, 17)[2]], [0, base, A[2] - 8], 6), seg([0, base, A[2] - 4], along(-4, 2), 6), seg([-20, along(9, -9)[1], along(9, -9)[2]], [20, along(9, -9)[1], along(9, -9)[2]], 9)];
  const at = (of: number, pitch: number, neck: number): Step => { const b = bodyFrame({ label: '', phase: 'Setup', hip, pitch }), hand = (sh: V3, s: S): V3 => [-s * 9, sh[1] - b.up[1] * 9 + b.fwd[1] * 17, sh[2] - b.up[2] * 9 + b.fwd[2] * 17]; return { of, hip, pitch, neck, scene, ...legs((s) => ({ ankle: [s * 10, A[1], A[2]], pole: [0, -1, 1] })), armL: { wrist: hand(b.shoulderL, -1), pole: [-1 - b.up[0], -b.up[1], -b.up[2]] }, armR: { wrist: hand(b.shoulderR, 1), pole: [1 - b.up[0], -b.up[1], -b.up[2]] } }; };
  return [at(0, 142, 6), at(1, 44, -4)];
}
/** Feet locked behind, thighs on the pad: the trunk comes up to level, and then the knees bend and lift the whole body in one line. */
function gluteHam(): Step[] {
  const Y0 = 92, plate = [0, 1, 2, 3, 4].map((i) => seg([-20, Y0 + 12 - i * 6, -81.5], [20, Y0 + 12 - i * 6, -81.5], 6));
  const scene = [seg([-17, 76, -8], [17, 76, -8], 16), seg([0, -2, -8], [0, 74, -8], 7), seg([0, -2, -92], [0, -2, 4], 5), seg([0, -2, -88], [0, 98, -88], 6), ...plate, seg([-17, Y0 + 10, -62], [17, Y0 + 10, -62], 8)];
  const at = (of: number, hip: V3, pitch: number, neck: number): Step => { const b = bodyFrame({ label: '', phase: 'Setup', hip, pitch }), hand = (sh: V3, s: S): V3 => [-s * 9, sh[1] - b.up[1] * 9 + b.fwd[1] * 17, sh[2] - b.up[2] * 9 + b.fwd[2] * 17]; return { of, hip, pitch, neck, scene, ...legs((s) => ({ ankle: [s * 10, Y0, -71], pole: [0, -1, 0.3] })), armL: { wrist: hand(b.shoulderL, -1), pole: [-1 - b.up[0], -b.up[1], -b.up[2]] }, armR: { wrist: hand(b.shoulderR, 1), pole: [1 - b.up[0], -b.up[1], -b.up[2]] } }; };
  return [at(0, [0, Y0, 12.5], 158, 4), at(1, [0, Y0, 12.5], 90, -4), at(2, [0, Y0 + 26, 2.5], 51, -2)];
}
/** Face down, long from the fingers to the toes; then chest, arms and legs leave the floor together. */
function superman(): Step[] {
  return [{ of: 0, hip: [0, 7.5, -19], pitch: 90, neck: -4, ...legs((s) => ({ ankle: [s * 10, 5.5, -102.9], pole: [0, -1, 0] })), ...arms((s) => ({ wrist: [s * 19, 3, 97], pole: [s, 0.5, 0] })) }, { of: 1, hip: [0, 7.5, -19], pitch: 76, neck: -8, ...legs((s) => ({ ankle: [s * 11, 25, -100], pole: [0, -1, 0] })), ...arms((s) => ({ wrist: [s * 21, 40, 92], pole: [s, 0.5, 0] })) }];
}

/** Face down with the chest just off the floor: long arms sweep from the hips to overhead, palms down. */
function snowAngel(): Step[] {
  const at = (of: number, turn: number): Step => ({ of, hip: [0, 7, -10], pitch: 84, neck: -6, ...legs((s) => ({ ankle: [s * 11, 5, -93], pole: [0, -1, 0] })), ...arms((s) => ({ wrist: [s * (18 + 58.5 * Math.cos(turn * D)), 13, 47.5 + 58.5 * Math.sin(turn * D)], pole: [0, 1, 0] })) });
  return [at(0, -77), at(1, 0), at(2, 76)];
}
/** On the forearms with the knees down and the toes set; then the knees lift and the body is one line. */
function forearmPlank(): Step[] {
  const at = (of: number, hip: number, pitch: number): Step => ({ of, hip: [0, hip, 9], pitch, neck: -4, ...legs((s) => ({ ankle: [s * 10, 11, -73.6], pole: [0, -1, 0.3] })), ...arms((s) => ({ wrist: [s * 14, 4, 92], pole: [s * 0.2, -1, -0.5] })) });
  return [at(0, 13, 71), at(1, 26, 82)];
}

/** The bar rises close to the body to the lower chest, and the elbows lead: they end at the height of the shoulders, above the hands. */
function uprightRow(): Step[] {
  const at = (of: number, y: number, z: number): Step => ({ of, hip: [0, 86, 0], prop: 'barbell', propA: [-17, y, z], propB: [17, y, z], ...legs((s) => foot(s * 14, 0)), ...arms((s) => ({ wrist: [s * 17, y, z], pole: of ? [s, 0.5, 0.05] : [s * 0.6, 0, -0.5] })) });
  return [at(0, 85, 9), at(1, 127, 14)];
}

type Maker = (stored: readonly StickPose[]) => Step[];
/** On the box: the standing leg is straight and the other foot rests beside it. Down: the free foot reaches the floor behind or beside the box. */
const onBox = (weights: boolean): Maker => () => {
  const arm = (hip: V3) => (weights ? { prop: 'dumbbell' as const, ...arms((s) => ({ wrist: [hip[0] + s * 23, hip[1], hip[2] + 3] as V3, pole: [s * 0.3, 0, -1] as V3 })) } : arms(() => ({ flex: 6, abd: 9, elbow: 14 }))), top: V3 = [0, 112, 15], low: V3 = [1.5, 78, -6];
  return [{ of: 0, hip: top, pitch: 1, legL: foot(-9, 13, 0, 26), legR: foot(9, 15, 0, 26), ...arm(top) }, { of: 1, hip: low, pitch: 15, neck: -8, legL: foot(-10, -24, 24), legR: foot(9, 15, 0, 26), ...arm(low) }];
};
const sideStep: Maker = () => {
  const arm = (hip: V3) => ({ prop: 'dumbbell' as const, ...arms((s) => ({ wrist: [hip[0] + s * 23, hip[1], hip[2] + 3] as V3, pole: [s * 0.3, 0, -1] as V3 })) }), top: V3 = [19, 112, 0], low: V3 = [8, 79, -12];
  return [{ of: 0, hip: top, pitch: 1, legL: foot(12, 0, 0, 26), legR: foot(28, 0, 0, 26), ...arm(top) }, { of: 1, hip: low, pitch: 18, neck: -8, lean: 3, legL: { ...foot(-13, 0, 16), pole: [-0.15, 0, 1] }, legR: { ...foot(28, 0, 0, 26), pole: [0.15, 0, 1] }, ...arm(low) }];
};
const bodyStep: Maker = (s) => onBox(false)(s).reverse().map((f, i) => ({ ...f, of: i }));

const MAKE: Record<string, Maker> = {
  'jump-squat': jumpSquat, 'jumping-jack': jumpingJack, 'high-knees': highKnees, 'march-in-place': march, 'shadow-boxing': boxing, burpee, 'step-back-burpee': stepBackBurpee, 'skater-hop': skater, 'jump-lunge': jumpLunge,
  'explosive-push-up': explosivePushUp, 'hamstring-walkout': walkout, 'plank-up-down': upDown, 'mountain-climber': climber, 'conventional-deadlift': deadlift, 'elevated-pike-push-up': elevatedPike, hyperextension: backExtension, 'glute-ham-raise': gluteHam, superman, 'forearm-plank': forearmPlank, 'reverse-snow-angel': snowAngel, 'barbell-upright-row': uprightRow, 'zercher-squat': zercher, 'cossack-squat': cossack, 'dumbbell-step-up': onBox(true), 'lateral-step-up': sideStep, 'bodyweight-step-up': bodyStep,
};
export const SEQUENCE_IDS = Object.keys(MAKE);
/** The positions of a movement with the names and the furniture of the stored ones; null for exercises whose own positions say enough. */
export function sequence(id: string | undefined, poses: readonly StickPose[], sidePoses: readonly StickPose[] | undefined): { poses: StickPose[]; sidePoses: StickPose[] } | null {
  const steps = id && Object.hasOwn(MAKE, id) ? MAKE[id](poses) : null;
  if (!steps || !sidePoses || steps.some((f) => !poses[f.of] || !sidePoses[f.of])) return null;
  const v = renderViews(steps.map(({ of, ...f }): Frame => ({ ...f, label: poses[of].label, phase: poses[of].phase }))), dress = (list: StickPose[], own: readonly StickPose[]) => list.map((p, i): StickPose => ({ ...p, ...(!p.scenery && own[steps[i].of].scenery ? { scenery: own[steps[i].of].scenery } : {}), ...(own[steps[i].of].equipment ? { equipment: own[steps[i].of].equipment } : {}) }));
  return { poses: dress(v.front, poses), sidePoses: dress(v.side, sidePoses) };
}
