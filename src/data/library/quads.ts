import type { LibraryExercise } from './builder.ts';
import { renderViews, seg, bodyFrame, ANKLE_H, type Frame, type V3, type SceneSeg, type LegSpec, type ArmSpec } from '../rig/rig.ts';

// ---------------------------------------------------------------- helpers
const D = Math.PI / 180;
const sn = (d: number) => Math.sin(d * D);
const cs = (d: number) => Math.cos(d * D);
type Sd = -1 | 1;
const SD: Sd[] = [-1, 1];
const A = ANKLE_H;
type Views = { front: ReturnType<typeof renderViews>['front']; side: ReturnType<typeof renderViews>['side'] };
type Ph = Frame['phase'];

/** World point relative to the torso: neck + fwd*a + up*b + lat*c (c>0 = athlete's right side, +x). */
function pt(f: Frame, a: number, b: number, c: number): V3 {
  const g = bodyFrame(f);
  return [g.neck[0] + g.fwd[0] * a + g.up[0] * b + g.lat[0] * c, g.neck[1] + g.fwd[1] * a + g.up[1] * b + g.lat[1] * c, g.neck[2] + g.fwd[2] * a + g.up[2] * b + g.lat[2] * c];
}
const shoulder = (f: Frame, s: Sd): V3 => (s < 0 ? bodyFrame(f).shoulderL : bodyFrame(f).shoulderR);
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
void sub3;

/** Filled rectangle scenery built from stacked diagonal segs: shows as a block in BOTH views (x extent in front, z extent in side). */
function fill(x0: number, x1: number, za: number, zb: number, y0: number, y1: number, w = 8): SceneSeg[] {
  const n = Math.max(1, Math.round((y1 - y0) / (w * 0.85)));
  const out: SceneSeg[] = [];
  for (let i = 0; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    out.push(seg([x0, y, za], [x1, y, zb], w));
  }
  return out;
}
/** A flat plate in the y-z plane (a line in the side view) that is x0..x1 wide in the front view. */
function plate(cy: number, cz: number, dy: number, dz: number, half: number, x0: number, x1: number, w = 7, color = '#56615A'): SceneSeg[] {
  const out: SceneSeg[] = [];
  const n = Math.round((half * 2) / (w * 0.8));
  for (let i = 0; i <= n; i++) {
    const t = -half + (2 * half * i) / n;
    out.push(seg([x0, cy + dy * t, cz + dz * t], [x1, cy + dy * t, cz + dz * t], w, color));
  }
  return out;
}
/** Flat pad/bench seen as a block in both views plus legs. */
function padBench(zA: number, zB: number, top: number, halfW = 17): SceneSeg[] {
  return [
    seg([-halfW, top - 5, zA], [halfW, top - 5, zB], 10),
    seg([-halfW, top - 5, zB], [halfW, top - 5, zA], 10),
    seg([-halfW + 3, 0, zA + 4], [-halfW + 3, top - 8, zA + 4], 5),
    seg([halfW - 3, 0, zA + 4], [halfW - 3, top - 8, zA + 4], 5),
    seg([-halfW + 3, 0, zB - 4], [-halfW + 3, top - 8, zB - 4], 5),
    seg([halfW - 3, 0, zB - 4], [halfW - 3, top - 8, zB - 4], 5),
  ];
}
const box = (zA: number, zB: number, top: number, halfW = 22) => fill(-halfW, halfW, zA, zB, 4, top - 4, 9);
/** wall as a backdrop, visible in both views */
const wall = (z: number): SceneSeg[] => fill(-52, 52, z, z, 4, 176, 8);

const mirrorPole = (x: number, y: number, z: number) => (s: Sd): V3 => [s * x, y, z];

// ---------- arm loads (return a function frame -> frame) ----------
type Load = (f: Frame, bot: boolean) => Frame;
const none: Load = (f) => f;
const withArms = (f: Frame, w: (s: Sd) => V3, p: (s: Sd) => V3, prop?: Frame['prop']): Frame => ({
  ...f,
  armL: { wrist: w(-1), pole: p(-1) },
  armR: { wrist: w(1), pole: p(1) },
  ...(prop ? { prop } : {}),
});
const barLoad = (a: number, b: number, grip: number, pole: (s: Sd) => V3): Load => (f) => withArms(f, (s) => pt(f, a, b, s * grip), pole, 'barbell');
const hang = (dx = 4, dz = 2, dropLen = 58, prop?: Frame['prop']): Load => (f) =>
  withArms(f, (s) => { const p = shoulder(f, s); return [p[0] + s * dx, p[1] - dropLen, p[2] + dz]; }, (s) => [s * 0.3, -0.1, -1], prop);
const chestHold = (prop: Frame['prop'] = 'dumbbell', fwdOff = 12, down = 22): Load => (f) =>
  withArms(f, (s) => pt(f, fwdOff, -down, s * 5), (s) => [s * 0.6, -1, 0.3], prop);
const handsOnHips: Load = (f) => withArms(f, (s) => { const p = pt(f, 0, -58, s * 22); return p; }, (s) => [s * 1, -0.2, -0.6]);
const armsFwd = (sh = 0): Load => (f) => withArms(f, (s) => { const p = shoulder(f, s); return [p[0] + s * 1, p[1] + sh, p[2] + 58]; }, (s) => [s * 0.2, 1, 0]);

// ---------- squat family ----------
interface SqCfg {
  w: number; // half stance
  ay?: number; az?: number;
  top?: { y?: number; z?: number; pitch?: number };
  bot: { y: number; z: number; pitch: number };
  ko?: number; // knee-out pole factor
  load: Load;
  scene?: SceneSeg[];
  labels?: [string, string];
  phases?: [Ph, Ph];
  tilt?: number; fs?: number; ss?: number;
  extraBot?: Frame[]; // not used
}
function sqFrames(c: SqCfg): Frame[] {
  const ay = c.ay ?? A, az = c.az ?? 0, ko = c.ko ?? 0.25 + (c.w - 16) / 45;
  const mk = (y: number, z: number, pitch: number, label: string, phase: Ph, bot: boolean): Frame => {
    const f: Frame = {
      label, phase, hip: [0, y, z], pitch,
      legL: { ankle: [-c.w, ay, az], pole: [-ko, 0, 1] },
      legR: { ankle: [c.w, ay, az], pole: [ko, 0, 1] },
      ...(c.scene ? { scene: c.scene } : {}),
    };
    return c.load(f, bot);
  };
  const t = c.top ?? {};
  const [l0, l1] = c.labels ?? ['Standing Tall', 'Bottom Position'];
  const [p0, p1] = c.phases ?? ['Setup', 'Eccentric'];
  return [mk(t.y ?? 85, t.z ?? 0, t.pitch ?? 0, l0, p0, false), mk(c.bot.y, c.bot.z, c.bot.pitch, l1, p1, true)];
}
const sqViews = (c: SqCfg): Views => renderViews(sqFrames(c), { frontTilt: c.tilt ?? 0, frontShift: c.fs ?? 0, sideShift: c.ss ?? 0 });

// ---------- generic helpers for legs ----------
const stand = (w = 16, z = 0) => ({ legL: { ankle: [-w, A, z] as V3, pole: [-0.25, 0, 1] as V3 }, legR: { ankle: [w, A, z] as V3, pole: [0.25, 0, 1] as V3 } });

export const V: Record<string, Views> = {};

const LIB: LibraryExercise[] = [];
// ---------------------------------------------------------------- squats
V['front-squat'] = sqViews({
  w: 17, bot: { y: 44, z: -12, pitch: 24 },
  load: barLoad(11, -3, 21, (s) => [s * 0.15, 0.55, 1]),
  labels: ['Bar Racked, Elbows High', 'Thighs Parallel, Chest Up'], fs: 0, ss: 8,
});

V['smith-machine-squat'] = sqViews({
  w: 17, az: 14, bot: { y: 44, z: -24, pitch: 20 },
  load: barLoad(-9, -4, 22, (s) => [s * 0.3, -1, -0.3]),
  scene: [
    seg([-52, 0, -9], [-52, 186, -9], 6), seg([52, 0, -9], [52, 186, -9], 6),
    seg([-52, 186, -9], [52, 186, -9], 6),
    seg([-52, 30, -9], [-40, 30, -9], 8), seg([52, 30, -9], [40, 30, -9], 8),
  ],
  labels: ['Unrack, Feet Slightly Forward', 'Parallel, Shins Near Vertical'], ss: 6,
});

V['box-squat'] = sqViews({
  w: 22, az: 4, ko: 0.55, bot: { y: 46, z: -26, pitch: 42 },
  load: barLoad(-10, -8, 24, (s) => [s * 0.3, -1, -0.5]),
  scene: box(-48, -8, 40, 20),
  labels: ['Standing, Box Behind', 'Seated Back On Box'], phases: ['Setup', 'Pause'], ss: 14,
});

V['zercher-squat'] = sqFrames0();
function sqFrames0(): Views {
  const load: Load = (f) => {
    const wr = (s: Sd) => pt(f, 20, -26, s * 9);
    return { ...withArms(f, wr, (s) => [s * 0.2, -1, 0.5], 'barbell'), propA: pt(f, 14, -38, -24), propB: pt(f, 14, -38, 24) };
  };
  return sqViews({ w: 18, bot: { y: 44, z: -14, pitch: 22 }, load, labels: ['Bar In Elbow Crooks', 'Thighs Parallel, Torso Tall'], ss: 6 });
}

V['dumbbell-squat'] = sqViews({
  w: 17, bot: { y: 44, z: -16, pitch: 34 }, load: hang(5, 2, 58, 'dumbbell'),
  labels: ['Dumbbells At Sides', 'Thighs Parallel'], ss: 8,
});

V['heel-elevated-goblet-squat'] = sqViews({
  w: 15, ay: A + 6, bot: { y: 44, z: -9, pitch: 14 }, ko: 0.3, load: chestHold('dumbbell'),
  scene: [seg([-22, 3, -10], [22, 3, 3], 6)],
  labels: ['Heels On Plates', 'Deep, Torso Upright'], ss: 8,
});

V['dumbbell-sumo-squat'] = sqViews({
  w: 30, ko: 0.65, bot: { y: 47, z: -5, pitch: 14 }, load: hang(-14, 4, 58, 'dumbbell'),
  labels: ['Wide Stance, Dumbbell Hanging', 'Thighs Parallel, Chest Tall'], ss: 8,
});

