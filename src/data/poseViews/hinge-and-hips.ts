import type { StickPose } from '../../types/repwise.ts';

/**
 * Front + side pose sets for the hinge / hip-extension exercises:
 * conventional deadlift, Romanian deadlift, barbell hip thrust, kettlebell swing.
 * Side views face RIGHT (+x). Joint coordinates for the side views are derived from a few
 * anchors (hip, torso lean, hand position) with 2-bone IK so limb lengths stay constant.
 */

type P = { x: number; y: number };
const TORSO = 64;
const HEAD = 16;
const UPPER = 30;
const FORE = 30;
const THIGH = 42;
const SHIN = 42;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const pt = (x: number, y: number): P => ({ x: r1(x), y: r1(y) });
const rad = (d: number): number => (d * Math.PI) / 180;

/** Two-bone IK: returns the middle joint between a and b; `pref` picks the bend side. */
function ik(a: P, b: P, l1: number, l2: number, pref: P): P {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
  const ux = dx / (Math.hypot(dx, dy) || 1);
  const uy = dy / (Math.hypot(dx, dy) || 1);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  let px = -uy;
  let py = ux;
  if (px * pref.x + py * pref.y < 0) {
    px = -px;
    py = -py;
  }
  return pt(a.x + ux * along + px * h, a.y + uy * along + py * h);
}

interface SideSpec {
  label: string;
  phase: StickPose['phase'];
  ankle: P; // near ankle
  hip: P;
  lean: number; // torso lean from vertical, degrees, + = forward (toward +x)
  headLean?: number;
  wrist: P; // near wrist
  kneePref?: P;
  elbowPref?: P;
  farAnkleDx?: number;
  extra?: Partial<StickPose>;
}

function side(s: SideSpec): StickPose {
  const l = rad(s.lean);
  const neck = pt(s.hip.x + TORSO * Math.sin(l), s.hip.y - TORSO * Math.cos(l));
  const hl = rad(s.headLean ?? s.lean);
  const head = pt(neck.x + HEAD * Math.sin(hl), neck.y - HEAD * Math.cos(hl));
  const shR = pt(neck.x + 1, neck.y + 3);
  const shL = pt(shR.x - 3, shR.y);
  const wR = s.wrist;
  const wL = pt(wR.x - 3, wR.y);
  const ePref = s.elbowPref ?? { x: -1, y: 0.3 };
  const elR = ik(shR, wR, UPPER, FORE, ePref);
  const elL = ik(shL, wL, UPPER, FORE, ePref);
  const kPref = s.kneePref ?? { x: 1, y: 0 };
  const aR = s.ankle;
  const aL = pt(aR.x + (s.farAnkleDx ?? -5), aR.y);
  return {
    label: s.label,
    phase: s.phase,
    head,
    neck,
    shoulderL: shL,
    shoulderR: shR,
    elbowL: elL,
    elbowR: elR,
    wristL: wL,
    wristR: wR,
    hip: s.hip,
    kneeL: ik(s.hip, aL, THIGH, SHIN, kPref),
    kneeR: ik(s.hip, aR, THIGH, SHIN, kPref),
    ankleL: aL,
    ankleR: aR,
    ...s.extra,
  };
}

/** Barbell seen end-on (side view): both anchors at the hands. */
const barEndOn = (w: P): Partial<StickPose> => ({
  equipment: 'barbell',
  propAnchorA: pt(w.x - 1, w.y),
  propAnchorB: pt(w.x + 1, w.y),
});

/**
 * Standing front-view frame derived from a side frame: same heights (orthographic), mirrored widths.
 * Segments that point toward the camera are foreshortened automatically.
 */
function front(s: StickPose, o: { grip: number; knee: number; ankle: number; label?: string; extra?: Partial<StickPose> }): StickPose {
  const cx = 120;
  const sh = (sx: number, y: number): P => pt(cx + sx * 18, y);
  const wrL = pt(cx - o.grip, s.wristR.y);
  const wrR = pt(cx + o.grip, s.wristR.y);
  const shy = s.shoulderR.y;
  const elY = s.elbowR.y;
  const t = Math.abs(s.wristR.y - shy) < 6 ? 0.5 : Math.min(1, Math.max(0, (elY - shy) / (s.wristR.y - shy)));
  const elx = 18 + (o.grip - 18) * t;
  return {
    label: o.label ?? s.label,
    phase: s.phase,
    head: pt(cx, s.head.y),
    neck: pt(cx, s.neck.y),
    shoulderL: sh(-1, shy),
    shoulderR: sh(1, shy),
    elbowL: pt(cx - elx, elY),
    elbowR: pt(cx + elx, elY),
    wristL: wrL,
    wristR: wrR,
    hip: pt(cx, s.hip.y),
    kneeL: pt(cx - o.knee, s.kneeR.y),
    kneeR: pt(cx + o.knee, s.kneeR.y),
    ankleL: pt(cx - o.ankle, s.ankleR.y),
    ankleR: pt(cx + o.ankle, s.ankleR.y),
    equipment: 'barbell',
    propAnchorA: wrL,
    propAnchorB: wrR,
    ...o.extra,
  };
}

