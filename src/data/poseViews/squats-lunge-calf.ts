import type { StickPose } from '../../types/repwise.ts';

/* ---------- tiny kinematics helpers (poses are generated, then frozen as plain data) ---------- */
type P = { x: number; y: number };
const r1 = (n: number): number => Math.round(n * 10) / 10;
const pt = (x: number, y: number): P => ({ x: r1(x), y: r1(y) });
const add = (a: P, b: P): P => pt(a.x + b.x, a.y + b.y);
/** direction vector: 0° = up, +90° = toward +x (forward in side view) */
const dir = (deg: number, len: number): P => {
  const a = (deg * Math.PI) / 180;
  return { x: len * Math.sin(a), y: -len * Math.cos(a) };
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpP = (a: P, b: P, t: number): P => pt(lerp(a.x, b.x, t), lerp(a.y, b.y, t));

/** two-bone IK: joint between a and t (segment lengths l1, l2), bending toward `pref`. */
function ik(a: P, t: P, l1: number, l2: number, pref: P): P {
  let dx = t.x - a.x;
  let dy = t.y - a.y;
  let d = Math.hypot(dx, dy);
  const maxd = l1 + l2 - 0.01;
  if (d > maxd) {
    dx = (dx * maxd) / d;
    dy = (dy * maxd) / d;
    d = maxd;
  }
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bx = a.x + (dx / d) * along;
  const by = a.y + (dy / d) * along;
  let nx = -dy / d;
  let ny = dx / d;
  if (nx * pref.x + ny * pref.y < 0) {
    nx = -nx;
    ny = -ny;
  }
  return pt(bx + nx * h, by + ny * h);
}

const UA = 30; // upper arm
const FA = 30; // forearm
const TH = 42; // thigh
const SH = 42; // shin
const TORSO = 64;

interface Spec {
  label: string;
  phase: StickPose['phase'];
  head: P;
  neck: P;
  shL: P;
  shR: P;
  hip: P;
  ankL: P;
  ankR: P;
  wrL: P;
  wrR: P;
  kneeL?: P;
  kneeR?: P;
  elbL?: P;
  elbR?: P;
  kneePref?: [P, P];
  armPref?: [P, P];
  extra?: Partial<StickPose>;
}

function mk(s: Spec): StickPose {
  const kp = s.kneePref ?? [pt(-1, 0), pt(1, 0)];
  const ap = s.armPref ?? [pt(-0.3, 1), pt(0.3, 1)];
  return {
    label: s.label,
    phase: s.phase,
    head: s.head,
    neck: s.neck,
    shoulderL: s.shL,
    shoulderR: s.shR,
    elbowL: s.elbL ?? ik(s.shL, s.wrL, UA, FA, ap[0]),
    elbowR: s.elbR ?? ik(s.shR, s.wrR, UA, FA, ap[1]),
    wristL: s.wrL,
    wristR: s.wrR,
    hip: s.hip,
    kneeL: s.kneeL ?? ik(s.hip, s.ankL, TH, SH, kp[0]),
    kneeR: s.kneeR ?? ik(s.hip, s.ankR, TH, SH, kp[1]),
    ankleL: s.ankL,
    ankleR: s.ankR,
    ...(s.extra ?? {}),
  };
}

function mirror(p: StickPose): StickPose {
  const m = (q: P): P => pt(240 - q.x, q.y);
  const out: StickPose = {
    ...p,
    head: m(p.head),
    neck: m(p.neck),
    shoulderL: m(p.shoulderR),
    shoulderR: m(p.shoulderL),
    elbowL: m(p.elbowR),
    elbowR: m(p.elbowL),
    wristL: m(p.wristR),
    wristR: m(p.wristL),
    hip: m(p.hip),
    kneeL: m(p.kneeR),
    kneeR: m(p.kneeL),
    ankleL: m(p.ankleR),
    ankleR: m(p.ankleL),
  };
  if (p.motionArrow) out.motionArrow = { from: m(p.motionArrow.from), to: m(p.motionArrow.to) };
  if (p.scenery) out.scenery = p.scenery.map((sc) => ({ ...sc, from: m(sc.from), to: m(sc.to) }));
  return out;
}

/* ---------- shared squat geometry (side view drives the front view so both tell the same story) ---------- */
interface SquatSide {
  hip: P;
  kneeN: P;
  neck: P;
  head: P;
  shN: P;
  shF: P;
  ankN: P;
  ankF: P;
  torso: number;
}
function squatSide(ankleX: number, psi: number, theta: number, torso: number, headDeg: number): SquatSide {
  const ankN = pt(ankleX, 210);
  const ankF = pt(ankleX - 4, 210);
  const kneeN = add(ankN, dir(psi, SH));
  const hip = add(kneeN, dir(theta, TH));
  const neck = add(hip, dir(torso, TORSO));
  const head = add(neck, dir(headDeg, 17));
  const base = add(neck, dir(torso, -6));
  return { hip, kneeN, neck, head, shN: add(base, pt(2, 0)), shF: add(base, pt(-3, 0)), ankN, ankF, torso };
}
/** front-view knee x offset: keeps the projected thigh ≈ 42 long, never inside the hip→ankle line */
function frontKneeHalf(hip: P, kneeY: number, ankleHalf: number): number {
  const dy = kneeY - hip.y;
  const lineOff = (ankleHalf * (kneeY - hip.y)) / Math.max(1, 210 - hip.y);
  const splay = Math.sqrt(Math.max(0, TH * TH - dy * dy)) * 0.97;
  return Math.min(46, Math.max(lineOff, splay));
}
const ARROW_DOWN = (x: number, y: number) => ({ from: pt(x, y), to: pt(x, y + 36) });
const ARROW_UP = (x: number, y: number) => ({ from: pt(x, y + 36), to: pt(x, y) });

/* =====================================================================================
   1. BARBELL BACK SQUAT
   ===================================================================================== */
const BS_STEPS = [
  { s: 0, label: 'Unrack & Brace', phase: 'Setup' as const },
  { s: 0.5, label: 'Hips Back, Knees Out', phase: 'Eccentric' as const },
  { s: 1, label: 'Parallel Depth', phase: 'Pause' as const },
  { s: 0.5, label: 'Drive Up', phase: 'Concentric' as const },
];
const BS_SIDE: StickPose[] = BS_STEPS.map(({ s, label, phase }) => {
  const g = squatSide(112, 30 * s, -88 * s, 42 * s, 24 * s);
  const wrN = add(g.shN, add(dir(g.torso + 90, 6), dir(g.torso + 180, 3)));
  const wrF = add(wrN, pt(-3, 0));
  return mk({
    label,
    phase,
    head: g.head,
    neck: g.neck,
    shL: g.shF,
    shR: g.shN,
    hip: g.hip,
    ankL: g.ankF,
    ankR: g.ankN,
    wrL: wrF,
    wrR: wrN,
    kneePref: [pt(1, 0), pt(1, 0)],
    armPref: [pt(-0.3, 1), pt(-0.3, 1)],
    extra: {
      equipment: 'barbell',
      propAnchorA: wrN,
      propAnchorB: wrN,
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(196, 100) : phase === 'Concentric' ? ARROW_UP(196, 100) : undefined,
    },
  });
});
const BS_FRONT: StickPose[] = BS_STEPS.map(({ s, label, phase }, i) => {
  const g = squatSide(112, 30 * s, -88 * s, 42 * s, 24 * s);
  const hip = pt(120, g.hip.y);
  const neck = pt(120, hip.y - TORSO);
  const sy = neck.y + 8;
  const kh = frontKneeHalf(hip, g.kneeN.y, 22);
  const wy = sy - 3;
  void i;
  return mk({
    label,
    phase,
    head: pt(120, neck.y - 18),
    neck,
    shL: pt(102, sy),
    shR: pt(138, sy),
    hip,
    ankL: pt(98, 210),
    ankR: pt(142, 210),
    kneeL: pt(120 - kh, g.kneeN.y),
    kneeR: pt(120 + kh, g.kneeN.y),
    wrL: pt(80, wy),
    wrR: pt(160, wy),
    armPref: [pt(-0.2, 1), pt(0.2, 1)],
    extra: {
      equipment: 'barbell',
      propAnchorA: pt(80, wy),
      propAnchorB: pt(160, wy),
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(206, 100) : phase === 'Concentric' ? ARROW_UP(206, 100) : undefined,
    },
  });
});
export const BACK_SQUAT_VIEWS: { front: StickPose[]; side: StickPose[] } = { front: BS_FRONT, side: BS_SIDE };

/* =====================================================================================
   2. TEMPO BODYWEIGHT AIR SQUAT
   ===================================================================================== */
const AS_STEPS = [
  { s: 0, label: 'Tall Stance', phase: 'Setup' as const },
  { s: 0.5, label: 'Lower (3s)', phase: 'Eccentric' as const },
  { s: 1, label: 'Hold at Depth', phase: 'Pause' as const },
  { s: 0.5, label: 'Stand Up', phase: 'Concentric' as const },
];
const AS_SIDE: StickPose[] = AS_STEPS.map(({ s, label, phase }) => {
  const g = squatSide(112, 32 * s, -100 * s, 30 * s, 16 * s);
  const a = Math.min(1, s * 1.6);
  const clasp = add(g.shN, pt(14, 10));
  const reach = add(g.shN, pt(57, 0));
  const wrN = lerpP(clasp, reach, a);
  const wrF = add(wrN, pt(-3, 0));
  return mk({
    label,
    phase,
    head: g.head,
    neck: g.neck,
    shL: g.shF,
    shR: g.shN,
    hip: g.hip,
    ankL: g.ankF,
    ankR: g.ankN,
    wrL: wrF,
    wrR: wrN,
    kneePref: [pt(1, 0), pt(1, 0)],
    armPref: [pt(0, 1), pt(0, 1)],
    extra: {
      equipment: 'none',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(196, 100) : phase === 'Concentric' ? ARROW_UP(196, 100) : undefined,
    },
  });
});
const AS_FRONT: StickPose[] = AS_STEPS.map(({ s, label, phase }) => {
  const g = squatSide(112, 32 * s, -100 * s, 30 * s, 16 * s);
  const a = Math.min(1, s * 1.6);
  const hip = pt(120, g.hip.y);
  const neck = pt(120, g.neck.y);
  const sy = neck.y + 8;
  const kh = frontKneeHalf(hip, g.kneeN.y, 22);
  const elbY = lerp(24, 10, a);
  const wrY = lerp(14, 8, a);
  const elbX = lerp(21, 20, a);
  const wrX = lerp(7, 9, a);
  return mk({
    label,
    phase,
    head: pt(120, g.head.y),
    neck,
    shL: pt(102, sy),
    shR: pt(138, sy),
    hip,
    ankL: pt(98, 210),
    ankR: pt(142, 210),
    kneeL: pt(120 - kh, g.kneeN.y),
    kneeR: pt(120 + kh, g.kneeN.y),
    elbL: pt(120 - elbX, sy + elbY),
    elbR: pt(120 + elbX, sy + elbY),
    wrL: pt(120 - wrX, sy + wrY),
    wrR: pt(120 + wrX, sy + wrY),
    extra: {
      equipment: 'none',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(206, 100) : phase === 'Concentric' ? ARROW_UP(206, 100) : undefined,
    },
  });
});
export const AIR_SQUAT_VIEWS: { front: StickPose[]; side: StickPose[] } = { front: AS_FRONT, side: AS_SIDE };

/* =====================================================================================
   3. DUMBBELL GOBLET SQUAT
   ===================================================================================== */
const GS_STEPS = [
  { s: 0, label: 'Hold at Chest', phase: 'Setup' as const },
  { s: 0.5, label: 'Sit Down', phase: 'Eccentric' as const },
  { s: 1, label: 'Elbows Inside Knees', phase: 'Pause' as const },
  { s: 0.5, label: 'Drive Up', phase: 'Concentric' as const },
];
const GS_SIDE: StickPose[] = GS_STEPS.map(({ s, label, phase }) => {
  const g = squatSide(112, 35 * s, -104 * s, 25 * s, 12 * s);
  const wrN = add(g.shN, add(dir(g.torso + 90, 18), dir(g.torso, 2)));
  const wrF = add(wrN, pt(-2, 0));
  return mk({
    label,
    phase,
    head: g.head,
    neck: g.neck,
    shL: g.shF,
    shR: g.shN,
    hip: g.hip,
    ankL: g.ankF,
    ankR: g.ankN,
    wrL: wrF,
    wrR: wrN,
    kneePref: [pt(1, 0), pt(1, 0)],
    armPref: [pt(0, 1), pt(0, 1)],
    extra: {
      equipment: 'dumbbell',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(196, 100) : phase === 'Concentric' ? ARROW_UP(196, 100) : undefined,
    },
  });
});
const GS_FRONT: StickPose[] = GS_STEPS.map(({ s, label, phase }) => {
  const g = squatSide(112, 35 * s, -104 * s, 25 * s, 12 * s);
  const hip = pt(120, g.hip.y);
  const neck = pt(120, g.neck.y);
  const sy = neck.y + 7;
  const kh = frontKneeHalf(hip, g.kneeN.y, 26);
  return mk({
    label,
    phase,
    head: pt(120, g.head.y),
    neck,
    shL: pt(102, sy),
    shR: pt(138, sy),
    hip,
    ankL: pt(94, 210),
    ankR: pt(146, 210),
    kneeL: pt(120 - kh, g.kneeN.y),
    kneeR: pt(120 + kh, g.kneeN.y),
    wrL: pt(119, sy + 12),
    wrR: pt(121, sy + 12),
    armPref: [pt(-0.2, 1), pt(0.2, 1)],
    extra: {
      equipment: 'dumbbell',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(206, 100) : phase === 'Concentric' ? ARROW_UP(206, 100) : undefined,
    },
  });
});
export const GOBLET_SQUAT_VIEWS: { front: StickPose[]; side: StickPose[] } = { front: GS_FRONT, side: GS_SIDE };

/* =====================================================================================
   4. COSSACK SQUAT
   ===================================================================================== */
const clasp = (sh: P): P[] => [pt(sh.x + 11, sh.y + 14), pt(sh.x - 11, sh.y + 14)]; // [wrist for L, wrist for R] helper unused
void clasp;
function cossackFront(kind: 'centre' | 'left', label: string, phase: StickPose['phase']): StickPose {
  if (kind === 'centre') {
    return mk({
      label,
      phase,
      head: pt(120, 56),
      neck: pt(120, 74),
      shL: pt(102, 82),
      shR: pt(138, 82),
      hip: pt(120, 138),
      ankL: pt(78, 210),
      ankR: pt(162, 210),
      wrL: pt(113, 98),
      wrR: pt(127, 98),
      armPref: [pt(-0.5, 1), pt(0.5, 1)],
      extra: { equipment: 'none' },
    });
  }
  return mk({
    label,
    phase,
    head: pt(98, 100),
    neck: pt(98, 118),
    shL: pt(80, 126),
    shR: pt(116, 126),
    hip: pt(98, 184),
    ankL: pt(72, 210),
    ankR: pt(178, 208),
    kneeL: pt(62, 176),
    wrL: pt(91, 142),
    wrR: pt(105, 142),
    armPref: [pt(-0.5, 1), pt(0.5, 1)],
    kneePref: [pt(-1, 0), pt(0, -1)],
    extra: { equipment: 'none', motionArrow: { from: pt(120, 96), to: pt(88, 96) } },
  });
}
const CS_CENTRE = (label: string, phase: StickPose['phase']) => cossackFront('centre', label, phase);
const CS_L = cossackFront('left', 'Sink to Left', 'Pause');
const CS_R = mirror({ ...cossackFront('left', 'Sink to Right', 'Pause') });
CS_R.motionArrow = { from: pt(120, 96), to: pt(152, 96) };

function cossackSide(kind: 'centre' | 'near' | 'far', label: string, phase: StickPose['phase']): StickPose {
  if (kind === 'centre') {
    return mk({
      label,
      phase,
      head: pt(119, 56),
      neck: pt(118, 74),
      shL: pt(115, 82),
      shR: pt(120, 82),
      hip: pt(118, 138),
      ankL: pt(116, 210),
      ankR: pt(122, 210),
      wrL: pt(128, 98),
      wrR: pt(133, 98),
      kneePref: [pt(1, 0), pt(1, 0)],
      armPref: [pt(0, 1), pt(0, 1)],
      extra: { equipment: 'none' },
    });
  }
  const hip = pt(108, 184);
  const torso = 22;
  const neck = add(hip, dir(torso, TORSO));
  const base = add(neck, dir(torso, -6));
  const head = add(neck, dir(12, 17));
  const bentKnee = pt(130, 170);
  const bentAnk = pt(118, 209);
  const strKnee = pt(106, 196);
  const strAnk = pt(104, 208);
  const wrN = add(base, add(dir(torso + 90, 16), dir(torso + 180, 14)));
  const near = kind === 'near';
  return mk({
    label,
    phase,
    head,
    neck,
    shL: add(base, pt(-3, 0)),
    shR: add(base, pt(2, 0)),
    hip,
    ankL: near ? pt(strAnk.x - 3, strAnk.y) : pt(bentAnk.x - 4, bentAnk.y),
    ankR: near ? bentAnk : strAnk,
    kneeL: near ? pt(strKnee.x - 3, strKnee.y) : pt(bentKnee.x - 4, bentKnee.y),
    kneeR: near ? bentKnee : strKnee,
    wrL: add(wrN, pt(-3, 0)),
    wrR: wrN,
    armPref: [pt(0, 1), pt(0, 1)],
    extra: { equipment: 'none' },
  });
}
export const COSSACK_SQUAT_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: [CS_CENTRE('Wide Stance', 'Setup'), CS_L, CS_CENTRE('Drive to Centre', 'Concentric'), CS_R],
  side: [
    cossackSide('centre', 'Wide Stance', 'Setup'),
    cossackSide('near', 'Sink to Left', 'Pause'),
    cossackSide('centre', 'Drive to Centre', 'Concentric'),
    cossackSide('far', 'Sink to Right', 'Pause'),
  ],
};