V['sumo-goblet-squat'] = sqViews({
  w: 31, ko: 0.7, bot: { y: 46, z: -4, pitch: 12 }, load: chestHold('dumbbell'),
  labels: ['Wide Stance, Held At Chest', 'Knees Out, Deep'], ss: 8,
});
// ---------------------------------------------------------------- lunges & single-leg
interface LgCfg {
  top: Frame; // frame fields for the top position (hip, pitch, legs)
  bot: Frame;
  load: Load; scene?: SceneSeg[]; tilt?: number; fs?: number; ss?: number;
}
const lgViews = (c: LgCfg): Views => {
  const fr = [c.top, c.bot].map((f, i) => c.load({ ...f, ...(c.scene ? { scene: c.scene } : {}) }, i === 1));
  return renderViews(fr, { frontTilt: c.tilt ?? 0.1, frontShift: c.fs ?? 0, sideShift: c.ss ?? 0 });
};
const F = (label: string, phase: Ph, hip: V3, pitch: number, legL: LegSpec, legR: LegSpec): Frame => ({ label, phase, hip, pitch, legL, legR });

V['forward-lunge'] = lgViews({
  top: F('Standing, Feet Together', 'Setup', [0, 85, 0], 0, { ankle: [-11, A, 0], pole: [-0.2, 0, 1] }, { ankle: [11, A, 0], pole: [0.2, 0, 1] }),
  bot: F('Front Thigh Parallel, Rear Knee Low', 'Eccentric', [0, 47, 0], 6, { ankle: [-11, 14, -46], pole: [0, -1, 0] }, { ankle: [11, A, 40], pole: [0.15, 0, 1] }),
  load: handsOnHips, ss: -6,
});

V['reverse-lunge'] = lgViews({
  top: F('Standing Tall', 'Setup', [0, 85, 22], 0, { ankle: [-11, A, 22], pole: [-0.2, 0, 1] }, { ankle: [11, A, 22], pole: [0.2, 0, 1] }),
  bot: F('Rear Knee Hovering, Shin Vertical', 'Eccentric', [0, 47, -18], 8, { ankle: [-11, 14, -64], pole: [0, -1, 0] }, { ankle: [11, A, 22], pole: [0.15, 0, 1] }),
  load: hang(4, 2, 58, 'dumbbell'), ss: -8,
});

V['walking-lunge'] = lgViews({
  top: F('Drive Up, Rear Leg Swings Through', 'Concentric', [0, 80, 0], 3, { ankle: [-11, 24, 18], pole: [0, 0.4, 1] }, { ankle: [11, A, 2], pole: [0.15, 0, 1] }),
  bot: F('Lunge Bottom', 'Eccentric', [0, 47, 0], 6, { ankle: [-11, 14, -46], pole: [0, -1, 0] }, { ankle: [11, A, 40], pole: [0.15, 0, 1] }),
  load: hang(4, 2, 58, 'dumbbell'), ss: -6,
});

{
  const bench = padBench(-72, -34, 40, 16);
  V['bulgarian-split-squat'] = lgViews({
    top: F('Rear Foot On Bench, Tall', 'Setup', [0, 76, 4], 4, { ankle: [-11, 44, -52], pole: [0, -1, 0] }, { ankle: [11, A, 38], pole: [0.15, 0, 1] }),
    bot: F('Front Thigh Parallel', 'Eccentric', [0, 47, 2], 12, { ankle: [-11, 44, -52], pole: [0, -1, 0] }, { ankle: [11, A, 38], pole: [0.15, 0, 1] }),
    load: hang(4, 2, 58, 'dumbbell'), scene: bench, ss: -2,
  });
}

{
  const stepBox = box(16, 58, 26, 22);
  V['dumbbell-step-up'] = lgViews({
    top: F('Stand Tall On Box', 'Concentric', [0, 104, 36], 0, { ankle: [-11, 34, 40], pole: [0, 0.3, 1] }, { ankle: [11, 28, 38], pole: [0.1, 0, 1] }),
    bot: F('Lead Foot On Box, Body Low', 'Eccentric', [0, 80, 8], 6, { ankle: [-11, A, 6], pole: [-0.1, 0, 1] }, { ankle: [11, 28, 38], pole: [0.1, 0, 1] }),
    load: hang(4, 2, 58, 'dumbbell'), scene: stepBox, ss: -22,
  });
  const sideBox = fill(10, 58, -22, 22, 4, 22, 9);
  V['lateral-step-up'] = lgViews({
    top: F('Stand Tall On Box', 'Concentric', [20, 104, 0], 0, { ankle: [8, 34, 0], pole: [-0.2, 0.2, 1] }, { ankle: [32, 28, 0], pole: [0.2, 0, 1] }),
    bot: F('Near Foot On Box, Body Low', 'Eccentric', [6, 84, 0], 0, { ankle: [-12, A, 0], pole: [-0.2, 0, 1] }, { ankle: [32, 28, 0], pole: [0.2, 0, 1] }),
    load: hang(2, 0, 58, 'dumbbell'), scene: sideBox, tilt: 0, fs: -8,
  });
}

V['lateral-lunge'] = lgViews({
  top: F('Standing, Feet Together', 'Setup', [0, 85, 0], 0, { ankle: [-12, A, 0], pole: [-0.2, 0, 1] }, { ankle: [12, A, 0], pole: [0.2, 0, 1] }),
  bot: F('Sit Back Over Working Leg', 'Eccentric', [20, 54, 0], 26, { ankle: [-48, A, 0], pole: [0, 0.2, 1] }, { ankle: [40, A, 0], pole: [0.35, 0, 1] }),
  load: chestHold('dumbbell'), tilt: 0, fs: -2,
});

V['curtsy-lunge'] = lgViews({
  top: F('Standing, Feet Together', 'Setup', [0, 85, 0], 0, { ankle: [-11, A, 0], pole: [-0.2, 0, 1] }, { ankle: [11, A, 0], pole: [0.2, 0, 1] }),
  bot: F('Rear Leg Crossed Behind', 'Eccentric', [-4, 52, -2], 12, { ankle: [-8, A, 20], pole: [-0.3, 0, 1] }, { ankle: [-28, 12, -34], pole: [0, -1, 0.1] }),
  load: chestHold('dumbbell'), tilt: 0.12, fs: 6,
});

// ---- pistol family
const pistolLegs = (bot: boolean) => ({
  legR: { ankle: [10, A, 0] as V3, pole: [0.2, 0, 1] as V3 },
  legL: bot ? { ankle: [-14, 36, 66] as V3, pole: [0, 1, 0] as V3 } : { ankle: [-14, 62, 70] as V3, pole: [0, 1, 0] as V3 },
});
const pistolFrame = (label: string, phase: Ph, bot: boolean, assisted: boolean): Frame => {
  const f: Frame = { label, phase, hip: bot ? [-2, 27, -14] : [-2, 85, 0], pitch: bot ? (assisted ? 40 : 48) : 0, ...pistolLegs(bot) };
  if (assisted) return { ...withArms(f, (s) => [s * 6, 104, 44], () => [0, -1, 0]), scene: [seg([0, 0, 44], [0, 188, 44], 8)] };
  return withArms(f, (s) => { const p = shoulder(f, s); return [p[0], p[1] + 2, p[2] + 58]; }, (s) => [s * 0.2, 1, 0]);
};
V['pistol-squat'] = renderViews([pistolFrame('Standing On One Leg', 'Setup', false, false), pistolFrame('Full Depth, Free Leg Forward', 'Eccentric', true, false)], { frontTilt: 0.15, sideShift: -24 });
V['assisted-pistol-squat'] = renderViews([pistolFrame('One Leg, Hands On Post', 'Setup', false, true), pistolFrame('Deep, Post Supports Balance', 'Eccentric', true, true)], { frontTilt: 0.15, sideShift: -26 });

// ---- sissy squat
{
  const post = [seg([0, 0, 28], [0, 184, 28], 7)];
  const grip = (f: Frame) => ({ ...withArms(f, (s) => [s * 6, 102, 28], () => [0, -1, 0]), scene: post });
  V['sissy-squat'] = renderViews([
    grip({ label: 'Tall, One Hand On Post', phase: 'Setup', hip: [0, 85, 0], pitch: 0, ...stand(16, 0) }),
    grip({ label: 'Knees Forward, Body Leaning Back', phase: 'Eccentric', hip: [0, 68, 12], pitch: -36, legL: { ankle: [-16, 14, 0], pole: [-0.2, 0, 1] }, legR: { ankle: [16, 14, 0], pole: [0.2, 0, 1] } }),
  ], { frontTilt: 0.2, sideShift: -6 });
}

// ---- isometric / plyo
{
  const w = wall(-11);
  const hangF = (f: Frame) => hang(6, 0, 58)(f, false);
  V['wall-sit'] = renderViews([
    { ...hangF({ label: 'Back Flat On Wall, Feet Walked Out', phase: 'Setup', hip: [0, 80, 0], pitch: 0, ...stand(16, 30), scene: w }) },
    { ...withArms({ label: 'Thighs Parallel, Hold', phase: 'Pause', hip: [0, 44, 0], pitch: 0, ...stand(16, 42), scene: w }, (s) => [s * 15, 50, 22], (s) => [s * 0.3, 1, -0.2]) },
  ], { frontTilt: 0.1, sideShift: -14 });

  const jf = (label: string, phase: Ph, air: boolean): Frame => {
    const f: Frame = air
      ? { label, phase, hip: [0, 100, 0], pitch: 0, legL: { ankle: [-14, 18, -4], pole: [-0.2, 0, 1] }, legR: { ankle: [14, 18, -4], pole: [0.2, 0, 1] } }
      : { label, phase, hip: [0, 52, -14], pitch: 30, ...stand(17, 0) };
    return withArms(f, (s) => { const p = shoulder(f, s); return air ? [s * 24, p[1] + 38, p[2] + 30] : [s * 18, p[1] - 34, p[2] - 30]; }, (s) => air ? [s * 0.5, 0, -0.3] : [s * 0.3, -0.4, -1]);
  };
  V['jump-squat'] = renderViews([jf('Loaded Crouch, Arms Back', 'Eccentric', false), jf('Airborne, Legs Extended', 'Concentric', true)], { frontTilt: 0, sideShift: 4 });
}
// ---------------------------------------------------------------- extra variants
V['cyclist-squat'] = sqViews({
  w: 9, ay: A + 8, ko: 0.05, bot: { y: 46, z: -2, pitch: 6 }, load: armsFwd(0),
  scene: [seg([-18, 5, -12], [18, 5, 8], 8)],
  labels: ['Narrow Stance, Heels Raised', 'Knees Far Forward, Torso Upright'], ss: 8,
});
V['dumbbell-front-squat'] = sqViews({
  w: 17, bot: { y: 44, z: -12, pitch: 24 },
  load: (f) => withArms(f, (s) => pt(f, 9, -6, s * 15), (s) => [s * 0.1, 0.3, 1], 'dumbbell'),
  labels: ['Dumbbells On Front Shoulders', 'Thighs Parallel, Elbows Up'], ss: 8,
});
V['goblet-reverse-lunge'] = lgViews({
  top: F('Standing Tall', 'Setup', [0, 85, 22], 0, { ankle: [-11, A, 22], pole: [-0.2, 0, 1] }, { ankle: [11, A, 22], pole: [0.2, 0, 1] }),
  bot: F('Rear Knee Hovering, Shin Vertical', 'Eccentric', [0, 47, -18], 8, { ankle: [-11, 14, -64], pole: [0, -1, 0] }, { ankle: [11, A, 22], pole: [0.15, 0, 1] }),
  load: chestHold('dumbbell'), ss: -8,
});
// ---------------------------------------------------------------- machines
const SEATED_HIP: V3 = [0, 46, 0];
/** seat + backrest + handles for the upright seated leg machines */
function seatedMachine(f: Frame): SceneSeg[] {
  const b0 = pt(f, -11, -60, 0), b1 = pt(f, -11, 26, 0);
  return [
    seg([-17, 38, -14], [17, 38, 34], 12), seg([-17, 38, 34], [17, 38, -14], 12),
    seg([0, 0, 8], [0, 34, 8], 14),
    seg([0, 0, -30], [0, 4, 30], 6),
    seg(b0, b1, 32),
    seg([0, 0, b0[2] - 4], [0, b0[1], b0[2]], 8),
  ];
}
const seatHands = (f: Frame): Frame => withArms(f, (s) => [s * 22, 54, 14], (s) => [s * 0.6, -1, -0.2]);

