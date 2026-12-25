import type { StickPose } from '../../types/repwise.ts';

type Pt = { x: number; y: number };
type Views = { front: StickPose[]; side: StickPose[] };
type Phase = StickPose['phase'];

const r1 = (n: number) => Math.round(n * 10) / 10;
const P = (x: number, y: number): Pt => ({ x: r1(x), y: r1(y) });
/** Point `len` away from `from`; deg 0 = straight down, +90 = towards +x, 180 = straight up. */
const at = (from: Pt, deg: number, len = 30): Pt => {
  const a = (deg * Math.PI) / 180;
  return P(from.x + len * Math.sin(a), from.y + len * Math.cos(a));
};
const mir = (p: Pt): Pt => P(240 - p.x, p.y);

// ---- Standing bases ------------------------------------------------------------------
const F = {
  head: P(120, 42),
  neck: P(120, 60),
  shoulderL: P(102, 68),
  shoulderR: P(138, 68),
  hip: P(120, 126),
  kneeL: P(106, 168),
  kneeR: P(134, 168),
  ankleL: P(102, 210),
  ankleR: P(138, 210),
};
// Side view, facing +x. "L" is the near side, "R" the far side (offset a few px for readability).
const S = {
  head: P(120, 42),
  neck: P(120, 60),
  shoulderL: P(120, 68),
  shoulderR: P(123, 68),
  hip: P(120, 126),
  kneeL: P(121, 168),
  kneeR: P(124, 168),
  ankleL: P(120, 210),
  ankleR: P(124, 210),
};

/** Front arms, symmetric: angles are for the LEFT arm (screen-left); the right arm mirrors. */
function fArms(uL: number, fL: number) {
  const elbowL = at(F.shoulderL, uL);
  const wristL = at(elbowL, fL);
  return { elbowL, wristL, elbowR: mir(elbowL), wristR: mir(wristL) };
}
/** Front arms from explicit left-arm points (right mirrors). */
function fArmsPts(elbowL: Pt, wristL: Pt) {
  return { elbowL, wristL, elbowR: mir(elbowL), wristR: mir(wristL) };
}
/** Side arms: near and far arm share angles, far one sits at the far shoulder. */
function sArms(u: number, f: number) {
  const elbowL = at(S.shoulderL, u);
  const wristL = at(elbowL, f);
  const elbowR = at(S.shoulderR, u);
  const wristR = at(elbowR, f);
  return { elbowL, wristL, elbowR, wristR };
}

function pose(label: string, phase: Phase, ...parts: Array<Partial<StickPose>>): StickPose {
  return Object.assign({ label, phase }, ...parts) as StickPose;
}

// ====================================================================================
// 1. Standing dumbbell overhead press
// ====================================================================================
const DB: Partial<StickPose> = { equipment: 'dumbbell' };
const arrow = (x1: number, y1: number, x2: number, y2: number): Partial<StickPose> => ({
  motionArrow: { from: P(x1, y1), to: P(x2, y2) },
});

export const OVERHEAD_PRESS_VIEWS: Views = {
  front: [
    pose('Rack Position', 'Setup', F, fArms(-30, 170), DB, arrow(120, 52, 120, 20)),
    pose('Drive Overhead', 'Concentric', F, fArms(-75, 178), DB, arrow(120, 52, 120, 20)),
    pose('Arm Lockout', 'Pause', F, fArms(182, 176), DB),
    pose('Lower to Shoulders', 'Eccentric', F, fArms(-65, 178), DB, arrow(120, 20, 120, 52)),
  ],
  side: [
    pose('Rack Position', 'Setup', S, sArms(25, 187), DB, arrow(140, 60, 140, 28)),
    pose('Drive Overhead', 'Concentric', S, sArms(95, 185), DB, arrow(155, 60, 150, 28)),
    pose('Arm Lockout', 'Pause', S, { head: P(117, 43) }, sArms(162, 170), DB),
    pose('Lower to Shoulders', 'Eccentric', S, sArms(85, 185), DB, arrow(150, 28, 150, 60)),
  ],
};

