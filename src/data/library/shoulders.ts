import type { LibraryExercise } from './builder.ts';
import {
  renderViews, bodyFrame, seg, bench, cable, post, feet, STAND_HIP_Y,
  type Frame, type V3, type SceneSeg, type ArmSpec,
} from '../rig/rig.ts';

type Ph = 'Setup' | 'Eccentric' | 'Pause' | 'Concentric';
type Base = Omit<Frame, 'label' | 'phase'>;
/** Wrist target relative to the shoulder. x is OUTWARD-positive for each side (mirrored), y up, z forward. */
interface Off { x: number; y: number; z: number; pole?: V3 }
interface Ctx { wL: V3; wR: V3; sL: V3; sR: V3 }

const vadd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const vnorm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a: V3, b: V3): V3 => vmul(vadd(a, b), 0.5);

function armAt(sh: V3, side: -1 | 1, o: Off): { w: V3; spec: ArmSpec } {
  const w: V3 = [sh[0] + side * o.x, sh[1] + o.y, sh[2] + o.z];
  const spec: ArmSpec = { wrist: w };
  if (o.pole) spec.pole = [side * o.pole[0], o.pole[1], o.pole[2]];
  return { w, spec };
}

function F(label: string, phase: Ph, base: Base, L: Off, R: Off = L, ext?: (c: Ctx) => Partial<Frame>): Frame {
  const f0: Frame = { ...base, label, phase };
  const b = bodyFrame(f0);
  const l = armAt(b.shoulderL, -1, L);
  const r = armAt(b.shoulderR, 1, R);
  return { ...f0, armL: l.spec, armR: r.spec, ...(ext ? ext({ wL: l.w, wR: r.w, sL: b.shoulderL, sR: b.shoulderR }) : {}) };
}

const stand = (o: Partial<Base> = {}): Base => ({ hip: [0, STAND_HIP_Y, 0], ...feet(14), ...o });
const seatedBase = (pitch = -8, o: Partial<Base> = {}): Base => ({
  hip: [0, 44, 0], pitch,
  legL: { ankle: [-18, 2, 42] }, legR: { ankle: [18, 2, 42] }, ...o,
});
const hinge = (pitch = 68): Base => ({
  hip: [0, 79, -16], pitch,
  legL: { ankle: [-14, 2, 0] }, legR: { ankle: [14, 2, 0] },
});

/** Seat pad (+ optional back pad aligned to the torso). */
function seatScene(base: Base, back = true): SceneSeg[] {
  const out: SceneSeg[] = [
    seg([0, 38, -14], [0, 38, 26], 10),
    seg([-15, 38, 6], [15, 38, 6], 10),
    seg([0, 0, 6], [0, 33, 6], 6),
  ];
  if (back) {
    const b = bodyFrame({ ...base, label: '', phase: 'Setup' });
    const off = vmul(b.fwd, -13);
    const p0 = vadd(vadd(b.hip, vmul(b.up, -4)), off);
    const p1 = vadd(vadd(b.hip, vmul(b.up, 112)), off);
    const pm = vadd(vadd(b.hip, vmul(b.up, 70)), off);
    out.push(seg(p0, p1, 13));
    out.push(seg([pm[0] - 16, pm[1], pm[2]], [pm[0] + 16, pm[1], pm[2]], 10));
  }
  return out;
}

const BAR = (rows: Frame[], o = {}) => renderViews(rows, o);