function legExt(label0: string, label1: string, single: boolean): Views {
  const mk = (label: string, phase: Ph, up: boolean): Frame => {
    const base: Frame = { label, phase, hip: SEATED_HIP, pitch: -8 };
    const down = (s: Sd): V3 => [s * 11, 12, 40];
    const ext = (s: Sd): V3 => [s * 11, 48, 80];
    const tgt = (s: Sd): V3 => (up && (!single || s === 1) ? ext(s) : down(s));
    const f: Frame = { ...base, legL: { ankle: tgt(-1), pole: [0, 1, 0] }, legR: { ankle: tgt(1), pole: [0, 1, 0] } };
    const sc = seatedMachine(f);
    for (const s of SD) {
      const a = tgt(s);
      sc.push(seg([s * 14, a[1] + 1, a[2] + 5], [s * 4, a[1] + 1, a[2] + 5], 10));
      sc.push(seg([s * 24, 42, 34], [s * 14, a[1] + 1, a[2] + 5], 4));
    }
    return seatHands({ ...f, scene: sc });
  };
  return renderViews([mk(label0, 'Setup', false), mk(label1, 'Concentric', true)], { frontTilt: 0.25, sideShift: -24 });
}
V['leg-extension'] = legExt('Knees Bent 90°, Pad On Shins', 'Legs Extended, Quads Squeezed', false);
V['single-leg-leg-extension'] = legExt('One Pad Loaded, Knee Bent', 'Working Leg Extended', true);

// ---- leg press (45° sled)
const DIR: [number, number] = [0.707, 0.707]; // (y, z) along the rails
function legPress(w: number, kx: number, single: boolean, labels: [string, string]): Views {
  const H: V3 = [0, 26, -6];
  const E: [number, number] = [76, 54];
  const mk = (label: string, phase: Ph, bottom: boolean): Frame => {
    const s0 = bottom ? 22 : 0;
    const ay = E[0] - DIR[0] * s0, az = E[1] - DIR[1] * s0;
    const f0: Frame = { label, phase, hip: H, pitch: -50 };
    const lx = (s: Sd) => (single ? (s === 1 ? 8 : -30) : s * w);
    const legFor = (s: Sd): LegSpec => (single && s === -1 ? { ankle: [-30, 52, 12], pole: [-0.8, 0.5, -0.4] } : { ankle: [lx(s), ay, az], pole: [s * kx, 0.7, -0.7] });
    const f: Frame = { ...f0, legL: legFor(-1), legR: legFor(1) };
    const C: [number, number] = [ay + 8 * DIR[0], az + 8 * DIR[1]];
    const R0: [number, number] = [H[1] - 13, H[2] + 13];
    const t = (C[0] - R0[0]) * DIR[0] + (C[1] - R0[1]) * DIR[1];
    const onRail: [number, number] = [R0[0] + DIR[0] * t, R0[1] + DIR[1] * t];
    const sc: SceneSeg[] = [
      ...plate(C[0], C[1], DIR[0] * -1 * -1, -DIR[1], 28, -34, 34, 7).map((g) => g),
      seg([-40, R0[0], R0[1]], [-40, R0[0] + DIR[0] * 112, R0[1] + DIR[1] * 112], 6),
      seg([40, R0[0], R0[1]], [40, R0[0] + DIR[0] * 112, R0[1] + DIR[1] * 112], 6),
      seg([-40, R0[0], R0[1]], [-40, 0, R0[1]], 6), seg([40, R0[0], R0[1]], [40, 0, R0[1]], 6),
      seg([-40, R0[0] + DIR[0] * 112, R0[1] + DIR[1] * 112], [-40, 0, R0[1] + DIR[1] * 112], 6),
      seg([40, R0[0] + DIR[0] * 112, R0[1] + DIR[1] * 112], [40, 0, R0[1] + DIR[1] * 112], 6),
      seg([-40, onRail[0], onRail[1]], [-34, C[0], C[1]], 8), seg([40, onRail[0], onRail[1]], [34, C[0], C[1]], 8),
      // seat + backrest
      seg(pt(f, -11, -60, 0), pt(f, -11, 26, 0), 30),
      seg([-15, H[1] - 10, H[2] - 14], [15, H[1] - 10, H[2] + 20], 10), seg([-15, H[1] - 10, H[2] + 20], [15, H[1] - 10, H[2] - 14], 10),
      seg([0, 0, H[2] - 30], [0, H[1] - 12, H[2] - 12], 7),
      seg([0, 0, H[2] + 4], [0, H[1] - 12, H[2] + 4], 7),
    ];
    return withArms({ ...f, scene: sc }, (s) => [s * 22, H[1] + 14, H[2] + 8], (s) => [s * 0.5, -1, 0]);
  };
  return renderViews([mk(labels[0], 'Setup', false), mk(labels[1], 'Eccentric', true)], { frontTilt: 0.5, frontShift: 0, sideShift: -8 });
}
V['leg-press'] = legPress(16, 0.2, false, ['Legs Extended, Knees Soft', 'Knees ~90°, Hips Down']);
V['wide-stance-leg-press'] = legPress(29, 0.75, false, ['Wide Stance, Toes Out', 'Knees Track Over Toes']);
V['narrow-stance-leg-press'] = legPress(8, 0.0, false, ['Feet Close, Low On Plate', 'Knees Forward, Heels Down']);
V['single-leg-leg-press'] = legPress(10, 0.1, true, ['One Foot Centered, Leg Long', 'Knee Bent To ~90°']);

// ---- hack squat (machine)
function hackSquat(): Views {
  const pitch = -22;
  const u: [number, number] = [cs(22), -sn(22)], fw: [number, number] = [sn(22), cs(22)]; // (y,z)
  const top: [number, number] = [78, 0];
  const padA: V3 = [0, top[0] + u[0] * -62 - fw[0] * 11, top[1] + u[1] * -62 - fw[1] * 11];
  const padB: V3 = [0, top[0] + u[0] * 105 - fw[0] * 11, top[1] + u[1] * 105 - fw[1] * 11];
  const mk = (label: string, phase: Ph, bottom: boolean): Frame => {
    const hip: V3 = bottom ? [0, top[0] - u[0] * 30, top[1] - u[1] * 30] : [0, top[0], top[1]];
    const f: Frame = { label, phase, hip, pitch, legL: { ankle: [-16, 8, 34], pole: [-0.25, 0, 1] }, legR: { ankle: [16, 8, 34], pole: [0.25, 0, 1] } };
    const sc: SceneSeg[] = [
      seg(padA, padB, 30), seg(padB, [0, 0, padB[2] - 40], 7), seg([0, 0, padB[2] - 40], [0, 0, padA[2]], 6),
      ...plate(6.5, 34, 0.2, 0.98, 28, -32, 32, 6),
      seg(pt(f, -6, -1, -22), pt(f, -6, -1, 22), 14),
    ];
    return withArms({ ...f, scene: sc }, (s) => { const p = shoulder(f, s); return [p[0] + s * 8, p[1] - 52, p[2] + 6]; }, (s) => [s * 0.4, -0.2, -1]);
  };
  return renderViews([mk('Back On Pad, Legs Near Straight', 'Setup', false), mk('Thighs Past Parallel, Knees Forward', 'Eccentric', true)], { frontTilt: 0.3, sideShift: -8 });
}
V['hack-squat'] = hackSquat();

V['barbell-hack-squat'] = sqViews({
  w: 17, az: 10, bot: { y: 42, z: -24, pitch: 30 }, top: { y: 84, z: 0, pitch: 0 },
  load: hang(2, -6, 58, 'barbell'),
  labels: ['Bar Held Behind Legs', 'Deep Squat, Chest Up'], ss: 8,
});

// ---- hip abductor / adductor machines
function hipMachine(open: boolean, labels: [string, string]): Views {
  const mk = (label: string, phase: Ph, a: number): Frame => {
    const hip: V3 = [0, 44, 0];
    const leg = (s: Sd): LegSpec => ({ flex: 90, abd: a, knee: 90, kneeHint: [0, -1, 0] });
    const f: Frame = { label, phase, hip, pitch: -8, legL: leg(-1), legR: leg(1) };
    const sc = seatedMachine(f);
    for (const s of SD) {
      const padX = open ? 12 + 26 * sn(a) + 9 : 12 + 26 * sn(a) - 9;
      const z = 26 * cs(a);
      sc.push(seg([s * padX, 30, z], [s * padX, 58, z], 9));
      sc.push(seg([s * padX, 30, z], [s * (padX + (open ? 10 : -4)), 14, 6], 4));
    }
    return seatHands({ ...f, scene: sc });
  };
  const [a0, a1] = open ? [8, 38] : [38, 8];
  return renderViews([mk(labels[0], 'Setup', a0), mk(labels[1], 'Concentric', a1)], { frontTilt: 0.3, sideShift: -20 });
}
V['hip-abductor-machine'] = hipMachine(true, ['Knees Together, Pads Outside Thighs', 'Knees Pressed Wide']);
V['hip-adductor-machine'] = hipMachine(false, ['Legs Open, Pads Inside Thighs', 'Thighs Squeezed Together']);