// ====================================================================================
// 2. Overhead dumbbell tricep extension (one dumbbell, both hands)
// ====================================================================================
const triFront = (wristY: number, elbowOut = 0): Partial<StickPose> => {
  const elbowL = P(106 - elbowOut, 40);
  const wristL = P(119.5, wristY);
  return { elbowL, wristL, elbowR: mir(elbowL), wristR: mir(wristL) };
};
const triSide = (f: number): Partial<StickPose> => {
  const a = sArms(170, f);
  // both hands hold the same dumbbell: far wrist (almost) coincident with near wrist
  return { ...a, wristR: P(a.wristL.x + 1.5, a.wristL.y) };
};
const TRI_HEAD_SIDE: Partial<StickPose> = { head: P(115, 44) };

export const TRICEP_OVERHEAD_VIEWS: Views = {
  front: [
    pose('Arm Lockout', 'Setup', F, triFront(12), DB, arrow(120, 52, 120, 24)),
    pose('Lower Behind Head', 'Eccentric', F, triFront(26, 1), DB, arrow(120, 26, 120, 52)),
    pose('Deep Stretch', 'Pause', F, triFront(58, 2), DB),
    pose('Extend to Lockout', 'Concentric', F, triFront(28, 1), DB, arrow(120, 52, 120, 20)),
  ],
  side: [
    pose('Arm Lockout', 'Setup', S, TRI_HEAD_SIDE, triSide(175), DB, arrow(140, 40, 140, 12)),
    pose('Lower Behind Head', 'Eccentric', S, TRI_HEAD_SIDE, triSide(225), DB, arrow(96, 10, 90, 44)),
    pose('Deep Stretch', 'Pause', S, TRI_HEAD_SIDE, triSide(322), DB),
    pose('Extend to Lockout', 'Concentric', S, TRI_HEAD_SIDE, triSide(255), DB, arrow(92, 56, 100, 22)),
  ],
};

// ====================================================================================
// 3. Dumbbell lateral raise
// ====================================================================================
/** Side view of an arm abducted in the scapular plane (30-35° forward of the frontal plane). */
function sScap(a1: number, a2: number) {
  const k = 0.57;
  const arm = (sh: Pt) => {
    const e = P(sh.x + 30 * Math.sin((a1 * Math.PI) / 180) * k, sh.y + 30 * Math.cos((a1 * Math.PI) / 180));
    const w = P(e.x + 30 * Math.sin((a2 * Math.PI) / 180) * k, e.y + 30 * Math.cos((a2 * Math.PI) / 180));
    return [e, w] as const;
  };
  const [elbowL, wristL] = arm(S.shoulderL);
  const [elbowR, wristR] = arm(S.shoulderR);
  return { elbowL, wristL, elbowR, wristR };
}

export const LATERAL_RAISE_VIEWS: Views = {
  front: [
    pose('Weights at Sides', 'Setup', F, fArms(-8, -4), DB, arrow(88, 126, 62, 100)),
    pose('Raise Out', 'Concentric', F, fArms(-45, -40), DB, arrow(70, 100, 50, 78)),
    pose('Shoulder Height', 'Pause', F, fArms(-90, -78), DB),
    pose('Lower with Control', 'Eccentric', F, fArms(-58, -52), DB, arrow(50, 80, 70, 106)),
  ],
  side: [
    pose('Weights at Sides', 'Setup', S, sArms(3, 2), DB, arrow(130, 124, 140, 104)),
    pose('Raise Out', 'Concentric', S, sScap(45, 40), DB, arrow(138, 100, 148, 84)),
    pose('Shoulder Height', 'Pause', S, sScap(90, 78), DB),
    pose('Lower with Control', 'Eccentric', S, sScap(58, 52), DB, arrow(148, 84, 140, 106)),
  ],
};

// ====================================================================================
// 4. Standing dumbbell curl (elbows pinned)
// ====================================================================================
const CURL_ELBOW_F = at(F.shoulderL, -5);
const curlFront = (wrist: Pt) => fArmsPts(CURL_ELBOW_F, wrist);