const arrow = (fx: number, fy: number, tx: number, ty: number): StickPose['motionArrow'] => ({ from: pt(fx, fy), to: pt(tx, ty) });

// ---------------------------------------------------------------------------------------------
// 1. CONVENTIONAL DEADLIFT
// ---------------------------------------------------------------------------------------------
const DL_ANKLE = pt(134, 209);
const dlSide: StickPose[] = [
  side({
    label: 'Bar Over Mid-Foot',
    phase: 'Setup',
    ankle: DL_ANKLE,
    hip: pt(90, 164),
    lean: 56,
    headLean: 46,
    wrist: pt(139, 187),
    extra: { ...barEndOn(pt(139, 187)), motionArrow: arrow(166, 150, 166, 104) },
  }),
  side({
    label: 'Bar Clears Knees',
    phase: 'Concentric',
    ankle: DL_ANKLE,
    hip: pt(96, 148),
    lean: 42,
    headLean: 34,
    wrist: pt(138, 159),
    extra: { ...barEndOn(pt(138, 159)), motionArrow: arrow(166, 120, 166, 80) },
  }),
  side({
    label: 'Full Hip Lockout',
    phase: 'Concentric',
    ankle: DL_ANKLE,
    hip: pt(131, 126),
    lean: -3,
    headLean: 0,
    wrist: pt(132, 124.5),
    extra: { ...barEndOn(pt(132, 124.5)) },
  }),
  side({
    label: 'Hinge Back Down',
    phase: 'Eccentric',
    ankle: DL_ANKLE,
    hip: pt(106, 140),
    lean: 33,
    headLean: 26,
    wrist: pt(139, 148),
    extra: { ...barEndOn(pt(139, 148)), motionArrow: arrow(166, 100, 166, 140) },
  }),
];
export const CONVENTIONAL_DEADLIFT_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: dlSide.map((s, i) =>
    front(s, {
      grip: i === 2 ? 24 : 27,
      knee: i === 2 ? 12 : 21,
      ankle: i === 2 ? 14 : 16,
      extra: { motionArrow: s.motionArrow ? { from: pt(164, s.motionArrow.from.y), to: pt(164, s.motionArrow.to.y) } : undefined },
    }),
  ),
  side: dlSide,
};

// ---------------------------------------------------------------------------------------------
// 2. ROMANIAN DEADLIFT (soft knees, hips travel back, bar hugs the legs)
// ---------------------------------------------------------------------------------------------
const RD_ANKLE = pt(134, 209);
const rdSide: StickPose[] = [
  side({
    label: 'Stand Tall, Bar at Thighs',
    phase: 'Setup',
    ankle: RD_ANKLE,
    hip: pt(131, 126),
    lean: -2,
    headLean: 0,
    wrist: pt(136, 124.5),
    extra: { ...barEndOn(pt(136, 124.5)) },
  }),
  side({
    label: 'Hips Back, Bar to Knees',
    phase: 'Eccentric',
    ankle: RD_ANKLE,
    hip: pt(109, 128),
    lean: 48,
    headLean: 40,
    wrist: pt(137, 156),
    extra: { ...barEndOn(pt(137, 156)), motionArrow: arrow(100, 112, 84, 124) },
  }),
  side({
    label: 'Mid-Shin Stretch',
    phase: 'Pause',
    ankle: RD_ANKLE,
    hip: pt(100, 138),
    lean: 76,
    headLean: 62,
    wrist: pt(138, 178),
    extra: { ...barEndOn(pt(138, 178)) },
  }),
  side({
    label: 'Drive Hips Forward',
    phase: 'Concentric',
    ankle: RD_ANKLE,
    hip: pt(112, 128),
    lean: 40,
    headLean: 32,
    wrist: pt(137, 150),
    extra: { ...barEndOn(pt(137, 150)), motionArrow: arrow(90, 120, 112, 126) },
  }),
];
export const ROMANIAN_DEADLIFT_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: rdSide.map((s) => front(s, { grip: 24, knee: 15, ankle: 15, extra: { motionArrow: undefined } })),
  side: rdSide,
};

// ---------------------------------------------------------------------------------------------
// 3. BARBELL HIP THRUST (upper back on a bench; figure supine, feet to the right)
// ---------------------------------------------------------------------------------------------
const HT_BENCH: NonNullable<StickPose['scenery']> = [
  { from: pt(12, 169), to: pt(72, 169), width: 10 },
  { from: pt(22, 174), to: pt(22, 211), width: 5 },
  { from: pt(62, 174), to: pt(62, 211), width: 5 },
];
const HT_ANKLE = pt(161, 209);
const htSide = (label: string, phase: StickPose['phase'], hip: P, lean: number, wrist: P, extra?: Partial<StickPose>): StickPose =>
  side({
    label,
    phase,
    ankle: HT_ANKLE,
    hip,
    lean,
    headLean: -98,
    wrist,
    elbowPref: { x: 0, y: 1 },
    farAnkleDx: -4,
    extra: { scenery: HT_BENCH, ...barEndOn(wrist), ...extra },
  });