// ---- cable hip abduction / adduction
function cableHip(abduct: boolean): Views {
  const tx = abduct ? -62 : 62; // tower side
  const mk = (label: string, phase: Ph, out: boolean): Frame => {
    const hipJ: V3 = [12, 85, 0];
    let legR: LegSpec; let ankleR: V3;
    if (abduct) {
      const a = out ? 34 : 4;
      legR = { flex: 0, abd: a, knee: 0 };
      ankleR = [hipJ[0] + 84 * sn(a), hipJ[1] - 84 * cs(a), 0];
    } else {
      ankleR = out ? [38, 22, 0] : [-18, 8, 12];
      legR = { ankle: ankleR, pole: [0, 0, 1] };
      if (!out) ankleR = [-16, 6, 12];
    }
    const f: Frame = { label, phase, hip: [0, 85, 0], pitch: 0, legL: { ankle: [-11, A, 0], pole: [-0.2, 0, 1] }, legR };
    const pulley: V3 = [tx, 24, 0];
    const sc: SceneSeg[] = [seg([tx, 0, 0], [tx, 150, 0], 6), seg([tx - 6, 24, 0], [tx + 6, 24, 0], 8), seg(pulley, [ankleR[0], ankleR[1] + 2, ankleR[2]], 1.6, '#7C867F'), seg([ankleR[0] - 5, ankleR[1] + 2, ankleR[2]], [ankleR[0] + 5, ankleR[1] + 2, ankleR[2]], 7)];
    const gripSide: Sd = abduct ? -1 : 1;
    const hipSide: Sd = (gripSide * -1) as Sd;
    return {
      ...f, scene: sc,
      ...(gripSide < 0
        ? { armL: { wrist: [tx + 6, 104, 4] as V3, pole: [0, -1, 0] as V3 }, armR: { wrist: pt(f, 0, -58, 22), pole: [1, -0.2, -0.6] as V3 } }
        : { armR: { wrist: [tx - 6, 104, 4] as V3, pole: [0, -1, 0] as V3 }, armL: { wrist: pt(f, 0, -58, -22), pole: [-1, -0.2, -0.6] as V3 } }),
    } as Frame & { _h?: Sd } & { hs?: Sd };
  };
  void 0;
  return renderViews(abduct
    ? [mk('Leg Beside Support Leg', 'Setup', false), mk('Leg Lifted Out To Side', 'Concentric', true)]
    : [mk('Leg Out Toward Tower', 'Setup', true), mk('Leg Swept Across In Front', 'Concentric', false)], { frontTilt: 0.15, frontShift: abduct ? 6 : -6, sideShift: 0 });
}
V['cable-hip-abduction'] = cableHip(true);
V['cable-hip-adduction'] = cableHip(false);
// ---------------------------------------------------------------- content
type Raw = Omit<LibraryExercise, 'views'>;
const RAW: Raw[] = [];
const Q = 'Quadriceps' as const;