export const CURL_VIEWS: Views = {
  front: [
    pose('Arms Extended', 'Setup', F, curlFront(P(96.8, 127.8)), DB, arrow(88, 122, 88, 104)),
    pose('Curl Up', 'Concentric', F, curlFront(P(95, 99)), DB, arrow(88, 100, 88, 80)),
    pose('Squeeze at Top', 'Pause', F, curlFront(P(96.8, 68)), DB),
    pose('Lower with Control', 'Eccentric', F, curlFront(P(96, 113)), DB, arrow(88, 90, 88, 112)),
  ],
  side: (() => {
    const mk = (f: number) => {
      const elbowL = at(S.shoulderL, 3);
      const elbowR = at(S.shoulderR, 3);
      return { elbowL, wristL: at(elbowL, f), elbowR, wristR: at(elbowR, f) };
    };
    return [
      pose('Arms Extended', 'Setup', S, mk(0), DB, arrow(144, 124, 152, 104)),
      pose('Curl Up', 'Concentric', S, mk(90), DB, arrow(152, 96, 146, 78)),
      pose('Squeeze at Top', 'Pause', S, mk(150), DB),
      pose('Lower with Control', 'Eccentric', S, mk(60), DB, arrow(146, 80, 150, 108)),
    ];
  })(),
};

// ====================================================================================
// 5. Hammer curl (neutral grip; wrists track slightly across the body, stop short of full supination)
// ====================================================================================
const HAMMER_ELBOW_F = P(100.5, 97.5);
const hammerFront = (wrist: Pt) => fArmsPts(HAMMER_ELBOW_F, wrist);

export const HAMMER_CURL_VIEWS: Views = {
  front: [
    pose('Neutral Grip', 'Setup', F, hammerFront(P(99, 127)), DB, arrow(96, 122, 100, 104)),
    pose('Hammer Curl Up', 'Concentric', F, hammerFront(P(104, 100)), DB, arrow(100, 100, 106, 82)),
    pose('Thumbs-Up Squeeze', 'Pause', F, hammerFront(P(109, 73)), DB),
    pose('Controlled Lower', 'Eccentric', F, hammerFront(P(103, 112)), DB, arrow(104, 90, 100, 112)),
  ],
  side: (() => {
    const mk = (f: number) => {
      const elbowL = at(S.shoulderL, 5);
      const elbowR = at(S.shoulderR, 5);
      return { elbowL, wristL: at(elbowL, f), elbowR, wristR: at(elbowR, f) };
    };
    return [
      pose('Neutral Grip', 'Setup', S, mk(0), DB, arrow(138, 124, 146, 104)),
      pose('Hammer Curl Up', 'Concentric', S, mk(88), DB, arrow(150, 98, 146, 80)),
      pose('Thumbs-Up Squeeze', 'Pause', S, mk(138), DB),
      pose('Controlled Lower', 'Eccentric', S, mk(55), DB, arrow(146, 82, 148, 110)),
    ];
  })(),
};

// ====================================================================================
// 6a. High plank shoulder tap
// ====================================================================================
// FRONT: camera slightly above the floor, body runs away from the viewer (head nearest = lowest on screen,
// feet furthest = highest), so spine/legs are foreshortened (~0.45).
const tapFrontBase = {
  head: P(120, 167),
  neck: P(120, 152),
  shoulderL: P(101, 150),
  shoulderR: P(139, 150),
  hip: P(120, 134),
  kneeL: P(113, 122),
  kneeR: P(127, 122),
  ankleL: P(110, 110),
  ankleR: P(130, 110),
};
const tapArmDown = { elbowL: P(101, 178), wristL: P(101, 208), elbowR: P(139, 178), wristR: P(139, 208) };
const NONE: Partial<StickPose> = { equipment: 'none' };