/* =====================================================================================
   5. DUMBBELL SPLIT / WALKING LUNGE
   ===================================================================================== */
function lungeSide(label: string, phase: StickPose['phase'], k: number): StickPose {
  // k: 0 = tall split stance, 1 = bottom
  const hip = pt(116, lerp(137.6, 166, k));
  const fAnk = pt(150, 209);
  const bAnk = k === 0.5 ? pt(58, 196) : pt(lerp(64, 60, k), lerp(200, 184, k));
  const fKnee = k === 1 ? pt(158, 169) : undefined;
  const bKnee = k === 1 ? pt(98, 204) : k === 0.5 ? pt(96, 188) : undefined;
  const torso = 3;
  const neck = add(hip, dir(torso, TORSO));
  const base = add(neck, dir(torso, -6));
  const head = add(neck, dir(6, 17));
  const shN = add(base, pt(2, 0));
  const shF = add(base, pt(-3, 0));
  const wrN = add(shN, pt(0, 57));
  const wrF = add(shF, pt(-2, 57));
  return mk({
    label,
    phase,
    head,
    neck,
    shL: shF,
    shR: shN,
    hip,
    ankL: pt(bAnk.x, bAnk.y),
    ankR: fAnk,
    kneeL: bKnee,
    kneeR: fKnee,
    wrL: wrF,
    wrR: wrN,
    kneePref: [pt(0.3, 1), pt(1, 0)],
    armPref: [pt(-0.3, 1), pt(-0.3, 1)],
    extra: {
      equipment: 'dumbbell',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(196, 110) : phase === 'Concentric' ? ARROW_UP(196, 110) : undefined,
    },
  });
}
function lungeFront(label: string, phase: StickPose['phase'], k: number): StickPose {
  const hip = pt(120, lerp(137.6, 166, k));
  const neck = pt(120, hip.y - TORSO);
  const sy = neck.y + 8;
  const kneeR = k === 1 ? pt(140, 170) : pt(lerp(134, 140, k), lerp(171, 170, k));
  const ankR = pt(138, 209);
  const kneeL = pt(lerp(110, 104, k), lerp(170, 202, k));
  const ankL = pt(lerp(104, 97, k), lerp(200, 206, k));
  return mk({
    label,
    phase,
    head: pt(120, neck.y - 18),
    neck,
    shL: pt(102, sy),
    shR: pt(138, sy),
    hip,
    ankL,
    ankR,
    kneeL,
    kneeR,
    wrL: pt(94, sy + 56),
    wrR: pt(146, sy + 56),
    extra: {
      equipment: 'dumbbell',
      motionArrow: phase === 'Eccentric' ? ARROW_DOWN(206, 110) : phase === 'Concentric' ? ARROW_UP(206, 110) : undefined,
    },
  });
}
const LUNGE_STEPS: Array<[string, StickPose['phase'], number]> = [
  ['Tall Split Stance', 'Setup', 0],
  ['Drop Straight Down', 'Eccentric', 0.5],
  ['Back Knee Near Floor', 'Pause', 1],
  ['Drive Up', 'Concentric', 0.5],
];
export const LUNGE_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: LUNGE_STEPS.map(([l, p, k]) => lungeFront(l, p, k)),
  side: LUNGE_STEPS.map(([l, p, k]) => lungeSide(l, p, k)),
};