RAW.push(
{
  id: 'front-squat', name: 'Front Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Barbell & Squat Rack',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Squat', aliases: ['Barbell Front Squat', 'Front Rack Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['abs', 'upper_back', 'lower_back', 'hamstrings'] },
  start: 'Set the bar at collarbone height in the rack, step under it and rest it on your front delts with fingertips under the bar (or arms crossed). Lift your elbows until your upper arms are roughly parallel to the floor, unrack and step back with feet shoulder-width and toes turned out slightly.',
  steps: ['Brace your abs and keep the elbows high as you start the descent by sitting straight down between your hips.', 'Let the knees travel forward over the toes while the torso stays tall, until your thighs are at least parallel to the floor.', 'Pause for a beat without losing upper-back tension.', 'Drive through mid-foot and push the floor away, keeping the elbows up until you are fully standing.'],
  technique: ['Elbows stay pointed forward and up the entire rep; if they drop, the bar rolls forward.', 'Think "chest to the ceiling" – the more upright torso shifts load onto the quads.', 'Keep the bar pinned on the shoulders by pressing your neck lightly into it, not by gripping it.'],
  breathing: 'Take a big breath into your belly and brace at the top, hold it through the descent and the drive up, and exhale once you pass the sticking point.',
  mistakes: ['Letting the elbows drop so the bar slides forward or the upper back rounds.', 'Letting the heels lift or the knees cave inward out of the hole.', 'Using too much wrist pressure instead of a shelf of delts – the grip should be loose.'],
  safety: ['Set the safety arms just below your bottom depth, and learn to dump the bar forward if you fail.', 'Work up with light weights first – front squats limit you with upper-back strength before leg strength.'],
  sets: 4, reps: '5-8', rest: 150, related: ['barbell-back-squat', 'dumbbell-front-squat', 'goblet-squat', 'zercher-squat'],
},
{
  id: 'dumbbell-front-squat', name: 'Dumbbell Front Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat',
  muscles: { primary: ['quads', 'glutes'], secondary: ['abs', 'upper_back', 'hamstrings', 'shoulders'] },
  start: 'Hold a dumbbell in each hand with the ends resting on top of your front shoulders, palms facing each other and elbows lifted slightly in front of you. Stand with feet shoulder-width apart and toes turned out a little.',
  steps: ['Brace your core and sit down and slightly back, bending hips and knees together.', 'Keep the elbows forward and the dumbbells pinned to your shoulders as the thighs reach parallel.', 'Drive up through the whole foot, squeezing the glutes at the top.'],
  technique: ['Keep the chest tall and the dumbbells close to the neck so the load stays over mid-foot.', 'Knees track in line with the toes throughout.', 'Elbows high; do not let the weights drag the shoulders forward.'],
  breathing: 'Inhale and brace before you descend; exhale through pursed lips as you stand.',
  mistakes: ['Leaning forward until the dumbbells press the chest and the lower back rounds.', 'Letting the knees collapse inward on the way up.', 'Shrugging the shoulders up to the ears and tensing the neck.'],
  safety: ['Choose a weight you can rack on the shoulders without strain – clean them up from your thighs rather than swinging.', 'Stop the set if you cannot keep the elbows up.'],
  sets: 3, reps: '8-12', rest: 90, related: ['front-squat', 'goblet-squat', 'dumbbell-squat'],
},
{
  id: 'smith-machine-squat', name: 'Smith Machine Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Smith Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Squat', aliases: ['Smith Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  start: 'Set the bar on the guided track at about shoulder height, duck under it so it rests on your upper traps and take a shoulder-width grip. Place your feet 6-12 inches in front of the bar line, rotate the hooks to unrack and stand tall.',
  steps: ['Brace and bend your knees, sitting straight down so the bar slides in its track.', 'Lower until your thighs reach parallel, keeping your shins near vertical and your heels flat.', 'Press through the mid-foot to return to standing without locking the knees hard.', 'Rotate the hooks to rack the bar at the end of the set.'],
  technique: ['Feet slightly forward lets you sit back into the squat and keeps stress off the knees and lower back.', 'Chest up and ribcage stacked over the pelvis – the bar path is fixed, so you control only your body position.', 'Control the descent for two seconds; do not bounce off the bottom.'],
  breathing: 'Inhale and brace before unlocking the descent, exhale on the way up past the midpoint.',
  mistakes: ['Placing the feet directly under the bar so the knees jam forward and the lower back arches.', 'Leaning on the guide track and bouncing out of the hole.', 'Cutting depth short because the machine feels stable.'],
  safety: ['Know where the hook-and-stop positions are and re-rack at the first sign of trouble.', 'Set the safety stops just below your lowest rep depth.'],
  sets: 3, reps: '8-12', rest: 120, related: ['barbell-back-squat', 'hack-squat', 'leg-press'],
},
{
  id: 'box-squat', name: 'Box Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Barbell & Plyo Box',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Squat', aliases: ['Squat To Box'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'lower_back', 'abs', 'calves'] },
  start: 'Set a sturdy box or bench behind you so its top sits at or just below parallel. With the bar on your upper back and a stance slightly wider than shoulder-width with toes out, unrack and step back so the box is directly behind your hips.',
  steps: ['Brace and push your hips back first, then bend the knees, aiming to sit on the box with shins near vertical.', 'Lower under control until you are seated; keep your torso tight and do not relax or rock.', 'Pause briefly with the muscles still engaged.', 'Drive the feet into the floor and hips forward to stand back up.'],
  technique: ['Sit back onto the box rather than dropping – a controlled tap, not a crash.', 'Push the knees out so they stay over the feet when your hips go behind them.', 'Stay tight during the pause; relaxing on the box loses the stretch reflex and teaches a collapse.'],
  breathing: 'Breathe in and brace before descending, hold through the pause, and exhale after you pass the box on the way up.',
  mistakes: ['Dropping onto the box and loading the spine with a jolt.', 'Rocking back and using momentum to get off the box.', 'Using a box so high that the movement turns into a half squat.'],
  safety: ['Use a box rated for loaded use and make sure it cannot slide.', 'Set the safety arms in case you have to bail forward off the bar.'],
  sets: 4, reps: '5-8', rest: 150, related: ['barbell-back-squat', 'front-squat', 'smith-machine-squat'],
},
{
  id: 'zercher-squat', name: 'Zercher Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core', 'Biceps'], equipment: 'Barbell & Squat Rack',
  difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Squat',
  muscles: { primary: ['quads', 'glutes'], secondary: ['abs', 'biceps', 'upper_back', 'lower_back'] },
  start: 'Set the bar at hip/waist height in a rack, pad it with a bar sleeve or towel, and fold your arms under it so the bar sits in the crooks of your elbows. Hug your forearms to your chest, lift the bar out and step back with feet slightly wider than shoulder-width.',
  steps: ['Brace hard and sit your hips down between your feet, keeping the elbows tucked in front of your torso.', 'Lower until your thighs are parallel or slightly below, with your torso tall and the bar close to the body.', 'Press through the mid-foot and stand, keeping the arms locked in place.'],
  technique: ['Squeeze the arms in and up to keep the bar from sliding down; the load sits at your front, so your torso stays upright.', 'Keep the knees tracking out over the toes and the heels flat.', 'Imagine pushing your elbows through the bar to keep your upper back tight.'],
  breathing: 'Take a deep breath and brace before each rep, hold during the descent and the drive, then exhale at the top.',
  mistakes: ['Letting the bar drift away from the body so the lower back rounds.', 'Rounding the upper back and letting the chest collapse.', 'Using too much weight before the elbows have toughened up to the pressure.'],
  safety: ['Pad the bar generously; the elbow crook bruises easily.', 'Start with an empty bar and set safeties just under your bottom depth.'],
  sets: 4, reps: '5-8', rest: 150, related: ['front-squat', 'barbell-back-squat', 'goblet-squat'],
},
{
  id: 'dumbbell-squat', name: 'Dumbbell Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Dumbbell Suitcase Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'forearms', 'abs', 'lower_back'] },
  start: 'Stand with your feet shoulder-width apart and toes slightly out, holding a dumbbell in each hand at your sides with arms straight and palms facing in.',
  steps: ['Brace your core and push the hips back as you bend the knees.', 'Lower until your thighs are parallel to the floor, letting the dumbbells travel straight down beside your legs.', 'Drive through the heels and mid-foot to stand, squeezing the glutes at the top.'],
  technique: ['Keep the dumbbells hanging close to the body so they stay out of the way of the knees.', 'Chest proud, shoulders pulled slightly back and down.', 'Descend for 2 seconds, rise in 1.'],
  breathing: 'Inhale as you lower, exhale as you stand.',
  mistakes: ['Rounding the back to reach the weights toward the floor.', 'Knees collapsing inward at the bottom.', 'Rising up on the toes so the weight shifts forward.'],
  safety: ['Choose dumbbells you can hold comfortably for the whole set without grip failing.', 'Clear the floor so the weights cannot hit anything at the bottom.'],
  sets: 3, reps: '10-15', rest: 75, related: ['goblet-squat', 'bodyweight-squat', 'dumbbell-front-squat', 'dumbbell-sumo-squat'],
},
{
  id: 'heel-elevated-goblet-squat', name: 'Heel-Elevated Goblet Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Dumbbell & Weight Plates',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Heels Elevated Squat', 'Plate Squat'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'abs', 'calves', 'upper_back'] },
  start: 'Stand with both heels on 5-10 lb plates (or a slant board), feet shoulder-width apart and toes out slightly. Hold a dumbbell vertically against your chest with both hands under the top end.',
  steps: ['Brace and bend the knees, letting them travel forward over the toes as you sit straight down.', 'Keep the torso upright and the elbows tucked inside the knees as you lower below parallel.', 'Pause for one second, then push through the whole foot and stand tall.'],
  technique: ['The raised heels let the knees travel further forward, keeping the torso upright and the work on the quads.', 'Press the knees out gently so they follow the toes.', 'Hold the weight tight to the sternum.'],
  breathing: 'Inhale and brace at the top, exhale on the way up.',
  mistakes: ['Using a surface that is too high or unstable for your ankles.', 'Letting the heels slide off the plates or the knees cave in.', 'Dropping into the bottom instead of controlling the descent.'],
  safety: ['Use plates or a wedge with a flat, non-slip top.', 'If ankles feel pinched, lower the elevation or use a slant board.'],
  sets: 3, reps: '10-12', rest: 75, related: ['goblet-squat', 'cyclist-squat', 'sumo-goblet-squat'],
},
{
  id: 'cyclist-squat', name: 'Cyclist Squat', group: Q, secondaryGroups: ['Glutes'], equipment: 'Bodyweight & Weight Plates',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Narrow Stance Heel-Elevated Squat'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'calves', 'abs'] },
  start: 'Stand with a narrow stance, feet about hip-width or closer and toes pointing forward, with the heels elevated on a plate or wedge. Extend your arms in front of you at shoulder height for balance.',
  steps: ['Bend the knees and let them glide far forward over your toes while your hips drop straight down.', 'Keep your torso upright and the heels firmly pressed into the wedge.', 'Lower to at least parallel, then press the floor away and rise without letting the knees drift in.'],
  technique: ['A narrow stance plus raised heels maximizes knee travel and quad demand – keep your weight over the whole foot.', 'Keep the knees tracking straight over the toes.', 'Reach the arms forward to counterbalance as the hips go down.'],
  breathing: 'Breathe in on the way down, out as you stand.',
  mistakes: ['Letting the knees collapse inward because of the narrow stance.', 'Losing balance and rocking onto the toes.', 'Dropping so fast that you bounce at the bottom.'],
  safety: ['Use a stable wedge; stand next to a rack for support when learning.', 'Stop if you feel pain at the front of the knee and reduce depth.'],
  sets: 3, reps: '10-15', rest: 75, related: ['heel-elevated-goblet-squat', 'sissy-squat', 'bodyweight-squat'],
},
{
  id: 'dumbbell-sumo-squat', name: 'Dumbbell Sumo Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Wide Stance Dumbbell Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'forearms', 'abs'] },
  start: 'Stand with feet about twice shoulder-width apart and toes turned out about 30-45 degrees. Hold one dumbbell vertically with both hands cupping the top end, letting it hang between your legs with straight arms.',
  steps: ['Brace and bend the knees, pushing them out in line with the toes as you sit straight down.', 'Lower until your thighs are parallel, keeping the torso upright and the dumbbell hanging in the center.', 'Drive through the heels and squeeze the glutes and inner thighs to stand.'],
  technique: ['Knees stay pushed out over the toes the whole rep.', 'Keep the torso tall; the wide stance lets you stay more vertical than a regular squat.', 'The dumbbell hangs between the legs – avoid letting it pull your shoulders forward.'],
  breathing: 'Breathe in at the top, brace, then breathe out as you rise.',
  mistakes: ['Letting the knees fall in as you stand up.', 'Turning the toes out so far that the ankles roll in.', 'Rounding the lower back to chase depth.'],
  safety: ['Keep the dumbbell clear of the floor at the bottom.', 'Warm up the hips with a few bodyweight reps first.'],
  sets: 3, reps: '10-15', rest: 75, related: ['sumo-goblet-squat', 'goblet-squat', 'cossack-squat'],
},
{
  id: 'sumo-goblet-squat', name: 'Sumo Goblet Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat',
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs', 'upper_back'] },
  start: 'Take a wide stance with the toes turned out. Hold a dumbbell vertically against your chest with both hands cupped under the top end and your elbows pointing down.',
  steps: ['Brace and lower straight down, spreading your knees out over your toes.', 'Let your elbows glide inside your knees at the bottom as you sink between your hips.', 'Press the floor apart and stand, squeezing the glutes and inner thighs.'],
  technique: ['Weight stays on the mid-foot and heels, with the knees pushed out.', 'Chest tall so the dumbbell stays against the sternum.', 'Hips travel straight down rather than back.'],
  breathing: 'Inhale at the top and brace, exhale as you ascend.',
  mistakes: ['Narrowing the stance until the knees run into the elbows.', 'Letting the knees cave inward.', 'Leaning forward and hanging the weight away from the chest.'],
  safety: ['Choose a stance you can hold without pinching in the hip.', 'Do not force depth beyond what your hip mobility allows.'],
  sets: 3, reps: '10-15', rest: 75, related: ['dumbbell-sumo-squat', 'goblet-squat', 'heel-elevated-goblet-squat'],
},
);
RAW.push(
{
  id: 'forward-lunge', name: 'Forward Lunge', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Bodyweight',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Lunge', aliases: ['Front Lunge', 'Bodyweight Lunge'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  start: 'Stand tall with your feet together and your hands on your hips, shoulders back and eyes forward.',
  steps: ['Take a long step forward with one leg and plant the whole foot.', 'Bend both knees and lower your back knee toward the floor until the front thigh is about parallel.', 'Push through the front foot to drive back to the start and bring the feet together.', 'Alternate legs or complete all reps on one side first.'],
  technique: ['Step far enough that the front shin stays near vertical at the bottom.', 'Torso upright, hips level, rear heel lifted and rear knee tracking straight down.', 'Push off the front heel and mid-foot to return, not the toes.'],
  breathing: 'Inhale as you step and lower, exhale as you push back to standing.',
  mistakes: ['Taking too short a step so the front knee shoots far past the toes.', 'Letting the front knee cave inward.', 'Leaning forward or twisting the torso as you lower.'],
  safety: ['Keep your steps controlled; do not slam the rear knee into the floor.', 'Hold a wall or rack for balance until you have the motion down.'],
  sets: 3, reps: '8-12 per side', rest: 75, related: ['reverse-lunge', 'walking-lunge', 'dumbbell-split-lunge', 'lateral-lunge'],
},
{
  id: 'reverse-lunge', name: 'Reverse Lunge', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Lunge', aliases: ['Dumbbell Reverse Lunge', 'Backward Lunge'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'forearms', 'abs'] },
  start: 'Stand tall holding a dumbbell in each hand at your sides, feet hip-width apart, shoulders back and core braced.',
  steps: ['Step one leg straight back, landing on the ball of the foot.', 'Lower under control until the back knee hovers just above the floor and the front thigh is about parallel.', 'Keep your weight on the front foot and push through it to return to standing.', 'Repeat on the other leg.'],
  technique: ['Keep the front shin near vertical and the front heel down.', 'A slight forward torso lean is fine – it brings the glutes in – but keep the spine neutral.', 'Step back far enough to create a 90-degree angle at both knees.'],
  breathing: 'Inhale as you step back and lower, exhale as you drive up.',
  mistakes: ['Leaning on the back leg and pushing off it instead of the front leg.', 'Stepping back on a tightrope line so you wobble.', 'Letting the front knee drift in or the front heel lift.'],
  safety: ['Check the space behind you before you step.', 'Use lighter dumbbells until balance is confident.'],
  sets: 3, reps: '8-12 per side', rest: 75, related: ['forward-lunge', 'goblet-reverse-lunge', 'walking-lunge', 'dumbbell-split-lunge'],
},
{
  id: 'goblet-reverse-lunge', name: 'Goblet Reverse Lunge', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Dumbbell',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Lunge',
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs', 'upper_back', 'calves'] },
  start: 'Hold one dumbbell vertically against your chest with both hands cupping the top, elbows tucked in, and stand with your feet hip-width apart.',
  steps: ['Step one foot back about 2-3 feet and lower the back knee toward the floor.', 'Stay tall with the weight pinned to your chest and your front shin vertical.', 'Press through the front foot to rise and bring the back foot in.'],
  technique: ['The front-loaded weight pushes you to stay upright, which places more demand on the quads.', 'Ribs stacked over hips, no arching of the lower back.', 'Land softly on the back toes and keep hips square.'],
  breathing: 'Inhale on the way down, exhale as you stand.',
  mistakes: ['Letting the dumbbell drift away from the chest.', 'Hopping or lurching back to start.', 'Locking out the front knee abruptly at the top.'],
  safety: ['Start with a light weight to learn balance with the load in front.', 'Hold onto a rack the first few sets if you wobble.'],
  sets: 3, reps: '8-12 per side', rest: 75, related: ['reverse-lunge', 'goblet-squat', 'forward-lunge'],
},
{
  id: 'walking-lunge', name: 'Walking Lunge', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Lunge', aliases: ['Dumbbell Walking Lunge'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'forearms', 'abs'] },
  start: 'Stand tall with a dumbbell in each hand at your sides and about 10-15 steps of clear space in front of you.',
  steps: ['Step forward with one leg and lower into a lunge, front thigh near parallel and back knee just off the floor.', 'Drive through the front foot and bring the rear leg forward, passing it through under the hips.', 'Place it down immediately into the next lunge on the opposite leg.', 'Continue alternating steps down the floor.'],
  technique: ['Use a stride long enough that the front shin stays vertical at the bottom of each lunge.', 'Keep the torso upright and the dumbbells hanging steady.', 'Keep the hips level; do not rock side to side as you step through.'],
  breathing: 'Inhale as you lower into each lunge and exhale as you push through to the next step.',
  mistakes: ['Taking short, shuffling steps that load the knee.', 'Letting the trailing foot drag or swinging it wide.', 'Slouching forward and letting the dumbbells pull the shoulders down.'],
  safety: ['Walk on a clear, non-slip surface.', 'Drop the dumbbells outward if you lose balance rather than trying to save the rep.'],
  sets: 3, reps: '10-12 steps per leg', rest: 90, related: ['forward-lunge', 'reverse-lunge', 'dumbbell-split-lunge', 'bulgarian-split-squat'],
},
{
  id: 'bulgarian-split-squat', name: 'Bulgarian Split Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell & Flat Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Lunge', aliases: ['Rear-Foot-Elevated Split Squat', 'RFESS'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs', 'forearms'] },
  start: 'Stand about two feet in front of a bench, facing away. Place the top of your rear foot (laces down) on the bench, hold a dumbbell in each hand and shift your weight over the front foot.',
  steps: ['Brace and lower straight down by bending the front knee and letting the rear knee drop toward the floor.', 'Descend until your front thigh is about parallel, with your front heel planted.', 'Push through the whole front foot to return to the top without hopping.', 'Finish all reps on one leg, then switch.'],
  technique: ['Choose a front-foot distance where the front shin is near vertical at the bottom.', 'Keep the torso slightly forward but the spine long; the rear leg is for balance only.', 'Drive the front knee out over the middle toes, never in.'],
  breathing: 'Inhale on the descent, exhale as you press up.',
  mistakes: ['Standing too close so the knee shoves forward and the heel lifts.', 'Pushing off the back foot to help the rep.', 'Letting the torso twist or the hips rotate open.'],
  safety: ['Use a stable bench that will not slide.', 'Start with bodyweight to find your balance and foot placement before adding load.'],
  sets: 3, reps: '8-10 per side', rest: 90, related: ['dumbbell-split-lunge', 'reverse-lunge', 'dumbbell-step-up', 'walking-lunge'],
},
{
  id: 'dumbbell-step-up', name: 'Dumbbell Step-Up', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell & Box',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Step-up', aliases: ['Step Up', 'Box Step-Up'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'forearms', 'abs'] },
  start: 'Stand facing a knee-height box or bench with a dumbbell in each hand at your sides. Place one whole foot firmly on the box with your knee roughly at 90 degrees.',
  steps: ['Drive through the heel of the elevated foot and stand up on the box, bringing the trailing leg up beside it.', 'Stand tall at the top with the hips fully extended.', 'Lower the trailing foot back to the floor under control and keep the working leg loaded.', 'Finish the reps on one side, then switch legs.'],
  technique: ['Use the lead leg for the effort; avoid pushing off the floor foot.', 'Keep the torso upright and the knee tracking over the middle toes.', 'Control the descent for 2 seconds.'],
  breathing: 'Exhale as you step up, inhale as you lower back down.',
  mistakes: ['Using a box so high that the hip drops below the knee and the lower back rounds.', 'Jumping off the back foot to build momentum.', 'Leaning heavily forward and letting the dumbbells swing.'],
  safety: ['Ensure the box is stable and non-slip.', 'Place the entire foot on the box so the heel cannot slip off.'],
  sets: 3, reps: '8-12 per side', rest: 75, related: ['lateral-step-up', 'bulgarian-split-squat', 'reverse-lunge'],
},
{
  id: 'lateral-step-up', name: 'Lateral Step-Up', group: Q, secondaryGroups: ['Glutes'], equipment: 'Dumbbell & Box',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Step-up', aliases: ['Side Step-Up'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'obliques', 'forearms'] },
  start: 'Stand side-on to a box with a dumbbell in each hand. Place the foot nearest the box fully on top, knee bent, and keep the outside foot lightly on the floor.',
  steps: ['Press through the box foot and rise until you stand fully upright on the box.', 'Bring the trailing foot up beside the box foot, without pushing off it.', 'Lower the trailing leg slowly to the floor on the far side of the box, keeping your weight on the working leg.', 'Complete your reps, then turn around and repeat on the other leg.'],
  technique: ['Keep the shoulders and hips square to the front rather than rotating toward the box.', 'Knee tracks over the second toe, pelvis level.', 'The step happens in the frontal plane, so it loads the glute medius as well as the quads.'],
  breathing: 'Exhale on the way up and inhale on the lowering phase.',
  mistakes: ['Pushing off the outside foot to cheat the rep.', 'Letting the working knee collapse toward the midline.', 'Dropping to the floor quickly instead of lowering with control.'],
  safety: ['Use a low box until you are steady.', 'Keep the dumbbells close to the body so they do not hit the box.'],
  sets: 3, reps: '8-10 per side', rest: 75, related: ['dumbbell-step-up', 'lateral-lunge', 'curtsy-lunge'],
},
{
  id: 'lateral-lunge', name: 'Lateral Lunge', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Dumbbell',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Lunge', aliases: ['Side Lunge', 'Goblet Side Lunge'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs', 'calves'] },
  start: 'Stand tall with your feet together and a dumbbell held vertically at your chest, shoulders back and core braced.',
  steps: ['Take a big step out to the side, planting the whole foot with the toes pointing forward.', 'Push your hips back and bend the stepping knee while the other leg stays long and straight.', 'Lower until the working thigh is near parallel and you feel a stretch in the inner thigh of the straight leg.', 'Drive off the stepping foot to return to standing.'],
  technique: ['Keep the chest up and the working knee tracking over the toes.', 'Sit the hips back as well as down.', 'Keep both feet flat and toes pointing forward.'],
  breathing: 'Inhale as you step and lower, exhale as you push back.',
  mistakes: ['Letting the working heel lift or the knee collapse inward.', 'Rounding the back to reach deeper.', 'Stepping out too narrow to load the hips.'],
  safety: ['Start with bodyweight if your adductors are tight.', 'Move through a pain-free range and use a hand on a rack for balance if needed.'],
  sets: 3, reps: '8-10 per side', rest: 75, related: ['cossack-squat', 'curtsy-lunge', 'forward-lunge', 'lateral-step-up'],
},
{
  id: 'curtsy-lunge', name: 'Curtsy Lunge', group: Q, secondaryGroups: ['Glutes'], equipment: 'Dumbbell',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Lunge',
  muscles: { primary: ['glutes', 'quads'], secondary: ['hamstrings', 'obliques', 'abs', 'calves'] },
  start: 'Stand with feet hip-width apart, holding a dumbbell at your chest with both hands, posture tall and core tight.',
  steps: ['Shift your weight onto your left foot and step your right leg diagonally back and across behind it.', 'Bend both knees and lower until the front thigh is about parallel, keeping the hips square.', 'Push through the front foot to return to standing and bring the back foot back to the start.', 'Finish all reps on one side, then switch.'],
  technique: ['Keep the front knee in line with the toes and the chest tall.', 'Cross the back leg far enough behind to feel the outer hip of the front leg working.', 'Keep both hips pointing forward – do not twist.'],
  breathing: 'Breathe in as you step back and lower, breathe out as you stand.',
  mistakes: ['Rotating the pelvis open instead of keeping the hips square.', 'Letting the front knee cave inward.', 'Shuffling the back foot in a short step so you lose depth.'],
  safety: ['Use light weight until you feel stable crossing the leg behind.', 'Hold onto a support if balance is an issue.'],
  sets: 3, reps: '8-10 per side', rest: 75, related: ['lateral-lunge', 'reverse-lunge', 'goblet-reverse-lunge'],
},
);
RAW.push(
{
  id: 'pistol-squat', name: 'Pistol Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Bodyweight',
  difficulty: 'Advanced', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Single-Leg Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs', 'lower_back'] },
  start: 'Stand on one leg with the other leg lifted and extended in front of you, arms reaching forward at shoulder height for balance.',
  steps: ['Brace your core and sit back and down on the standing leg, letting the knee travel forward over the toes.', 'Keep the free leg straight and off the floor as you descend as low as you can with the heel planted.', 'Pause briefly at full depth with the chest lifted.', 'Push through the whole foot to stand back up, keeping the free leg out front.'],
  technique: ['Keep the standing heel glued to the floor and the knee tracking over the middle of the foot.', 'Counterbalance by reaching the arms forward as the hips sink.', 'Stay tight in the trunk to avoid collapsing at the bottom.'],
  breathing: 'Inhale and brace at the top, exhale as you drive back up from the bottom.',
  mistakes: ['Letting the heel rise or the knee cave inward.', 'Dropping into the bottom quickly and bouncing out.', 'Rounding the lower back and losing the chest position at depth.'],
  safety: ['Build up with assisted or box-supported variations first.', 'Perform near something you can grab if you lose balance, and avoid slippery floors.'],
  sets: 3, reps: '3-6 per side', rest: 120, related: ['assisted-pistol-squat', 'bulgarian-split-squat', 'sissy-squat', 'bodyweight-squat'],
},
{
  id: 'assisted-pistol-squat', name: 'Assisted Pistol Squat', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Bodyweight & Support Post',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['TRX Pistol Squat', 'Supported Single-Leg Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  start: 'Stand on one leg in front of a rack upright, TRX handle or post, holding it with both hands at chest height. Extend the free leg out in front of you.',
  steps: ['Sit back and down on the standing leg, using the post to keep your balance while the free leg stays out in front.', 'Lower as far as you can control with your heel planted and chest lifted.', 'Press through the standing foot and use the hands only as much as needed to stand back up.', 'Gradually reduce how much you pull on the support as you get stronger.'],
  technique: ['Let the arms steady you, not pull you up – the leg does the lifting.', 'The standing knee tracks straight over the toes.', 'Keep the free leg off the floor and the torso upright.'],
  breathing: 'Inhale on the way down, exhale on the way up.',
  mistakes: ['Pulling hard on the support to stand instead of pressing with the leg.', 'Letting the standing heel come off the floor.', 'Moving too fast through the bottom.'],
  safety: ['Use a secure post, rack or anchored handle that can hold your weight.', 'Stop and re-set if your standing knee starts to wobble inward.'],
  sets: 3, reps: '6-10 per side', rest: 90, related: ['pistol-squat', 'bulgarian-split-squat', 'dumbbell-step-up'],
},
{
  id: 'sissy-squat', name: 'Sissy Squat', group: Q, secondaryGroups: ['Abs & Core', 'Calves'], equipment: 'Bodyweight',
  difficulty: 'Advanced', type: 'Isolation', location: 'Both', category: 'Squat',
  muscles: { primary: ['quads'], secondary: ['abs', 'calves'] },
  start: 'Stand with your feet hip-width apart, one hand holding a rack or post for balance. Rise onto the balls of your feet.',
  steps: ['Keeping your body in one straight line from knees to head, bend your knees and let them travel far forward as you lean back.', 'Lower until you feel a deep stretch through your quads and your torso is angled backward.', 'Squeeze the quads hard and use them to pull the knees back and raise the body to the start.'],
  technique: ['Keep the hips extended and the glutes lightly squeezed so the torso and thighs form a straight line.', 'Stay on the balls of your feet throughout the rep.', 'Move slowly with a smooth, controlled tempo.'],
  breathing: 'Inhale as you lower, exhale through the sticky part of the rise.',
  mistakes: ['Folding at the hips so the exercise becomes a regular squat.', 'Rushing the reps and bouncing at the bottom.', 'Using too much hand pull on the support.'],
  safety: ['Build range gradually – start with a shallow lean and increase as the knees adapt.', 'Stop if you feel sharp knee pain; this exercise loads the knee heavily.'],
  sets: 3, reps: '8-12', rest: 90, related: ['cyclist-squat', 'leg-extension', 'bodyweight-squat'],
},
{
  id: 'wall-sit', name: 'Wall Sit', group: Q, secondaryGroups: ['Glutes', 'Calves'], equipment: 'Bodyweight',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Phantom Chair', 'Wall Squat Hold'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'calves', 'abs'] },
  start: 'Stand with your back against a smooth wall and your feet about two feet in front of you, shoulder-width apart.',
  steps: ['Slide your back down the wall until your thighs are parallel to the floor and your knees are at about 90 degrees.', 'Rest your hands on your thighs or let them hang at your sides – not pushing on your knees.', 'Hold the position, keeping your back flat on the wall and your heels pressed into the floor.', 'Slide back up to stand when time is up.'],
  technique: ['Knees sit directly over the ankles, not past the toes.', 'Keep the lower back in contact with the wall and the abs lightly braced.', 'Spread the weight across your whole foot.'],
  breathing: 'Breathe slowly and steadily; do not hold your breath during the hold.',
  mistakes: ['Setting the feet too close so the knees pass over the toes.', 'Pushing your hands against the knees to hold yourself up.', 'Sitting too high and turning the hold into a half-hearted partial squat.'],
  safety: ['Stand up slowly to avoid dizziness.', 'Come out of the hold if you feel any sharp knee pain.'],
  sets: 3, reps: '30-60 sec', rest: 60, related: ['bodyweight-squat', 'sissy-squat', 'cyclist-squat'],
},
{
  id: 'jump-squat', name: 'Jump Squat', group: Q, secondaryGroups: ['Glutes', 'Calves'], equipment: 'Bodyweight',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Squat Jump', 'Bodyweight Jump Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  start: 'Stand with feet shoulder-width apart and toes slightly out, arms relaxed in front of you.',
  steps: ['Swing the arms back and drop into a quarter-to-half squat, sinking the hips back.', 'Explode upward, extending the hips, knees and ankles and swinging the arms overhead to leave the ground.', 'Land softly on the mid-foot, immediately absorbing the impact into the next squat.', 'Reset your balance and repeat.'],
  technique: ['Drive up as powerfully as possible and fully extend the body in the air.', 'Land quietly, with knees tracking over the toes and hips sitting back.', 'Keep the chest up and the core tight on landing.'],
  breathing: 'Inhale as you load the squat, exhale sharply as you jump.',
  mistakes: ['Landing stiff-legged or with the knees caving inward.', 'Keeping the squat shallow so the jump is mostly in the calves.', 'Doing high-rep sets while fatigued, letting landing form deteriorate.'],
  safety: ['Perform on a forgiving surface, not hard concrete.', 'Stop the set when your jumps get lower or the landings get noisy.'],
  sets: 4, reps: '6-10', rest: 90, related: ['bodyweight-squat', 'kettlebell-swing', 'cyclist-squat'],
},
{
  id: 'leg-extension', name: 'Leg Extension', group: Q, secondaryGroups: [], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Extension', aliases: ['Seated Leg Extension', 'Quad Extension'],
  muscles: { primary: ['quads'], secondary: [] },
  start: 'Sit on the machine with your back flat against the pad, knees lined up with the pivot of the lever, and the ankle pad resting on your lower shins just above the feet. Hold the side handles.',
  steps: ['Straighten both legs by squeezing the quads until the knees are almost fully extended.', 'Hold the top for a count while keeping the thighs pressed into the seat.', 'Lower the pad slowly back to the starting position without letting the stack touch down.'],
  technique: ['Do not swing; use a controlled 1-2 second lift and 2-3 second lower.', 'Keep the hips seated and the backrest adjusted so the knees align with the machine axis.', 'Point the toes up and slightly back to keep the quads fully engaged.'],
  breathing: 'Exhale as you extend the legs, inhale as you lower.',
  mistakes: ['Using momentum to kick the weight up.', 'Hyperextending the knees at the top or locking them hard.', 'Lifting the hips off the seat as the weight gets heavy.'],
  safety: ['Choose a load you can control through the full range, especially on the way down.', 'Adjust the pad and seat so the knee axis lines up before you start.'],
  sets: 3, reps: '10-15', rest: 60, related: ['single-leg-leg-extension', 'sissy-squat', 'leg-press', 'hack-squat'],
},
{
  id: 'single-leg-leg-extension', name: 'Single-Leg Leg Extension', group: Q, secondaryGroups: [], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Extension', aliases: ['Unilateral Leg Extension'],
  muscles: { primary: ['quads'], secondary: [] },
  start: 'Sit on the leg extension machine with your back against the pad and one ankle hooked under the pad, the other foot resting on the floor or the footrest. Grip the handles to keep your hips planted.',
  steps: ['Extend the working leg fully by squeezing the quad until the knee is straight.', 'Hold for a second at the top.', 'Lower the leg slowly back to a 90-degree bend.', 'Complete all reps, then switch to the other leg.'],
  technique: ['Brace with the free leg and keep your hips square so the working side does not twist.', 'Match tempo on both legs to even out strength differences.', 'Use less weight than the two-leg version.'],
  breathing: 'Breathe out as you push, breathe in as you lower.',
  mistakes: ['Shifting the pelvis off the seat to heave the weight.', 'Letting the weight drop rather than lowering with control.', 'Using a load so heavy the range of motion shortens.'],
  safety: ['Start light to find how each leg handles the lever arm.', 'Keep the foot of the resting leg firmly planted.'],
  sets: 3, reps: '10-12 per side', rest: 60, related: ['leg-extension', 'single-leg-leg-press', 'bulgarian-split-squat'],
},
);
RAW.push(
{
  id: 'leg-press', name: 'Leg Press', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Leg Press', aliases: ['45-Degree Leg Press', 'Sled Leg Press'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves'] },
  start: 'Sit in the leg press with your back and head flat against the reclined pad. Place your feet shoulder-width apart in the middle of the platform with toes slightly out, release the safety handles and hold the side grips.',
  steps: ['Press the platform away until your legs are almost straight, stopping short of a hard knee lockout.', 'Unlock the safeties if needed, then lower the sled slowly, bending hips and knees together.', 'Descend until your knees reach roughly 90 degrees without your tailbone lifting off the pad.', 'Drive back up through the whole foot.'],
  technique: ['Keep your hips and lower back pressed into the seat the whole time.', 'Knees track in line with the toes – do not let them fall inward.', 'Push through mid-foot and heels, keeping the heels flat on the platform.'],
  breathing: 'Inhale as the sled lowers, exhale as you press it away.',
  mistakes: ['Lowering so far that the pelvis tilts under and the lower back peels off the pad.', 'Locking the knees out aggressively at the top.', 'Bouncing the sled off the bottom position.'],
  safety: ['Always set the safety stops and flip them back before the sled lands on you.', 'Never put your hands on your knees to help push – use the grips.'],
  sets: 4, reps: '10-12', rest: 90, related: ['wide-stance-leg-press', 'narrow-stance-leg-press', 'single-leg-leg-press', 'hack-squat'],
},
{
  id: 'wide-stance-leg-press', name: 'Wide-Stance Leg Press', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Leg Press',
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves'] },
  start: 'Sit back in the leg press and place your feet wide on the platform, a little higher than centre, with the toes turned out about 30 degrees. Release the safeties and hold the grips.',
  steps: ['Press the platform up until the legs are nearly straight.', 'Lower it with control, sending your knees out over your toes and letting the thighs split to either side of the torso.', 'Stop when the knees are near 90 degrees and the hips are still pinned to the seat.', 'Drive the platform back up, pushing the feet outward into the platform.'],
  technique: ['Keep the knees pointed along the same line as your toes throughout.', 'The wider foot position adds hip work, so keep the glutes engaged.', 'Keep the heels flat and the lower back against the pad.'],
  breathing: 'Breathe in on the descent, breathe out on the press.',
  mistakes: ['Letting the knees collapse inward on the way up.', 'Placing the feet so wide that the hips pinch.', 'Going so deep that the glutes roll off the seat.'],
  safety: ['Use a lighter load than the standard stance until you are comfortable with the hip position.', 'Set the safety stops at a depth you know you can recover from.'],
  sets: 3, reps: '10-15', rest: 90, related: ['leg-press', 'narrow-stance-leg-press', 'dumbbell-sumo-squat'],
},
{
  id: 'narrow-stance-leg-press', name: 'Narrow-Stance Leg Press', group: Q, secondaryGroups: ['Glutes', 'Calves'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Leg Press',
  muscles: { primary: ['quads'], secondary: ['glutes', 'calves', 'hamstrings'] },
  start: 'Sit in the leg press and place your feet close together, about hip-width or narrower, on the lower half of the platform with toes pointing nearly straight ahead. Release the safeties and grip the handles.',
  steps: ['Press the platform away until the knees are almost straight.', 'Lower the platform slowly and let the knees travel forward and slightly apart, keeping the heels down.', 'Go as deep as you can without the tailbone lifting, around 90 degrees at the knee.', 'Press back up through the whole foot, squeezing the quads at the top.'],
  technique: ['The low, close foot position increases knee bend and quad demand.', 'Keep the heels firmly on the platform.', 'Hips stay in the seat; stop before the lower back rounds.'],
  breathing: 'Inhale as the sled descends, exhale as you press.',
  mistakes: ['Letting the heels rise off the platform.', 'Knees pushing in toward each other.', 'Using a load that restricts depth so the quads barely work.'],
  safety: ['Start with a lighter weight than your normal press.', 'Keep your feet entirely on the platform so they cannot slide off the bottom.'],
  sets: 3, reps: '10-15', rest: 90, related: ['leg-press', 'wide-stance-leg-press', 'hack-squat', 'leg-extension'],
},
{
  id: 'single-leg-leg-press', name: 'Single-Leg Leg Press', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Machine',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Leg Press', aliases: ['Unilateral Leg Press'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'calves', 'abs'] },
  start: 'Sit in the leg press with your back flat on the pad. Place one foot in the middle of the platform and rest the other foot on the side or hold it clear of the platform. Release the safeties and hold the handles.',
  steps: ['Press the platform up until the working leg is nearly straight.', 'Lower the platform slowly, keeping the knee aligned over the middle of the foot.', 'Stop at around 90 degrees at the knee, hips staying on the pad.', 'Press back up, then switch legs after the set.'],
  technique: ['Keep your hips square and level on the seat; do not let the pelvis twist toward the working side.', 'Keep your knee pointing over your second toe.', 'Use a slower tempo to compensate for the lighter load.'],
  breathing: 'Breathe in as the platform lowers, out as you push.',
  mistakes: ['Letting the pelvis rotate and lift off the seat.', 'Using too much weight so the knee dives in.', 'Pushing with the free leg against the platform or frame.'],
  safety: ['Start with about a third of your two-leg working weight.', 'Always set the safety stops and flip them before you start your set.'],
  sets: 3, reps: '8-12 per side', rest: 90, related: ['leg-press', 'single-leg-leg-extension', 'bulgarian-split-squat'],
},
{
  id: 'hack-squat', name: 'Hack Squat', group: Q, secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Machine',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Squat', aliases: ['Machine Hack Squat'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'hamstrings', 'calves'] },
  start: 'Step onto the platform with your back and head flat on the angled pad and your shoulders under the shoulder pads. Place your feet shoulder-width apart, low-to-mid on the platform with toes slightly out, and release the safety handles.',
  steps: ['Press up until your legs are almost straight, then lower under control by bending your knees and hips.', 'Descend until your thighs are at or just below parallel, with your hips staying in contact with the pad.', 'Push through the whole foot, driving your back up the pad.', 'Stop just short of locking out and begin the next rep.'],
  technique: ['Your back stays against the pad the entire time, so the work is concentrated on the quads.', 'Keep the knees tracking over the toes.', 'Heels stay glued to the platform – move the feet slightly lower if they lift.'],
  breathing: 'Inhale on the way down, exhale as you drive up.',
  mistakes: ['Letting the hips roll off the pad at the bottom.', 'Cutting depth short with a heavy load.', 'Positioning the feet too high so the quads are bypassed.'],
  safety: ['Always reset the safety stops when you finish the set.', 'Warm up with lighter sets; the fixed path loads the knees heavily at depth.'],
  sets: 4, reps: '8-12', rest: 120, related: ['leg-press', 'smith-machine-squat', 'barbell-hack-squat', 'barbell-back-squat'],
},
{
  id: 'barbell-hack-squat', name: 'Barbell Hack Squat', group: Q, secondaryGroups: ['Glutes', 'Forearms'], equipment: 'Barbell',
  difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Squat', aliases: ['Reverse Deadlift Squat'],
  muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'forearms', 'lower_back', 'upper_back'] },
  start: 'Load a barbell on the floor behind your heels. Stand with the bar touching the back of your calves, feet hip-width apart, and reach back with straight arms to take an overhand (or mixed) grip just outside your legs.',
  steps: ['Bend your knees and sit down, keeping your chest up and the bar dragging up the backs of your legs.', 'Lower until your hands can grip the bar and your thighs are near parallel.', 'Pull your shoulders back and drive through your whole foot to stand, keeping the bar against your legs.', 'Lock out the hips at the top, then lower the bar back down under control.'],
  technique: ['The bar stays behind you, which makes the torso more upright and loads the quads more than a deadlift.', 'Chest up, lats tight, arms straight like hooks.', 'Keep the bar in contact with your legs the whole rep.'],
  breathing: 'Take a big breath and brace at the bottom, exhale at lockout.',
  mistakes: ['Letting the bar drift away from the legs.', 'Rounding the lower back to reach the bar.', 'Squatting too fast so the bar bangs against the calves.'],
  safety: ['Use light-to-moderate weight; this is not a max-effort lift.', 'Bumper plates or a platform protect the floor and keep the bar high enough.'],
  sets: 3, reps: '6-10', rest: 120, related: ['hack-squat', 'conventional-deadlift', 'barbell-back-squat'],
},
);
RAW.push(
{
  id: 'hip-abductor-machine', name: 'Hip Abductor Machine', group: 'Glutes', secondaryGroups: [Q], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Abduction', aliases: ['Seated Hip Abduction', 'Outer Thigh Machine'],
  muscles: { primary: ['glutes'], secondary: ['quads', 'obliques'] },
  start: 'Sit upright in the machine with your back against the pad, thighs against the outer pads and your knees together. Adjust the starting width so you feel a light stretch, and hold the handles.',
  steps: ['Press your thighs outward against the pads until your knees are wide apart.', 'Squeeze the outside of your hips at the end of the range for a second.', 'Return slowly to the starting position without letting the weight stack touch down.'],
  technique: ['Keep your back flat on the pad and your hips planted – the movement comes only from the hips.', 'Lean very slightly forward to bias the upper glutes if the machine allows.', 'Control the return for a count of two to three.'],
  breathing: 'Exhale as you push out, inhale as you return.',
  mistakes: ['Using momentum by rocking the torso.', 'Choosing a weight so heavy the range of motion is tiny.', 'Letting the pads snap back together.'],
  safety: ['Set the start range so you are not forced into a deep stretch under load.', 'Stop if you feel pinching at the front of the hip.'],
  sets: 3, reps: '12-20', rest: 60, related: ['cable-hip-abduction', 'hip-adductor-machine', 'lateral-lunge'],
},
{
  id: 'hip-adductor-machine', name: 'Hip Adductor Machine', group: Q, secondaryGroups: ['Glutes'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Adduction', aliases: ['Seated Hip Adduction', 'Inner Thigh Machine'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'hamstrings'] },
  start: 'Sit in the machine with your back flat against the pad and set the lever so your legs begin apart at a comfortable stretch. Place your inner thighs and knees against the pads and hold the handles.',
  steps: ['Squeeze your thighs together to bring the pads toward each other.', 'Hold the squeeze at the end for a second with the inner thighs fully engaged.', 'Let the pads open slowly back to the starting width, keeping tension on the muscle.'],
  technique: ['Press from the whole inner thigh, not just the knees.', 'Keep your hips and back planted in the seat – no bouncing.', 'Choose a range that stretches the adductors without pain.'],
  breathing: 'Exhale as you squeeze together, inhale as the legs open.',
  mistakes: ['Letting the weight stack slam open at the end of each rep.', 'Starting from an extreme stretch with heavy weight.', 'Rocking the body forward to move the lever.'],
  safety: ['Use the range-limiter pin to set a start width that is comfortable.', 'Warm up the inner thighs with a light set before working weight.'],
  sets: 3, reps: '12-20', rest: 60, related: ['hip-abductor-machine', 'cable-hip-adduction', 'lateral-lunge'],
},
{
  id: 'cable-hip-abduction', name: 'Cable Hip Abduction', group: 'Glutes', secondaryGroups: ['Abs & Core'], equipment: 'Cable & Ankle Strap',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Abduction', aliases: ['Standing Cable Hip Abduction', 'Cable Leg Abduction'],
  muscles: { primary: ['glutes'], secondary: ['obliques', 'quads', 'abs'] },
  start: 'Attach an ankle strap to the low pulley and fasten it around the ankle farthest from the machine. Stand side-on to the tower, holding it with the near hand, with the strapped leg crossing slightly in front of the standing leg.',
  steps: ['Lift the strapped leg out to the side, leading with the heel and keeping the knee straight.', 'Raise it to about 30-45 degrees, until you feel the outer hip tighten.', 'Pause for one second, then return slowly to the start without letting the cable pull the leg across.'],
  technique: ['Keep your torso upright and your hips square – do not lean away to cheat.', 'Point your toes forward or slightly down so the glutes do the work, not the hip flexors.', 'Slight bend in the standing knee to stay stable.'],
  breathing: 'Exhale as you lift the leg, inhale as you return.',
  mistakes: ['Swinging the leg with momentum.', 'Leaning the torso sideways to lift the leg higher.', 'Rotating the toes up toward the ceiling.'],
  safety: ['Tighten the ankle strap firmly so it cannot slip.', 'Hold the tower for balance and start with light weight.'],
  sets: 3, reps: '12-15 per side', rest: 60, related: ['hip-abductor-machine', 'cable-hip-adduction', 'lateral-lunge'],
},
{
  id: 'cable-hip-adduction', name: 'Cable Hip Adduction', group: Q, secondaryGroups: ['Glutes', 'Abs & Core'], equipment: 'Cable & Ankle Strap',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Adduction', aliases: ['Standing Cable Hip Adduction', 'Cable Leg Adduction'],
  muscles: { primary: ['quads'], secondary: ['glutes', 'abs', 'obliques'] },
  start: 'Attach an ankle strap to the low pulley and fasten it around the ankle nearest the machine. Stand side-on to the tower, holding it with the near hand, with the strapped leg out to the side.',
  steps: ['Sweep the strapped leg across the front of your body toward and past the standing leg.', 'Squeeze the inner thigh when your foot reaches or passes the midline.', 'Slowly let the cable pull the leg back out to the start, keeping tension on the inner thigh.'],
  technique: ['Keep your hips square and torso tall, resisting the pull of the cable.', 'Move only from the hip, keeping the knee of the working leg nearly straight.', 'Use a controlled tempo and avoid swinging the leg.'],
  breathing: 'Breathe out as you pull the leg across, breathe in as it returns.',
  mistakes: ['Twisting the torso toward the tower.', 'Using momentum instead of the inner thigh.', 'Letting the cable yank the leg back out.'],
  safety: ['Make sure the strap is snug around the ankle.', 'Hold the tower with a firm grip and start with light weight.'],
  sets: 3, reps: '12-15 per side', rest: 60, related: ['hip-adductor-machine', 'cable-hip-abduction', 'cossack-squat'],
},
);
for (const r of RAW) {
  const v = V[r.id];
  if (!v) throw new Error('missing views for ' + r.id);
  LIB.push({ ...r, views: v });
}
for (const id of Object.keys(V)) if (!RAW.find((r) => r.id === id)) throw new Error('views without content: ' + id);
export default LIB;