// ---------------------------------------------------------------------------------------------
// 1. Barbell overhead press (standing)
// ---------------------------------------------------------------------------------------------
const ohpViews = (() => {
  const bx = (label: string, ph: Ph, o: Off, extra: Partial<Base> = {}) => F(label, ph, stand(extra), o, o, () => ({ prop: 'barbell' }));
  return BAR([
    bx('Bar On Front Delts', 'Setup', { x: 4, y: 5, z: 10, pole: [0.25, -1, 0.35] }),
    bx('Bar Clears Forehead', 'Concentric', { x: 4, y: 32, z: 8, pole: [0.5, -1, 0.1] }, { neck: 6 }),
    bx('Locked Out Overhead', 'Concentric', { x: 4, y: 58.5, z: -1, pole: [1, 0, 0] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 2. Seated barbell press (with rack uprights)
// ---------------------------------------------------------------------------------------------
const seatedBbViews = (() => {
  const base = seatedBase(-8);
  const scene = [...seatScene(base), post(-60, -26, 178), post(60, -26, 178), seg([-60, 112, -26], [-50, 112, -18], 5), seg([60, 112, -26], [50, 112, -18], 5)];
  const bx = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'barbell', scene }));
  return BAR([
    bx('Bar At Collarbone', 'Setup', { x: 4, y: 4, z: 10, pole: [0.25, -1, 0.35] }),
    bx('Bar Clears Face', 'Concentric', { x: 4, y: 30, z: 8, pole: [0.5, -1, 0.1] }),
    bx('Arms Locked Out', 'Concentric', { x: 4, y: 57, z: 0, pole: [1, 0, 0] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 3. Seated dumbbell press (back supported)
// ---------------------------------------------------------------------------------------------
const seatedDbViews = (() => {
  const base = seatedBase(-8);
  const scene = seatScene(base);
  const dx = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'dumbbell', scene }));
  return BAR([
    dx('Dumbbells At Ear Level', 'Setup', { x: 18, y: 22, z: 6, pole: [0.8, -0.8, 0.2] }),
    dx('Press Overhead', 'Concentric', { x: 11, y: 40, z: 3, pole: [1, -0.4, 0.1] }),
    dx('Arms Locked Out', 'Concentric', { x: 5, y: 57, z: 0, pole: [1, 0, 0] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 4. Arnold press (palms in -> palms forward)
// ---------------------------------------------------------------------------------------------
const arnoldViews = (() => {
  const base = seatedBase(-8);
  const scene = seatScene(base);
  const dx = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'dumbbell', scene }));
  return BAR([
    dx('Palms Facing You', 'Setup', { x: -8, y: 12, z: 22, pole: [0, -1, 0.1] }),
    dx('Elbows Out, Palms Forward', 'Concentric', { x: 20, y: 18, z: 10, pole: [1, -1, 0.3] }),
    dx('Arms Locked Out', 'Concentric', { x: 5, y: 57, z: 0, pole: [1, 0, 0] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 5. Machine shoulder press
// ---------------------------------------------------------------------------------------------
const machinePressViews = (() => {
  const base = seatedBase(-4);
  const fixed = seatScene(base);
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({
    scene: [
      ...fixed,
      post(-40, -30, 176), post(40, -30, 176),
      seg([-40, 128, -30], c.wL, 6), seg([40, 128, -30], c.wR, 6),
      seg(vadd(c.wL, [-8, 0, 0]), vadd(c.wL, [8, 0, 0]), 5), seg(vadd(c.wR, [-8, 0, 0]), vadd(c.wR, [8, 0, 0]), 5),
    ],
  }));
  return BAR([
    mk('Handles At Shoulders', 'Setup', { x: 6, y: 6, z: 8, pole: [0.5, -1, 0.2] }),
    mk('Handles Overhead', 'Concentric', { x: 3, y: 57, z: 6, pole: [1, 0, 0] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 6. Smith machine shoulder press (seated)
// ---------------------------------------------------------------------------------------------
const smithPressViews = (() => {
  const base = seatedBase(-8);
  const fixed = seatScene(base);
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => {
    const y = (c.wL[1] + c.wR[1]) / 2;
    const z = c.wL[2];
    return {
      prop: 'barbell', propA: [-44, y, z], propB: [44, y, z],
      scene: [...fixed, seg([-70, 0, z], [-70, 196, z], 6), seg([70, 0, z], [70, 196, z], 6)],
    };
  });
  return BAR([
    mk('Bar At Upper Chest', 'Setup', { x: 4, y: 6, z: 8, pole: [0.25, -1, 0.1] }),
    mk('Bar Overhead', 'Concentric', { x: 4, y: 56, z: 8, pole: [1, 0, 0] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 7. Push press
// ---------------------------------------------------------------------------------------------
const pushPressViews = (() => {
  const bx = (label: string, ph: Ph, base: Base, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'barbell' }));
  const dip = stand({ hip: [0, 70, -4] });
  return BAR([
    bx('Rack Position', 'Setup', stand(), { x: 4, y: 5, z: 10, pole: [0.25, -1, 0.35] }),
    bx('Quarter Dip', 'Eccentric', dip, { x: 4, y: 5, z: 10, pole: [0.25, -1, 0.35] }),
    bx('Leg Drive', 'Concentric', stand(), { x: 4, y: 26, z: 11, pole: [0.3, -1, 0.1] }),
    bx('Lockout', 'Concentric', stand(), { x: 4, y: 58.5, z: -1, pole: [1, 0, 0] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 8. Landmine press (single arm, split stance)
// ---------------------------------------------------------------------------------------------
const landmineViews = (() => {
  const base: Base = {
    hip: [0, 80, 0], pitch: 8,
    legL: { ankle: [-14, 2, 26] }, legR: { ankle: [14, 2, -16] },
  };
  const bar = (hand: V3): SceneSeg[] => {
    const d = vnorm(vsub([hand[0], 2, 150], hand));
    const back = vsub(hand, vmul(d, 12));
    const t = (96 - hand[2]) / d[2];
    const far = vadd(hand, vmul(d, t));
    return [seg(back, far, 4, '#4B554F'), seg(back, vsub(hand, vmul(d, 6)), 15)];
  };
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, { x: 2, y: -58, z: 2 }, o, (c) => ({ scene: bar(c.wR) }));
  return BAR([
    mk('Bar At Shoulder', 'Setup', { x: -8, y: -4, z: 20, pole: [0.3, -1, -0.2] }),
    mk('Arm Extended Up And Out', 'Concentric', { x: -4, y: 38, z: 44, pole: [0.4, -1, -0.2] }),
  ], { frontTilt: 0.25, sideShift: -10 });
})();

// ---------------------------------------------------------------------------------------------
// 9. Cable lateral raise (single arm, low pulley across the body)
// ---------------------------------------------------------------------------------------------
const cableLatViews = (() => {
  const P: V3 = [-66, 12, 10];
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, { x: 2, y: -58, z: 0 }, o, (c) => ({
    scene: [post(-66, 10, 190), seg([-66, 6, 10], [-66, 20, 10], 12), cable(P, c.wR)],
  }));
  return BAR([
    mk('Hand Across Thigh', 'Setup', { x: -8, y: -54, z: 8, pole: [0.2, -1, -0.2] }),
    mk('Arm At Shoulder Height', 'Concentric', { x: 57, y: 3, z: 8, pole: [0.3, -1, -0.4] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 10. Seated dumbbell lateral raise
// ---------------------------------------------------------------------------------------------
const seatedLatViews = (() => {
  const base = seatedBase(5);
  const scene = seatScene(base, false);
  const dx = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'dumbbell', scene }));
  return BAR([
    dx('Dumbbells At Sides', 'Setup', { x: 4, y: -58, z: 2, pole: [0.3, -1, -0.3] }),
    dx('Arms At Shoulder Height', 'Concentric', { x: 57, y: 3, z: 6, pole: [0.3, -1, -0.4] }),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 11. Machine lateral raise (elbow pads)
// ---------------------------------------------------------------------------------------------
const machineLatViews = (() => {
  const base = seatedBase(-4);
  const fixed = seatScene(base);
  const frame = (label: string, ph: Ph, ang: number) => {
    const f0: Frame = { ...base, label, phase: ph };
    const b = bodyFrame(f0);
    const a = (ang * Math.PI) / 180;
    const arm = (sh: V3, side: -1 | 1) => {
      const E: V3 = [sh[0] + side * 30 * Math.sin(a), sh[1] - 30 * Math.cos(a), sh[2] + 2];
      const W: V3 = [E[0] - side * 3, E[1], E[2] + 29.8];
      const spec: ArmSpec = { wrist: W, pole: vsub(E, mid(sh, W)) };
      return { E, W, spec };
    };
    const l = arm(b.shoulderL, -1);
    const r = arm(b.shoulderR, 1);
    const lever = (E: V3, W: V3, side: -1 | 1): SceneSeg[] => [
      seg(E, W, 10), seg(W, [side * 40, b.shoulderL[1], b.shoulderL[2] + 6], 4),
    ];
    return { ...f0, armL: l.spec, armR: r.spec, scene: [...fixed, ...lever(l.E, l.W, -1), ...lever(r.E, r.W, 1)] } as Frame;
  };
  return BAR([
    frame('Pads Down At Sides', 'Setup', 20),
    frame('Elbows At Shoulder Height', 'Concentric', 85),
  ], { sideShift: -6 });
})();

// ---------------------------------------------------------------------------------------------
// 12. Dumbbell front raise (alternating)
// ---------------------------------------------------------------------------------------------
const dbFrontViews = (() => {
  const base = stand();
  const down: Off = { x: -6, y: -58, z: 10, pole: [0, -1, -0.2] };
  const up: Off = { x: -2, y: 2, z: 57.5, pole: [0, -1, 0] };
  const mk = (label: string, ph: Ph, L: Off, R: Off) => F(label, ph, base, L, R, () => ({ prop: 'dumbbell' }));
  return BAR([
    mk('Dumbbells At Thighs', 'Setup', down, down),
    mk('Right Arm To Eye Level', 'Concentric', down, up),
    mk('Left Arm To Eye Level', 'Concentric', up, down),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 13. Barbell front raise
// ---------------------------------------------------------------------------------------------
const bbFrontViews = (() => {
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'barbell' }));
  return BAR([
    mk('Bar At Thighs', 'Setup', { x: 2, y: -58, z: 12, pole: [0, -1, -0.2] }),
    mk('Bar At Eye Level', 'Concentric', { x: 2, y: 14, z: 55, pole: [0, -1, 0] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 14. Cable front raise (back to the low pulley, straight bar)
// ---------------------------------------------------------------------------------------------
const cableFrontViews = (() => {
  const P: V3 = [0, 10, -62];
  const base = stand({ pitch: -3 });
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({
    scene: [post(0, -66, 190), seg([-12, 6, -64], [12, 6, -64], 10), seg(c.wL, c.wR, 4, '#929B94'), cable(P, mid(c.wL, c.wR))],
  }));
  return BAR([
    mk('Bar At Thighs', 'Setup', { x: -2, y: -57, z: 10, pole: [0, -1, -0.2] }),
    mk('Bar At Eye Level', 'Concentric', { x: -2, y: 12, z: 55, pole: [0, -1, 0] }),
  ], { sideShift: 6 });
})();

// ---------------------------------------------------------------------------------------------
// 15. Reverse dumbbell fly (bent over)
// ---------------------------------------------------------------------------------------------
const revFlyViews = (() => {
  const base = hinge(68);
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'dumbbell' }));
  return BAR([
    mk('Arms Hanging Below Chest', 'Setup', { x: 2, y: -58, z: 2, pole: [0.3, -1, 0] }),
    mk('Arms Out To Sides', 'Concentric', { x: 56, y: 1, z: -2, pole: [0.3, -1, -0.3] }),
  ], { frontTilt: 0.25, sideShift: -12 });
})();

// ---------------------------------------------------------------------------------------------
// 16. Cable rear delt fly (crossed cables, high pulleys)
// ---------------------------------------------------------------------------------------------
const cableRearViews = (() => {
  const base: Base = { hip: [0, 85, -4], pitch: 15, ...feet(14) };
  const PR: V3 = [62, 168, 64];
  const PL: V3 = [-62, 168, 64];
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({
    scene: [post(-62, 64, 190), post(62, 64, 190), cable(PR, c.wL), cable(PL, c.wR)],
  }));
  return BAR([
    mk('Hands Crossed In Front', 'Setup', { x: -24, y: -4, z: 38, pole: [0.5, -1, 0] }),
    mk('Arms Wide At Shoulder Level', 'Concentric', { x: 57, y: -3, z: 2, pole: [0.3, -1, -0.3] }),
  ], { sideShift: -14 });
})();

// ---------------------------------------------------------------------------------------------
// 17. Reverse pec deck fly
// ---------------------------------------------------------------------------------------------
const pecDeckViews = (() => {
  const base: Base = { hip: [0, 44, -6], pitch: 6, legL: { ankle: [-18, 2, 40] }, legR: { ankle: [18, 2, 40] } };
  const fixed: SceneSeg[] = [
    seg([0, 38, -16], [0, 38, 18], 10), seg([-15, 38, 0], [15, 38, 0], 10), seg([0, 0, 0], [0, 33, 0], 6),
    seg([0, 62, 17], [0, 128, 17], 14), seg([-18, 96, 17], [18, 96, 17], 18),
    post(0, 76, 150),
  ];
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => {
    const pv: V3 = [0, c.sL[1], 76];
    return { scene: [...fixed, seg(pv, c.wL, 5), seg(pv, c.wR, 5)] };
  });
  return BAR([
    mk('Handles Together In Front', 'Setup', { x: -4, y: -2, z: 57, pole: [0.3, -1, 0] }),
    mk('Arms Swept Wide', 'Concentric', { x: 56, y: 0, z: -2, pole: [0.3, -1, -0.3] }),
  ], { sideShift: -10 });
})();

// ---------------------------------------------------------------------------------------------
// 18. Face pull (rope, high pulley)
// ---------------------------------------------------------------------------------------------
const facePullViews = (() => {
  const base = stand({ hip: [0, 86, -2], pitch: -6 });
  const P: V3 = [0, 176, 80];
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({
    scene: [post(0, 84, 190), seg(c.wL, c.wR, 4, '#929B94'), cable(P, mid(c.wL, c.wR))],
  }));
  return BAR([
    mk('Arms Extended To Rope', 'Setup', { x: -6, y: 14, z: 52, pole: [0.3, -1, 0] }),
    mk('Rope To Face, Elbows High', 'Concentric', { x: 6, y: 24, z: 16, pole: [1, 0.1, -0.4] }),
  ], { sideShift: -14 });
})();

// ---------------------------------------------------------------------------------------------
// 19. Barbell upright row
// ---------------------------------------------------------------------------------------------
const bbUprightViews = (() => {
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'barbell' }));
  return BAR([
    mk('Bar At Thighs', 'Setup', { x: -2, y: -58, z: 12, pole: [0.5, -1, 0] }),
    mk('Elbows High, Bar At Chest', 'Concentric', { x: -6, y: -18, z: 14, pole: [1, 0.6, -0.3] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 20. Cable upright row (EZ bar, low pulley)
// ---------------------------------------------------------------------------------------------
const cableUprightViews = (() => {
  const P: V3 = [0, 8, 48];
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({
    scene: [post(0, 52, 180), seg([-12, 6, 50], [12, 6, 50], 10), seg(c.wL, c.wR, 4, '#929B94'), cable(P, mid(c.wL, c.wR))],
  }));
  return BAR([
    mk('Bar At Thighs', 'Setup', { x: -3, y: -58, z: 10, pole: [0.5, -1, 0] }),
    mk('Elbows Lead To Chest Height', 'Concentric', { x: -8, y: -16, z: 14, pole: [1, 0.6, -0.3] }),
  ], { sideShift: -10 });
})();

// ---------------------------------------------------------------------------------------------
// 21 / 22. Shrugs. The rig cannot elevate the shoulder girdle, so the top frame lifts the hands and
// slightly straightens the knees to read as shoulder elevation.
// ---------------------------------------------------------------------------------------------
const dbShrugViews = (() => {
  const mk = (label: string, ph: Ph, hipY: number, o: Off) =>
    F(label, ph, stand({ hip: [0, hipY, 0] }), o, o, () => ({ prop: 'dumbbell' }));
  return BAR([
    mk('Shoulders Relaxed', 'Setup', 83, { x: 6, y: -59.5, z: 2 }),
    mk('Shoulders Shrugged High', 'Concentric', 86, { x: 6, y: -59.5, z: 2 }),
  ]);
})();
const bbShrugViews = (() => {
  const mk = (label: string, ph: Ph, hipY: number, o: Off) =>
    F(label, ph, stand({ hip: [0, hipY, 0] }), o, o, () => ({ prop: 'barbell' }));
  return BAR([
    mk('Shoulders Relaxed', 'Setup', 83, { x: 4, y: -58.5, z: 12 }),
    mk('Shoulders Shrugged High', 'Concentric', 86, { x: 4, y: -58.5, z: 12 }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 23. Pike push-up
// ---------------------------------------------------------------------------------------------
const pikeViews = (() => {
  const mkBase = (pitch: number): Base => ({
    hip: [0, 80.5, -3], pitch,
    legL: { ankle: [-14, 2, -32], pole: [0, 0.3, 1] }, legR: { ankle: [14, 2, -32], pole: [0, 0.3, 1] },
  });
  const top = bodyFrame({ ...mkBase(110), label: '', phase: 'Setup' });
  const hz = top.shoulderL[2] + Math.sqrt(59.5 ** 2 - (top.shoulderL[1] - 2) ** 2);
  const mk = (label: string, ph: Ph, pitch: number) => {
    const f0: Frame = { ...mkBase(pitch), label, phase: ph };
    const arm = (side: -1 | 1): ArmSpec => ({ wrist: [side * 22, 2, hz], pole: [side * 0.7, 0.2, -0.7] });
    return { ...f0, armL: arm(-1), armR: arm(1), neck: 0 } as Frame;
  };
  return BAR([
    mk('Hips High, Arms Straight', 'Setup', 110),
    mk('Head Between Hands', 'Eccentric', 140),
  ], { frontTilt: 0.15, sideShift: -14 });
})();

// ---------------------------------------------------------------------------------------------
// 24. Band pull-apart
// ---------------------------------------------------------------------------------------------
const bandViews = (() => {
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, (c) => ({ scene: [cable(c.wL, c.wR)] }));
  return BAR([
    mk('Band Held In Front', 'Setup', { x: -8, y: 0, z: 56.5, pole: [0.2, -1, 0] }),
    mk('Band Pulled To Chest', 'Concentric', { x: 57, y: 0, z: 8, pole: [0.2, -1, -0.3] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 25. Cuban press
// ---------------------------------------------------------------------------------------------
const cubanViews = (() => {
  const base = stand();
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'dumbbell' }));
  return BAR([
    mk('Upright Row Position', 'Setup', { x: -2, y: -14, z: 14, pole: [1, 0.5, -0.3] }),
    mk('Rotate Forearms Up', 'Concentric', { x: 22, y: 26, z: 4, pole: [1, -0.4, -0.2] }),
    mk('Press Overhead', 'Concentric', { x: 5, y: 58, z: 0, pole: [1, 0, 0] }),
  ]);
})();

// ---------------------------------------------------------------------------------------------
// 26. Incline dumbbell Y-raise (chest supported)
// ---------------------------------------------------------------------------------------------
const yRaiseViews = (() => {
  const base: Base = {
    hip: [0, 58, -22], pitch: 42,
    legL: { ankle: [-20, 2, -70] }, legR: { ankle: [20, 2, -70] },
  };
  const b = bodyFrame({ ...base, label: '', phase: 'Setup' });
  const pt = (s: number): V3 => vadd(vadd(b.hip, vmul(b.up, s)), vmul(b.fwd, 10));
  const a = pt(18), t = pt(80);
  const scene: SceneSeg[] = [...bench(t, a, 14), seg([-20, t[1], t[2]], [20, t[1], t[2]], 16), seg([-16, a[1], a[2]], [16, a[1], a[2]], 12)];
  const mk = (label: string, ph: Ph, L: Off, R: Off) => F(label, ph, base, L, R, () => ({ prop: 'dumbbell', scene }));
  const hang: Off = { x: 8, y: -58, z: 4, pole: [0.3, -1, 0] };
  const Y: Off = { x: 28, y: 34, z: 36, pole: [0.5, -1, 0] };
  return BAR([mk('Arms Hanging', 'Setup', hang, hang), mk('Arms Raised In A Y', 'Concentric', Y, Y)], { frontTilt: 0.3, sideShift: -4 });
})();

// ---------------------------------------------------------------------------------------------
// 27. Z press (seated on the floor)
// ---------------------------------------------------------------------------------------------
const zPressViews = (() => {
  const base: Base = {
    hip: [0, 10, 0], pitch: 0,
    legL: { ankle: [-16, 8, 82], pole: [0, 1, 0] }, legR: { ankle: [16, 8, 82], pole: [0, 1, 0] },
  };
  const scene: SceneSeg[] = [seg([0, 4, -14], [0, 4, 90], 6), seg([-30, 4, -4], [30, 4, -4], 6), post(-60, -18, 100), post(60, -18, 100)];
  const mk = (label: string, ph: Ph, o: Off) => F(label, ph, base, o, o, () => ({ prop: 'barbell', scene }));
  return BAR([
    mk('Bar At Collarbone', 'Setup', { x: 4, y: 4, z: 10, pole: [0.25, -1, 0.35] }),
    mk('Locked Out Overhead', 'Concentric', { x: 4, y: 57.5, z: -1, pole: [1, 0, 0] }),
  ], { sideShift: -30 });
})();

// =============================================================================================
const LIB: LibraryExercise[] = [
  {
    id: 'barbell-overhead-press', name: 'Barbell Overhead Press', group: 'Shoulders', secondaryGroups: ['Triceps', 'Abs & Core'],
    equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Standing Barbell Shoulder Press', 'Military Press', 'OHP', 'Standing Overhead Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['traps', 'chest', 'abs'] },
    start: 'Unrack the bar at collarbone height with an overhand grip just outside shoulder width, elbows slightly in front of the bar. Stand tall with feet hip-width, glutes and quads tight.',
    steps: [
      'Take a big breath and brace your abs so the ribs stay stacked over the pelvis.',
      'Press the bar straight up, tilting your head back slightly so the bar passes close to your face.',
      'Once the bar clears your forehead, push your head through so the bar finishes directly over mid-foot with elbows locked.',
      'Lower the bar under control back to the collarbone and reset the brace before the next rep.',
    ],
    technique: ['Squeeze the glutes to prevent leaning back.', 'Keep forearms vertical and wrists stacked over elbows.', 'Finish with the bar over mid-foot and shrug up into it.'],
    breathing: 'Inhale and brace at the bottom, hold through the press, exhale at lockout or just past the sticking point.',
    mistakes: ['Leaning back and turning it into an incline press.', 'Pressing the bar out in front of the body instead of in a straight line.', 'Flaring the ribs and over-arching the lower back.', 'Not locking out overhead.'],
    safety: ['Set safeties or work in a rack and be ready to dump the bar forward if a rep fails.', 'Warm up the shoulders and use collars.'],
    sets: 4, reps: '5-8', rest: 150,
    related: ['seated-barbell-shoulder-press', 'push-press', 'dumbbell-overhead-press', 'z-press'],
    views: ohpViews,
  },
  {
    id: 'seated-barbell-shoulder-press', name: 'Seated Barbell Shoulder Press', group: 'Shoulders', secondaryGroups: ['Triceps'],
    equipment: 'Barbell & Upright Bench', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Seated Military Press', 'Seated Overhead Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['traps', 'chest'] },
    start: 'Sit on a bench with the back pad upright (about 80-90 degrees) and feet flat. Take the bar from the rack uprights at collarbone height with a grip just wider than shoulders.',
    steps: [
      'Brace your core and keep your back and glutes in contact with the pad.',
      'Press the bar up past your face in a straight line.',
      'Lock out the elbows with the bar over the back of your head, over the line of your shoulders.',
      'Lower to the collarbone under control, pausing briefly without relaxing.',
    ],
    technique: ['Keep the head against the pad or just off it, moving it only enough to clear the bar.', 'Keep elbows slightly forward of the bar at the bottom.', 'Drive feet into the floor for stability.'],
    breathing: 'Inhale before the press, exhale as you pass the sticking point and lock out.',
    mistakes: ['Excessive arching that lifts the hips off the seat.', 'Lowering the bar only to the chin and cutting range short.', 'Letting the wrists bend back under the bar.'],
    safety: ['Set the rack hooks so you can rack the bar without hunting for it.', 'Use safety pins or a spotter, and never bounce the bar off the chest.'],
    sets: 4, reps: '6-10', rest: 120,
    related: ['barbell-overhead-press', 'seated-dumbbell-shoulder-press', 'smith-machine-shoulder-press', 'machine-shoulder-press'],
    views: seatedBbViews,
  },
  {
    id: 'seated-dumbbell-shoulder-press', name: 'Seated Dumbbell Shoulder Press', group: 'Shoulders', secondaryGroups: ['Triceps'],
    equipment: 'Dumbbell & Upright Bench', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Seated DB Press', 'Dumbbell Shoulder Press (seated)'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['traps', 'chest'] },
    start: 'Sit on a bench with a supportive back pad, dumbbells resting on your thighs. Kick them up to shoulder height with palms facing forward and elbows just in front of the body.',
    steps: [
      'Brace your abs and keep your back flat against the pad.',
      'Press both dumbbells up and slightly inward until your arms are straight over your shoulders.',
      'Pause briefly at lockout without clanking the dumbbells together.',
      'Lower slowly until your upper arms are about parallel to the floor and elbows are under the wrists.',
    ],
    technique: ['Keep forearms vertical throughout.', 'Press in a slight arc so the weights finish over the shoulders.', 'Keep ribs down and avoid shrugging early.'],
    breathing: 'Inhale as you lower, exhale as you press.',
    mistakes: ['Arching and letting the elbows flare behind the torso.', 'Using too much weight and cutting the bottom range short.', 'Letting the dumbbells drift forward of the shoulders.'],
    safety: ['Bring the dumbbells up to the shoulders by lifting with the thighs, not the back.', 'Lower them to the thighs with control at the end of the set.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['dumbbell-overhead-press', 'arnold-press', 'machine-shoulder-press', 'seated-barbell-shoulder-press'],
    views: seatedDbViews,
  },
  {
    id: 'arnold-press', name: 'Arnold Press', group: 'Shoulders', secondaryGroups: ['Triceps'],
    equipment: 'Dumbbell & Upright Bench', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Rotating Dumbbell Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['traps', 'biceps'] },
    start: 'Sit on a back-supported bench holding the dumbbells in front of your chest at chin height, palms facing you, elbows pointing down and forward.',
    steps: [
      'Begin pressing up while rotating the palms outward so they face forward as the elbows swing wide.',
      'Continue upward until the arms are straight overhead with palms forward.',
      'Reverse the rotation as you lower the dumbbells, bringing the palms back toward you in front of the chest.',
    ],
    technique: ['Make the rotation smooth and continuous with the press.', 'Keep elbows tucked in front of the body at the start.', 'Use lighter weights than a standard press so the rotation stays controlled.'],
    breathing: 'Inhale at the bottom, exhale through the press.',
    mistakes: ['Rotating too early or too late so the movement becomes jerky.', 'Arching the back to finish the rep.', 'Swinging the weights with momentum.'],
    safety: ['Choose lighter dumbbells than normal presses.', 'Keep the back on the pad to protect the lower back.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['seated-dumbbell-shoulder-press', 'dumbbell-overhead-press', 'cuban-press', 'machine-shoulder-press'],
    views: arnoldViews,
  },
  {
    id: 'machine-shoulder-press', name: 'Machine Shoulder Press', group: 'Shoulders', secondaryGroups: ['Triceps'],
    equipment: 'Machine', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Shoulder Press Machine', 'Seated Machine Overhead Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['chest', 'traps'] },
    start: 'Adjust the seat so the handles sit just above shoulder height when you grip them. Sit with your back against the pad, feet flat, and hold the handles with a firm overhand grip.',
    steps: [
      'Brace your abs and press the handles upward until your arms are nearly straight.',
      'Pause briefly at the top without locking the elbows hard.',
      'Lower the handles slowly until your hands return to just above the shoulders.',
    ],
    technique: ['Keep your head and back against the pad.', 'Keep wrists stacked over the elbows.', 'Move through a smooth arc instead of snapping to lockout.'],
    breathing: 'Exhale as you press, inhale as you lower.',
    mistakes: ['Setting the seat too low so the handles start below the shoulders.', 'Shrugging toward the ears at the top.', 'Lifting the hips off the seat.'],
    safety: ['Set the seat height before loading the stack.', 'Use controlled lowering so the plates do not slam.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['seated-dumbbell-shoulder-press', 'smith-machine-shoulder-press', 'seated-barbell-shoulder-press', 'machine-lateral-raise'],
    views: machinePressViews,
  },
  {
    id: 'smith-machine-shoulder-press', name: 'Smith Machine Shoulder Press', group: 'Shoulders', secondaryGroups: ['Triceps'],
    equipment: 'Smith Machine', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Smith Machine Overhead Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['chest', 'traps'] },
    start: 'Place an upright bench under the bar with the bar slightly in front of your face. Sit tight against the pad, grip just outside shoulder width and unhook the bar at upper-chest height.',
    steps: [
      'Brace and press the bar straight up the rails until your arms are nearly locked out.',
      'Hold briefly at the top, with the bar over the shoulders.',
      'Lower the bar to the upper chest or chin under control and press again.',
    ],
    technique: ['Position the bench so the bar travels in a straight line over the shoulders.', 'Keep forearms vertical at the bottom.', 'Rotate the hooks closed after each set.'],
    breathing: 'Inhale before lowering, exhale through the press.',
    mistakes: ['Bench set too far forward or back, forcing the elbows off the vertical.', 'Locking out hard and bouncing off the stops.', 'Letting the bar drift down into the neck.'],
    safety: ['Learn where the safety stops sit and set them at the bottom of your range.', 'Hook the bar when you are done instead of dropping it.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['seated-barbell-shoulder-press', 'machine-shoulder-press', 'barbell-overhead-press', 'seated-dumbbell-shoulder-press'],
    views: smithPressViews,
  },
  {
    id: 'push-press', name: 'Push Press', group: 'Shoulders', secondaryGroups: ['Triceps', 'Quadriceps', 'Glutes'],
    equipment: 'Barbell', difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Barbell Push Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['quads', 'glutes', 'traps', 'abs'] },
    start: 'Stand with feet hip- to shoulder-width and the bar resting on your front delts in a front-rack grip, elbows slightly in front of the bar and torso tall.',
    steps: [
      'Dip a few inches by bending your knees, keeping your torso vertical.',
      'Drive explosively through your feet and extend the hips and knees.',
      'As the bar rises off the shoulders, press through with your arms and move your head through the window.',
      'Lock out overhead, then lower the bar to the shoulders while absorbing the weight with your legs.',
    ],
    technique: ['Keep the dip short and vertical.', 'Transfer leg drive straight into the bar without pausing.', 'Finish the rep with the bar over mid-foot.'],
    breathing: 'Inhale and brace before the dip, exhale at lockout.',
    mistakes: ['Dipping too deep and turning it into a thruster.', 'Leaning back during the drive.', 'Pressing too early, before the legs finish extending.'],
    safety: ['Use bumpers or clear space around you in case you need to drop the bar.', 'Do not push through shoulder pain at the bottom position.'],
    sets: 4, reps: '3-6', rest: 150,
    related: ['barbell-overhead-press', 'seated-barbell-shoulder-press', 'kettlebell-swing', 'landmine-press'],
    views: pushPressViews,
  },
  {
    id: 'landmine-press', name: 'Landmine Press', group: 'Shoulders', secondaryGroups: ['Chest', 'Triceps', 'Abs & Core'],
    equipment: 'Landmine', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Single-Arm Landmine Press'],
    muscles: { primary: ['shoulders', 'chest'], secondary: ['triceps', 'abs', 'traps'] },
    start: 'Anchor a barbell in a landmine base and load the free end. Stand in a split stance holding the end of the bar at your shoulder, elbow in front of the ribs.',
    steps: [
      'Brace your abs and press the end of the bar up and forward along its arc.',
      'Reach the arm out fully, pushing the shoulder blade around the ribcage at the top.',
      'Lower along the same path until your hand returns to the shoulder, keeping the torso still.',
    ],
    technique: ['Stay tall instead of leaning toward the bar.', 'Let the shoulder blade glide forward at the top.', 'Do equal reps on both arms and switch the stance.'],
    breathing: 'Inhale and brace at the bottom, exhale as you press.',
    mistakes: ['Leaning back or twisting to finish the press.', 'Shoulders shrugged up toward the ears.', 'Short stance that makes the body wobble.'],
    safety: ['Check the bar is firmly seated in the landmine base.', 'Keep your wrist straight and do not let the bar sleeve rotate in your hand.'],
    sets: 3, reps: '8-10 per side', rest: 90,
    related: ['dumbbell-overhead-press', 'push-press', 'barbell-overhead-press', 'plank-shoulder-tap'],
    views: landmineViews,
  },
  {
    id: 'cable-lateral-raise', name: 'Cable Lateral Raise', group: 'Shoulders', secondaryGroups: [],
    equipment: 'Cable', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Raise',
    aliases: ['Single-Arm Cable Lateral Raise'],
    muscles: { primary: ['shoulders'], secondary: ['traps'] },
    start: 'Set a cable to the lowest pulley and stand sideways to the stack. Grab the handle with the far hand so the cable crosses in front of your thigh, standing tall with a slight bend in the elbow.',
    steps: [
      'Raise your arm out to the side in an arc, leading with the elbow.',
      'Stop when your hand is about shoulder height.',
      'Lower slowly back across the thigh, keeping tension on the cable throughout.',
    ],
    technique: ['Keep the elbow slightly bent and the shoulder down.', 'Think of pouring water from a jug as you reach the top.', 'Hold a light tension at the bottom without resting the stack.'],
    breathing: 'Exhale as you raise, inhale as you lower.',
    mistakes: ['Swinging the body to get the weight up.', 'Raising the hand above the shoulder with a shrug.', 'Dropping the arm quickly.'],
    safety: ['Check the handle clip is closed.', 'Use a manageable weight and avoid jerking the cable.'],
    sets: 3, reps: '12-15 per side', rest: 60,
    related: ['dumbbell-lateral-raise', 'seated-dumbbell-lateral-raise', 'machine-lateral-raise', 'cable-front-raise'],
    views: cableLatViews,
  },
  {
    id: 'seated-dumbbell-lateral-raise', name: 'Seated Dumbbell Lateral Raise', group: 'Shoulders', secondaryGroups: [],
    equipment: 'Dumbbell & Flat Bench', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Raise',
    aliases: ['Seated Side Raise'],
    muscles: { primary: ['shoulders'], secondary: ['traps'] },
    start: 'Sit on the edge of a bench with an upright torso and feet flat, a dumbbell in each hand hanging at your sides, elbows slightly bent.',
    steps: [
      'Raise both dumbbells out to the sides in an arc until your arms are about shoulder height.',
      'Pause briefly with elbows slightly higher than wrists.',
      'Lower slowly to the start without letting the dumbbells touch your legs.',
    ],
    technique: ['Sitting removes leg drive, so use strict form and a lighter weight.', 'Keep the chest tall and the neck relaxed.', 'Lead with the elbows, not the hands.'],
    breathing: 'Exhale on the way up, inhale on the way down.',
    mistakes: ['Leaning back to swing the weights.', 'Raising the dumbbells above shoulder height.', 'Gripping too hard and shrugging.'],
    safety: ['Sit squarely on the bench to avoid slipping.', 'Choose weights you can control without momentum.'],
    sets: 3, reps: '12-15', rest: 60,
    related: ['dumbbell-lateral-raise', 'cable-lateral-raise', 'machine-lateral-raise', 'dumbbell-front-raise'],
    views: seatedLatViews,
  },
  {
    id: 'machine-lateral-raise', name: 'Machine Lateral Raise', group: 'Shoulders', secondaryGroups: [],
    equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Raise',
    aliases: ['Lateral Raise Machine', 'Side Delt Machine'],
    muscles: { primary: ['shoulders'], secondary: ['traps'] },
    start: 'Adjust the seat so your shoulders line up with the machine pivots. Sit back against the pad and place your forearms against the elbow pads with your elbows bent about 90 degrees.',
    steps: [
      'Raise your elbows out to the sides by pushing the pads up and out.',
      'Stop when your upper arms are about parallel to the floor.',
      'Lower slowly back to the start without letting the weight stack touch down.',
    ],
    technique: ['Think about driving the elbows rather than the hands.', 'Keep your shoulders down away from your ears.', 'Maintain a steady tempo with a slow negative.'],
    breathing: 'Exhale as you raise, inhale as you lower.',
    mistakes: ['Seat too high or low so the pivot misses the shoulder.', 'Shrugging the traps to move the weight.', 'Using momentum from the torso.'],
    safety: ['Adjust the seat and pad positions before loading.', 'Control the return to protect the shoulder joint.'],
    sets: 3, reps: '12-15', rest: 60,
    related: ['dumbbell-lateral-raise', 'cable-lateral-raise', 'seated-dumbbell-lateral-raise', 'reverse-pec-deck-fly'],
    views: machineLatViews,
  },
  {
    id: 'dumbbell-front-raise', name: 'Dumbbell Front Raise', group: 'Shoulders', secondaryGroups: ['Chest'],
    equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Raise',
    aliases: ['Alternating Front Raise'],
    muscles: { primary: ['shoulders'], secondary: ['chest', 'traps'] },
    start: 'Stand tall with feet hip-width, a dumbbell in each hand in front of your thighs with palms facing your body.',
    steps: [
      'Raise one arm straight forward to about eye level, keeping the elbow almost straight.',
      'Pause briefly at the top, then lower with control.',
      'Alternate arms with each rep, keeping the torso still.',
    ],
    technique: ['Brace your abs so the torso does not rock backward.', 'Keep the wrist neutral.', 'Stop at about shoulder to eye level.'],
    breathing: 'Exhale as you lift, inhale as you lower.',
    mistakes: ['Swinging the weights using momentum.', 'Leaning back to lift higher.', 'Raising the weight overhead.'],
    safety: ['Use light to moderate weights.', 'Avoid locking the elbows hard.'],
    sets: 3, reps: '10-12 per arm', rest: 60,
    related: ['barbell-front-raise', 'cable-front-raise', 'dumbbell-lateral-raise', 'dumbbell-overhead-press'],
    views: dbFrontViews,
  },
  {
    id: 'barbell-front-raise', name: 'Barbell Front Raise', group: 'Shoulders', secondaryGroups: ['Chest'],
    equipment: 'Barbell', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Raise',
    aliases: ['Plate Front Raise', 'EZ Bar Front Raise'],
    muscles: { primary: ['shoulders'], secondary: ['chest', 'traps', 'forearms'] },
    start: 'Stand holding a barbell in an overhand grip, hands about shoulder width apart, bar resting against your upper thighs.',
    steps: [
      'Raise the bar straight in front of you with straight arms to about eye level.',
      'Pause for a moment, with the wrists stacked over the elbows.',
      'Lower the bar with control to your thighs without bouncing.',
    ],
    technique: ['Keep your ribs down and glutes tight.', 'Keep the bar close to the body on the way up.', 'Move through a smooth arc.'],
    breathing: 'Exhale as you raise the bar, inhale as you lower it.',
    mistakes: ['Using momentum from the hips.', 'Raising the bar too high and leaning back.', 'Bending the elbows into a curl.'],
    safety: ['Use a light weight and brace your core to protect the lower back.', 'Avoid heavy loads that force a back lean.'],
    sets: 3, reps: '10-12', rest: 75,
    related: ['dumbbell-front-raise', 'cable-front-raise', 'barbell-upright-row', 'barbell-overhead-press'],
    views: bbFrontViews,
  },
  {
    id: 'cable-front-raise', name: 'Cable Front Raise', group: 'Shoulders', secondaryGroups: ['Chest'],
    equipment: 'Cable & Straight Bar', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Raise',
    aliases: ['Low Pulley Front Raise'],
    muscles: { primary: ['shoulders'], secondary: ['chest', 'traps'] },
    start: 'Stand facing away from a low pulley with a straight bar attachment, the cable passing between your legs. Hold the bar at your thighs with an overhand grip.',
    steps: [
      'Raise the bar straight ahead to about eye level, keeping the arms nearly straight.',
      'Pause briefly at the top.',
      'Lower slowly, keeping the cable tight against the resistance.',
    ],
    technique: ['Stand tall with a slight forward chest.', 'Keep the elbows soft.', 'Let the cable provide constant tension, even at the bottom.'],
    breathing: 'Exhale on the raise, inhale on the lower.',
    mistakes: ['Leaning back to throw the weight up.', 'Dropping the bar quickly on the way down.', 'Standing too close to the pulley so the cable rubs the legs.'],
    safety: ['Stand a few steps away from the stack so the cable runs cleanly.', 'Use a weight that you can control.'],
    sets: 3, reps: '10-15', rest: 60,
    related: ['dumbbell-front-raise', 'barbell-front-raise', 'cable-lateral-raise', 'cable-upright-row'],
    views: cableFrontViews,
  },
  {
    id: 'reverse-dumbbell-fly', name: 'Reverse Dumbbell Fly', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Fly',
    aliases: ['Bent-Over Reverse Fly', 'Bent-Over Rear Delt Raise'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps', 'forearms'] },
    start: 'Hinge forward at the hips with a flat back and soft knees until your torso is nearly parallel to the floor, holding a dumbbell in each hand hanging below your chest.',
    steps: [
      'Raise your arms out to the sides, leading with your elbows and keeping a slight bend.',
      'Squeeze the shoulder blades together at the top, with your arms roughly in line with the torso.',
      'Lower the dumbbells slowly back under the chest.',
    ],
    technique: ['Keep your neck in line with your spine.', 'Think of spreading the arms wide as if drawing a bow.', 'Keep the torso still and avoid jerking the weights.'],
    breathing: 'Exhale as you lift, inhale as you lower.',
    mistakes: ['Rounding the back or letting the torso rise.', 'Using heavy weights and swinging them up.', 'Shrugging the shoulders during the lift.'],
    safety: ['Brace the core and keep a flat back throughout.', 'Use light dumbbells and rest your head on an incline if your lower back tires.'],
    sets: 3, reps: '12-15', rest: 60,
    related: ['cable-rear-delt-fly', 'reverse-pec-deck-fly', 'face-pull', 'dumbbell-y-raise'],
    views: revFlyViews,
  },
  {
    id: 'cable-rear-delt-fly', name: 'Cable Rear Delt Fly', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Cable', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Fly',
    aliases: ['Crossed Cable Reverse Fly', 'Standing Cable Reverse Fly'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps', 'forearms'] },
    start: 'Set both pulleys to about head height and stand in the middle facing the stack. Cross the cables, grabbing the left handle with your right hand and the right handle with your left, with a slight forward lean and soft knees.',
    steps: [
      'With a slight bend in your elbows, pull the handles out and back in a wide arc.',
      'Stop when your arms are in line with your shoulders and squeeze the rear delts.',
      'Return slowly to the crossed position, keeping tension on the cables.',
    ],
    technique: ['Keep the elbows slightly bent and at a constant angle.', 'Keep the torso still, leaning slightly forward.', 'Think about pulling the hands apart rather than back.'],
    breathing: 'Exhale as you pull the cables apart, inhale as you return.',
    mistakes: ['Pulling back with the elbows into a row.', 'Using too much weight and rocking the torso.', 'Letting the shoulders shrug up.'],
    safety: ['Set the handles at a height you can reach comfortably.', 'Do not release the handles; let them return under control.'],
    sets: 3, reps: '12-15', rest: 60,
    related: ['reverse-dumbbell-fly', 'reverse-pec-deck-fly', 'face-pull', 'band-pull-apart'],
    views: cableRearViews,
  },
  {
    id: 'reverse-pec-deck-fly', name: 'Reverse Pec Deck Fly', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Fly',
    aliases: ['Rear Delt Machine Fly', 'Machine Reverse Fly', 'Rear Delt Pec Deck'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps'] },
    start: 'Sit facing the pad of a pec deck machine with your chest against it and grab the handles with palms facing each other. Adjust the seat so the handles are at shoulder height.',
    steps: [
      'Keeping a slight bend in the elbows, sweep the handles out and back in an arc.',
      'Squeeze the shoulder blades together at the end of the range.',
      'Return slowly to the start without letting the weight stack touch down.',
    ],
    technique: ['Keep your chest on the pad and the neck relaxed.', 'Lead with the elbows and keep wrists neutral.', 'Avoid pulling further back than shoulder-level arms.'],
    breathing: 'Exhale as you pull back, inhale as you return.',
    mistakes: ['Setting the handles too low or too high.', 'Using momentum from the torso.', 'Bending the elbows into a row.'],
    safety: ['Adjust the machine before loading it.', 'Stay in a pain-free range of motion.'],
    sets: 3, reps: '12-15', rest: 60,
    related: ['cable-rear-delt-fly', 'reverse-dumbbell-fly', 'face-pull', 'machine-lateral-raise'],
    views: pecDeckViews,
  },
  {
    id: 'face-pull', name: 'Face Pull', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Cable & Rope', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Pull',
    aliases: ['Cable Face Pull', 'Rope Face Pull'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps', 'biceps'] },
    start: 'Set a rope attachment on a pulley at about head height or above. Grip the rope ends with thumbs pointing back toward you, step back until the cable is taut, and stand tall with a slight backward lean.',
    steps: [
      'Pull the rope toward your face, splitting the ends apart as they approach.',
      'Lift your elbows high and wide so your hands end up by your ears, with knuckles facing the ceiling.',
      'Pause briefly with shoulder blades squeezed together, then return slowly with straight arms.',
    ],
    technique: ['Think of pulling the rope apart while pulling it back.', 'Keep elbows at or above hand height.', 'Use a light weight so you can control the movement.'],
    breathing: 'Exhale as you pull, inhale as you extend.',
    mistakes: ['Using too much weight and leaning back to row.', 'Letting the elbows drop below the hands.', 'Pulling to the chest instead of the face.'],
    safety: ['Use a controlled weight to protect the shoulders.', 'Avoid jerking the rope out of your hands.'],
    sets: 3, reps: '12-20', rest: 60,
    related: ['cable-rear-delt-fly', 'reverse-pec-deck-fly', 'band-pull-apart', 'cable-upright-row'],
    views: facePullViews,
  },
  {
    id: 'barbell-upright-row', name: 'Barbell Upright Row', group: 'Shoulders', secondaryGroups: ['Biceps'],
    equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
    aliases: ['Upright Row'],
    muscles: { primary: ['shoulders', 'traps'], secondary: ['biceps', 'forearms', 'upper_back'] },
    start: 'Stand tall holding a barbell with an overhand grip, hands about shoulder width or slightly narrower, with the bar resting against your thighs.',
    steps: [
      'Pull the bar up along your torso, leading with the elbows.',
      'Stop when your upper arms are about parallel to the floor and the bar is near lower chest height.',
      'Lower the bar under control to your thighs.',
    ],
    technique: ['Keep the bar close to the body.', 'Elbows stay above the wrists the whole way.', 'Keep your torso upright and avoid shrugging excessively.'],
    breathing: 'Exhale as you pull, inhale as you lower.',
    mistakes: ['Pulling the bar too high toward the chin.', 'Using a grip that is too narrow and stressing the wrists.', 'Swinging the torso.'],
    safety: ['Use a slightly wider grip if your shoulders feel pinched.', 'Stop the pull at about chest height and do not go into pain.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['cable-upright-row', 'barbell-shrug', 'barbell-front-raise', 'cuban-press'],
    views: bbUprightViews,
  },
  {
    id: 'cable-upright-row', name: 'Cable Upright Row', group: 'Shoulders', secondaryGroups: ['Biceps'],
    equipment: 'Cable & EZ Bar', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
    aliases: ['EZ-Bar Upright Row', 'Low Pulley Upright Row'],
    muscles: { primary: ['shoulders', 'traps'], secondary: ['biceps', 'forearms'] },
    start: 'Attach an EZ bar to a low pulley and stand facing the stack. Hold the bar with a narrow overhand grip on the angled sections, arms extended and the cable under tension.',
    steps: [
      'Pull the bar up close to your body, leading with the elbows.',
      'Stop at about chest height with the elbows slightly above the hands.',
      'Lower slowly back to the start, keeping the cable taut.',
    ],
    technique: ['The cable keeps constant tension, so go slowly on the way down.', 'Keep your torso tall and your shoulders pulled down.', 'The angled EZ bar is easier on the wrists.'],
    breathing: 'Exhale as you pull up, inhale as you lower.',
    mistakes: ['Leaning back to heave the bar up.', 'Pulling too high.', 'Dropping the bar quickly.'],
    safety: ['Stand clear of the cable path.', 'Choose a load that allows full control.'],
    sets: 3, reps: '10-12', rest: 75,
    related: ['barbell-upright-row', 'cable-front-raise', 'face-pull', 'dumbbell-shrug'],
    views: cableUprightViews,
  },
  {
    id: 'dumbbell-shrug', name: 'Dumbbell Shrug', group: 'Shoulders', secondaryGroups: ['Back', 'Forearms'],
    equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Shrug',
    aliases: ['DB Shrug'],
    muscles: { primary: ['traps'], secondary: ['forearms', 'upper_back', 'shoulders'] },
    start: 'Stand tall with a dumbbell in each hand at your sides, palms facing in, arms straight, shoulders relaxed.',
    steps: [
      'Lift your shoulders straight up toward your ears as high as you can.',
      'Hold the top for a one to two second squeeze.',
      'Lower slowly until your shoulders fully relax.',
    ],
    technique: ['Move straight up and down, not in circles.', 'Keep the arms straight and the neck neutral.', 'Use a slow negative for full range.'],
    breathing: 'Exhale as you shrug, inhale as you lower.',
    mistakes: ['Rolling the shoulders.', 'Bending the elbows to help lift.', 'Using too much weight and cutting range short.'],
    safety: ['Use straps if grip limits the set.', 'Avoid jerking the weights.'],
    sets: 3, reps: '10-15', rest: 60,
    related: ['barbell-shrug', 'barbell-upright-row', 'cable-upright-row', 'dumbbell-lateral-raise'],
    views: dbShrugViews,
  },
  {
    id: 'barbell-shrug', name: 'Barbell Shrug', group: 'Shoulders', secondaryGroups: ['Back', 'Forearms'],
    equipment: 'Barbell', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Shrug',
    aliases: ['Standing Barbell Shrug'],
    muscles: { primary: ['traps'], secondary: ['forearms', 'upper_back', 'shoulders'] },
    start: 'Stand holding a barbell in front of your thighs with an overhand grip just outside the hips, arms straight and shoulders relaxed.',
    steps: [
      'Shrug your shoulders straight up as high as possible.',
      'Pause and squeeze at the top.',
      'Lower the bar slowly until the shoulders drop fully.',
    ],
    technique: ['Keep the arms straight and the bar close to your thighs.', 'Do not tilt the head forward.', 'Control both phases.'],
    breathing: 'Exhale as you shrug, inhale as you lower.',
    mistakes: ['Bending the elbows.', 'Rolling the shoulders back.', 'Using momentum from the hips.'],
    safety: ['Use a hook grip or straps if your grip gives out first.', 'Keep the weight in check to protect the neck and back.'],
    sets: 3, reps: '10-15', rest: 75,
    related: ['dumbbell-shrug', 'barbell-upright-row', 'cable-upright-row', 'conventional-deadlift'],
    views: bbShrugViews,
  },
  {
    id: 'pike-push-up', name: 'Pike Push-Up', group: 'Shoulders', secondaryGroups: ['Triceps', 'Chest'],
    equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Push-up',
    aliases: ['Pike Press', 'Shoulder Push-Up'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['chest', 'abs', 'traps'] },
    start: 'Start in a downward-dog position with hands shoulder width apart, hips high, legs nearly straight and head between your arms.',
    steps: [
      'Bend your elbows and lower the top of your head toward the floor between your hands.',
      'Keep your hips high and let the elbows travel back and slightly out.',
      'Press the floor away until your arms are straight again.',
    ],
    technique: ['Keep your hips stacked high throughout.', 'Look at the floor between your hands.', 'Move your hands slightly closer to your feet to increase the shoulder load.'],
    breathing: 'Inhale as you lower, exhale as you press.',
    mistakes: ['Letting the hips drop into a normal push-up.', 'Flaring the elbows wide.', 'Rushing the descent and bouncing off the floor.'],
    safety: ['Use a mat or folded towel under the head.', 'Build up with an incline version if shoulders are not ready.'],
    sets: 3, reps: '6-12', rest: 90,
    related: ['push-up', 'dumbbell-overhead-press', 'plank-shoulder-tap', 'z-press'],
    views: pikeViews,
  },
  {
    id: 'band-pull-apart', name: 'Band Pull-Apart', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Resistance Band', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Pull',
    aliases: ['Resistance Band Pull Apart'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps', 'forearms'] },
    start: 'Stand tall holding a light resistance band in front of your chest at shoulder height, hands shoulder width apart with the arms straight.',
    steps: [
      'Pull the band apart by moving your hands out to the sides.',
      'Squeeze your shoulder blades together until the band touches your chest.',
      'Return slowly to the start, keeping the band under tension.',
    ],
    technique: ['Keep the arms straight but not locked.', 'Keep your ribs down and the neck relaxed.', 'Use a lighter band for higher reps.'],
    breathing: 'Exhale as you pull apart, inhale as you return.',
    mistakes: ['Shrugging the shoulders.', 'Arching the lower back.', 'Using a band that is too heavy so reps get short.'],
    safety: ['Check the band for nicks and cracks before use.', 'Hold the band securely so it does not snap back.'],
    sets: 3, reps: '15-25', rest: 45,
    related: ['face-pull', 'reverse-dumbbell-fly', 'cable-rear-delt-fly', 'dumbbell-y-raise'],
    views: bandViews,
  },
  {
    id: 'cuban-press', name: 'Cuban Press', group: 'Shoulders', secondaryGroups: ['Back', 'Triceps'],
    equipment: 'Dumbbell', difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Press',
    aliases: ['Cuban Rotation Press'],
    muscles: { primary: ['shoulders'], secondary: ['upper_back', 'traps', 'triceps'] },
    start: 'Stand holding light dumbbells in front of your thighs with an overhand grip, feet hip-width, torso tall.',
    steps: [
      'Perform an upright row, pulling the dumbbells up with the elbows leading until they reach about shoulder height.',
      'Keeping the upper arms in place, rotate your forearms upward until the dumbbells are beside your head.',
      'Press the dumbbells overhead to full extension.',
      'Reverse the sequence back down to the start.',
    ],
    technique: ['Use light weights; the rotator cuff does much of the work.', 'Keep your upper arms still during the rotation.', 'Move slowly through each phase.'],
    breathing: 'Exhale as you press, inhale as you lower and reset.',
    mistakes: ['Using heavy dumbbells and swinging them up.', 'Dropping the elbows during the rotation.', 'Skipping the upright row phase.'],
    safety: ['Start with very light weights.', 'Stop if you feel pinching in the front of the shoulder.'],
    sets: 3, reps: '8-12', rest: 75,
    related: ['arnold-press', 'barbell-upright-row', 'dumbbell-overhead-press', 'face-pull'],
    views: cubanViews,
  },
  {
    id: 'dumbbell-y-raise', name: 'Incline Dumbbell Y-Raise', group: 'Shoulders', secondaryGroups: ['Back'],
    equipment: 'Dumbbell & Incline Bench', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Raise',
    aliases: ['Y Raise', 'Prone Incline Y-Raise'],
    muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps'] },
    start: 'Set an incline bench to about 45 degrees and lie face down with your chest supported against the pad, feet on the floor behind you. Let the dumbbells hang straight down with thumbs pointing forward.',
    steps: [
      'Raise both arms forward and out in a Y shape, with thumbs pointing up.',
      'Stop when your arms are in line with your torso or slightly above.',
      'Lower slowly back to the hanging position.',
    ],
    technique: ['Keep your head neutral and chest pressed into the pad.', 'Keep the elbows nearly straight.', 'Squeeze the shoulder blades down and back at the top.'],
    breathing: 'Exhale as you raise, inhale as you lower.',
    mistakes: ['Using momentum from the torso.', 'Using weights that are too heavy.', 'Shrugging toward the ears.'],
    safety: ['Use very light dumbbells.', 'Keep the neck relaxed; do not look up.'],
    sets: 3, reps: '10-15', rest: 60,
    related: ['reverse-dumbbell-fly', 'face-pull', 'band-pull-apart', 'cuban-press'],
    views: yRaiseViews,
  },
  {
    id: 'z-press', name: 'Z Press', group: 'Shoulders', secondaryGroups: ['Triceps', 'Abs & Core'],
    equipment: 'Barbell', difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Seated Floor Press', 'Floor Overhead Press'],
    muscles: { primary: ['shoulders', 'triceps'], secondary: ['abs', 'traps', 'chest', 'lower_back'] },
    start: 'Sit on the floor with legs extended in front of you, feet slightly apart, in front of a barbell set on low rack pins. Hold the bar at your collarbone with a grip just wider than shoulders and sit tall.',
    steps: [
      'Brace your core and squeeze your glutes to hold a tall torso.',
      'Press the bar straight up, moving your head slightly back to let it pass.',
      'Lock out overhead with the bar stacked over your shoulders.',
      'Lower the bar to the collarbone under control.',
    ],
    technique: ['No back support means every rep reveals any lean.', 'Keep the ribs down.', 'Use a much lighter weight than a standing press.'],
    breathing: 'Inhale and brace before pressing, exhale at lockout.',
    mistakes: ['Leaning back to finish the rep.', 'Rounding the lower back when seated.', 'Using too much weight.'],
    safety: ['Set rack pins low enough to re-rack safely.', 'Work in a rack and use a lighter load until your balance improves.'],
    sets: 3, reps: '5-8', rest: 120,
    related: ['barbell-overhead-press', 'seated-barbell-shoulder-press', 'push-press', 'pike-push-up'],
    views: zPressViews,
  },
];

export default LIB;