const tapFront = (lift: 'R' | 'L' | null): Partial<StickPose> => {
  if (lift === 'R') {
    return { ...tapArmDown, elbowR: P(121, 174), wristR: P(103, 155), hip: P(118, 134) };
  }
  if (lift === 'L') {
    return { ...tapArmDown, elbowL: P(119, 174), wristL: P(137, 155), hip: P(122, 134) };
  }
  return tapArmDown;
};

// SIDE: rigid line head→heels, ~26° incline, hands under shoulders.
const tapSideBase = {
  head: P(178, 133),
  neck: P(164, 140),
  shoulderL: P(166, 148),
  shoulderR: P(161, 148),
  hip: P(107, 168.5),
  kneeL: P(69, 187),
  kneeR: P(66, 186),
  ankleL: P(31.5, 206),
  ankleR: P(29, 205),
};
const tapSideDown = { elbowL: P(166, 178), wristL: P(166, 208), elbowR: P(161, 178), wristR: P(161, 208) };
const tapSide = (lift: 'L' | 'R' | null): Partial<StickPose> => {
  if (lift === 'L') return { ...tapSideDown, elbowL: P(178, 170), wristL: P(167, 152) };
  if (lift === 'R') return { ...tapSideDown, elbowR: P(173, 170), wristR: P(162, 152) };
  return tapSideDown;
};

export const PLANK_TAP_VIEWS: Views = {
  front: [
    pose('High Plank', 'Setup', tapFrontBase, tapFront(null), NONE),
    pose('Right Hand to Left Shoulder', 'Concentric', tapFrontBase, tapFront('R'), NONE),
    pose('Reset Plank', 'Eccentric', tapFrontBase, tapFront(null), NONE),
    pose('Left Hand to Right Shoulder', 'Concentric', tapFrontBase, tapFront('L'), NONE),
  ],
  side: [
    pose('High Plank', 'Setup', tapSideBase, tapSide(null), NONE),
    pose('Right Hand to Left Shoulder', 'Concentric', tapSideBase, tapSide('R'), NONE),
    pose('Reset Plank', 'Eccentric', tapSideBase, tapSide(null), NONE),
    pose('Left Hand to Right Shoulder', 'Concentric', tapSideBase, tapSide('L'), NONE),
  ],
};

// ====================================================================================
// 6b. Forearm plank brace hold on a mat
// ====================================================================================
const MAT: Partial<StickPose> = { equipment: 'mat' };
const holdFront = (dy: number): Partial<StickPose> => ({
  head: P(120, 185),
  neck: P(120, 171),
  shoulderL: P(102, 168),
  shoulderR: P(138, 168),
  elbowL: P(102, 198),
  elbowR: P(138, 198),
  wristL: P(108, 210),
  wristR: P(132, 210),
  hip: P(120, 155 + dy),
  kneeL: P(114, 144 + dy / 2),
  kneeR: P(126, 144 + dy / 2),
  ankleL: P(112, 132),
  ankleR: P(128, 132),
});
const holdSide = (dy: number): Partial<StickPose> => ({
  head: P(187.5, 166),
  neck: P(172, 170),
  shoulderL: P(174, 178),
  shoulderR: P(170, 178),
  elbowL: P(174, 207),
  elbowR: P(170, 207),
  wristL: P(204, 207),
  wristR: P(200, 207),
  hip: P(110, 185.6 + dy),
  kneeL: P(69.4, 195.8 + dy / 2),
  kneeR: P(66.4, 194.8 + dy / 2),
  ankleL: P(28.7, 206),
  ankleR: P(26.7, 205),
});

export const PLANK_HOLD_VIEWS: Views = {
  front: [
    pose('Brace', 'Setup', holdFront(-3), MAT),
    pose('Hold', 'Pause', holdFront(0), MAT),
    pose('Reset', 'Eccentric', holdFront(2), MAT),
  ],
  side: [
    pose('Brace', 'Setup', holdSide(-3), MAT),
    pose('Hold', 'Pause', holdSide(0), MAT),
    pose('Reset', 'Eccentric', holdSide(2), MAT),
  ],
};