const htSideSet: StickPose[] = [
  htSide('Hips Low, Bar on Hips', 'Setup', pt(115.5, 185), -62, pt(112, 179), { motionArrow: arrow(96, 196, 96, 166) }),
  htSide('Full Hip Extension', 'Concentric', pt(123, 150), -94.5, pt(118, 142)),
  htSide('Lower Under Control', 'Eccentric', pt(121.7, 168), -78.5, pt(116, 162), { motionArrow: arrow(96, 150, 96, 180) }),
];

/** Front view seen from the foot end: farther things sit higher on screen (slight elevated camera). */
function htFront(label: string, phase: StickPose['phase'], hipY: number, barY: number, arrowDir: 'up' | 'down'): StickPose {
  const wy = barY;
  const wrL = pt(94, wy);
  const wrR = pt(146, wy);
  return {
    label,
    phase,
    head: pt(120, 104),
    neck: pt(120, 121),
    shoulderL: pt(102, 127),
    shoulderR: pt(138, 127),
    elbowL: pt(97, (127 + wy) / 2 + 2),
    elbowR: pt(143, (127 + wy) / 2 + 2),
    wristL: wrL,
    wristR: wrR,
    hip: pt(120, hipY),
    kneeL: pt(97, 167),
    kneeR: pt(143, 167),
    ankleL: pt(99, 209),
    ankleR: pt(141, 209),
    equipment: 'barbell',
    propAnchorA: wrL,
    propAnchorB: wrR,
    scenery: [
      { from: pt(80, 128), to: pt(160, 128), width: 14 },
      { from: pt(88, 134), to: pt(88, 192), width: 5 },
      { from: pt(152, 134), to: pt(152, 192), width: 5 },
    ],
    motionArrow: arrowDir === 'up' ? arrow(176, 176, 176, 140) : arrow(176, 140, 176, 176),
  };
}
export const HIP_THRUST_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: [
    htFront('Hips Low, Bar on Hips', 'Setup', 176, 172, 'up'),
    htFront('Full Hip Extension', 'Concentric', 150, 146, 'down'),
    htFront('Lower Under Control', 'Eccentric', 164, 160, 'down'),
  ],
  side: htSideSet,
};

// ---------------------------------------------------------------------------------------------
// 4. RUSSIAN KETTLEBELL SWING
// ---------------------------------------------------------------------------------------------
const KB_ANKLE = pt(118, 209);
const kbExtra = (w: P, a?: Partial<StickPose>): Partial<StickPose> => ({ equipment: 'kettlebell', propAnchorA: pt(w.x, w.y), ...a });
const kbSideSet: StickPose[] = [
  side({ label: 'Backswing Hinge', phase: 'Setup', ankle: KB_ANKLE, hip: pt(98, 148), lean: 52, headLean: 42, wrist: pt(112, 157), extra: kbExtra(pt(112, 157), { motionArrow: arrow(100, 130, 86, 140) }) }),
  side({ label: 'Explosive Hip Snap', phase: 'Concentric', ankle: KB_ANKLE, hip: pt(118, 132), lean: 12, headLean: 8, wrist: pt(180, 106), extra: kbExtra(pt(180, 106), { motionArrow: arrow(150, 150, 176, 128) }) }),
  side({ label: 'Chest-High Float', phase: 'Pause', ankle: KB_ANKLE, hip: pt(121, 126), lean: -2, headLean: 0, wrist: pt(179, 71.5), extra: kbExtra(pt(179, 71.5)) }),
  side({ label: 'Hinge Back Down', phase: 'Eccentric', ankle: KB_ANKLE, hip: pt(108, 134), lean: 25, headLean: 18, wrist: pt(162, 131), extra: kbExtra(pt(162, 131), { motionArrow: arrow(176, 96, 168, 124) }) }),
];
export const KB_SWING_VIEWS: { front: StickPose[]; side: StickPose[] } = {
  front: kbSideSet.map((s, i) => {
    const f = front(s, { grip: 2, knee: i === 0 ? 24 : 15, ankle: i === 0 ? 20 : 16 });
    const ax = pt(120, s.wristR.y);
    return {
      ...f,
      equipment: 'kettlebell' as const,
      propAnchorA: ax,
      propAnchorB: undefined,
      motionArrow: s.motionArrow ? arrow(150, s.motionArrow.from.y, 150, s.motionArrow.to.y) : undefined,
    };
  }),
  side: kbSideSet,
};