/* =====================================================================================
   6. STANDING DUMBBELL CALF RAISE (on a step, heels free to drop)
   ===================================================================================== */
const CALF_STEPS: Array<[string, StickPose['phase'], number]> = [
  ['Heels Down, Full Stretch', 'Setup', 203],
  ['Peak Calf Contraction', 'Concentric', 186],
  ['Lower Under Control', 'Eccentric', 195],
];
function calfSide([label, phase, ay]: [string, StickPose['phase'], number]): StickPose {
  const ax = ay < 190 ? 137 : 132;
  const hip = pt(ax, ay - 83);
  const neck = pt(ax, hip.y - TORSO);
  const base = pt(ax, neck.y + 6);
  const wrN = add(base, pt(3, 56));
  return mk({
    label,
    phase,
    head: pt(ax + 1, neck.y - 17),
    neck,
    shL: add(base, pt(-3, 0)),
    shR: add(base, pt(2, 0)),
    hip,
    ankL: pt(ax - 4, ay),
    ankR: pt(ax, ay),
    wrL: add(wrN, pt(-3, 0)),
    wrR: wrN,
    kneePref: [pt(1, 0), pt(1, 0)],
    armPref: [pt(-0.3, 1), pt(-0.3, 1)],
    extra: {
      equipment: 'dumbbell',
      scenery: [{ from: pt(138, 206), to: pt(176, 206), width: 12 }],
      motionArrow: phase === 'Concentric' ? ARROW_UP(188, 110) : undefined,
    },
  });
}
function calfFront([label, phase, ay]: [string, StickPose['phase'], number]): StickPose {
  const hip = pt(120, ay - 83);
  const neck = pt(120, hip.y - TORSO);
  const sy = neck.y + 8;
  return mk({
    label,
    phase,
    head: pt(120, neck.y - 18),
    neck,
    shL: pt(102, sy),
    shR: pt(138, sy),
    hip,
    ankL: pt(104, ay),
    ankR: pt(136, ay),
    wrL: pt(94, sy + 56),
    wrR: pt(146, sy + 56),
    extra: {
      equipment: 'dumbbell',
      scenery: [{ from: pt(82, 206), to: pt(158, 206), width: 12 }],
      motionArrow: phase === 'Concentric' ? ARROW_UP(190, 110) : undefined,
    },
  });
}
export const CALF_RAISE_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: CALF_STEPS.map(calfFront),
  side: CALF_STEPS.map(calfSide),
};
