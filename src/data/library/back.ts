import type { LibraryExercise } from './builder.ts';
import {
  renderViews, bodyFrame, seg, bench, cable, post, ANKLE_H,
  type Frame, type V3, type SceneSeg,
} from '../rig/rig.ts';

type Ph = Frame['phase'];
const GRAY = '#929B94';
const ACCENT = '#B7F36B';

// ---------------------------------------------------------------- helpers
const v3add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const v3sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const v3mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const v3len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const v3unit = (a: V3): V3 => v3mul(a, 1 / (v3len(a) || 1));
const mid3 = (a: V3, b: V3): V3 => v3mul(v3add(a, b), 0.5);
const rad = (d: number) => (d * Math.PI) / 180;

/** Point on/around the torso: t along hip->neck, off along the chest-facing normal, optional absolute x. */
function torsoPt(f: Frame, t: number, off: number, x?: number): V3 {
  const b = bodyFrame(f);
  const p: V3 = [
    b.hip[0] + b.up[0] * t + b.fwd[0] * off,
    b.hip[1] + b.up[1] * t + b.fwd[1] * off,
    b.hip[2] + b.up[2] * t + b.fwd[2] * off,
  ];
  if (x !== undefined) p[0] = x;
  return p;
}
const shMid = (f: Frame): V3 => {
  const b = bodyFrame(f);
  return mid3(b.shoulderL, b.shoulderR);
};
/** Dumbbell drawn as scene segments (handle along z = neutral grip). */
function db(w: V3): SceneSeg[] {
  return [
    seg([w[0], w[1], w[2] - 7], [w[0], w[1], w[2] + 7], 3, GRAY),
    seg([w[0], w[1] - 6, w[2] - 9], [w[0], w[1] + 6, w[2] - 9], 4.5, ACCENT),
    seg([w[0], w[1] - 6, w[2] + 9], [w[0], w[1] + 6, w[2] + 9], 4.5, ACCENT),
  ];
}
/** Seat pad: side-view slab + front-view slab. */
function seat(y: number, z0: number, z1: number, half = 17): SceneSeg[] {
  return [seg([0, y, z0], [0, y, z1], 10), seg([-half, y, z1], [half, y, z1], 10)];
}
type Handle = 'bar' | 'v' | 'neutral' | 'single';
/** Cable handle between the wrists, attached to a fixed pulley. Count is fixed per kind. */
function handle(kind: Handle, wl: V3, wr: V3, pulley: V3): SceneSeg[] {
  const m = mid3(wl, wr);
  if (kind === 'single') return [cable(pulley, wr), seg(wr, v3add(wr, [0, 0, 0]), 7, GRAY)];
  if (kind === 'bar') return [seg(wl, wr, 3.5, GRAY), cable(pulley, m)];
  if (kind === 'v') {
    const j = v3add(m, v3mul(v3unit(v3sub(pulley, m)), 13));
    return [seg(wl, j, 3, GRAY), seg(wr, j, 3, GRAY), cable(pulley, j)];
  }
  const bl = v3add(wl, [0, 8, 0]);
  const br = v3add(wr, [0, 8, 0]);
  return [seg(bl, br, 3.5, GRAY), seg(v3add(wl, [0, 0, -7]), v3add(wl, [0, 0, 7]), 4, GRAY), seg(v3add(wr, [0, 0, -7]), v3add(wr, [0, 0, 7]), 4, GRAY), cable(pulley, mid3(bl, br))];
}

// ---------------------------------------------------------------- hinged barbell / dumbbell rows
interface HingeO {
  label: string; phase: Ph; pitch: number; hip: V3; ankZ: number; stance?: number; grip: number;
  pull?: { t: number; f: number }; hangY?: number; hangDz?: number; pole?: (s: number) => V3;
  prop?: 'barbell' | 'dumbbell'; scene?: SceneSeg[]; neck?: number;
}
function hingeRow(o: HingeO): Frame {
  const base: Frame = { label: o.label, phase: o.phase, hip: o.hip, pitch: o.pitch };
  const sm = shMid(base);
  const wr = (s: number): V3 => (o.pull ? torsoPt(base, o.pull.t, o.pull.f, s * o.grip) : [s * o.grip, o.hangY ?? sm[1] - 58, sm[2] + (o.hangDz ?? 4)]);
  const pole = o.pole ?? ((s: number): V3 => [s * 0.5, 0.5, -1]);
  const st = o.stance ?? 18;
  return {
    ...base, neck: o.neck,
    armL: { wrist: wr(-1), pole: pole(-1) }, armR: { wrist: wr(1), pole: pole(1) },
    legL: { ankle: [-st, ANKLE_H, o.ankZ], pole: [-0.25, 0.25, 1] }, legR: { ankle: [st, ANKLE_H, o.ankZ], pole: [0.25, 0.25, 1] },
    prop: o.prop, scene: o.scene,
  };
}

// ---------------------------------------------------------------- landmine / T-bar
function tbarFrame(label: string, phase: Ph, hang: boolean): Frame {
  const base: Frame = { label, phase, hip: [0, 74, -34], pitch: 55 };
  const sm = shMid(base);
  const g = 9;
  const wr = (s: number): V3 => (hang ? [s * g, sm[1] - 54, sm[2] + 12] : torsoPt(base, 34, 12, s * g));
  const wL = wr(-1), wR = wr(1);
  const hnd = mid3(wL, wR);
  const P: V3 = [0, 6, -112];
  const H: V3 = [0, hnd[1] + 9, hnd[2]];
  const E = v3add(P, v3mul(v3sub(H, P), 1.2));
  const scene = [
    seg(P, E, 5, GRAY),
    seg([-7, E[1], E[2]], [7, E[1], E[2]], 24, FURN2),
    seg([-11, H[1] - 9, H[2]], [11, H[1] - 9, H[2]], 3.5, GRAY),
    seg([0, H[1], H[2]], [0, H[1] - 9, H[2]], 3, GRAY),
    seg([0, 0, P[2]], [0, 8, P[2]], 9),
  ];
  return {
    ...base,
    armL: { wrist: wL, pole: [-0.35, 0.4, -1] }, armR: { wrist: wR, pole: [0.35, 0.4, -1] },
    legL: { ankle: [-22, ANKLE_H, 0], pole: [-0.25, 0.25, 1] }, legR: { ankle: [22, ANKLE_H, 0], pole: [0.25, 0.25, 1] },
    scene,
  };
}
const FURN2 = '#4B544E';

/** Meadows row: landmine bar runs along x, hand on the sleeve end. */
function meadowsFrame(label: string, phase: Ph, hang: boolean): Frame {
  const base: Frame = { label, phase, hip: [0, 76, -26], pitch: 52, twist: -8 };
  const sm = shMid(base);
  const shR = bodyFrame(base).shoulderR;
  const wR: V3 = hang ? [shR[0] + 6, shR[1] - 55, shR[2] + 10] : torsoPt(base, 30, 6, 26);
  void sm;
  const P: V3 = [104, 6, wR[2]];
  const E = v3add(P, v3mul(v3sub([wR[0] + 4, wR[1] - 2, wR[2]], P), 1.12));
  const scene = [
    seg(P, E, 5, GRAY),
    seg([E[0], E[1], E[2] - 8], [E[0], E[1], E[2] + 8], 4, GRAY),
    seg([E[0] + 6, E[1], E[2]], [E[0] - 6, E[1], E[2]], 22, FURN2),
    seg([P[0], 0, P[2]], [P[0], 8, P[2]], 9),
  ];
  const kn = torsoPt(base, 0, 0);
  void kn;
  return {
    ...base,
    armR: { wrist: wR, pole: [0.3, 0.3, -1] },
    armL: { wrist: [-30, 58, -2], pole: [-0.6, 0.1, -0.3] },
    legL: { ankle: [-18, ANKLE_H, 24], pole: [-0.2, 0.3, 1] },
    legR: { ankle: [20, ANKLE_H, -26], pole: [0.25, 0.3, 1] },
    scene,
  };
}

// ---------------------------------------------------------------- single-arm bench row
function benchRowFrame(label: string, phase: Ph, hang: boolean, kind: 'db'): Frame {
  void kind;
  const hz = -26;
  const base: Frame = { label, phase, hip: [0, 76, hz], pitch: 80 };
  const b = bodyFrame(base);
  const shR = b.shoulderR;
  const benchY = 21;
  const wR: V3 = hang ? [shR[0] + 2, shR[1] - 56, shR[2] + 6] : torsoPt(base, 30, 6, 24);
  const wL: V3 = [-16, benchY + 12, b.shoulderL[2] + 2];
  const scene: SceneSeg[] = [
    seg([-16, benchY, -58], [-16, benchY, 54], 22),
    seg([-16, 0, -54], [-16, benchY, -54], 5),
    seg([-16, 0, 50], [-16, benchY, 50], 5),
    ...db(wR),
  ];
  return {
    ...base,
    armR: { wrist: wR, pole: hang ? [0.2, 0, -1] : [0.2, 0.5, -1] },
    armL: { wrist: wL, pole: [-0.3, 0.2, -0.4] },
    legL: { ankle: [-12, benchY + 15, hz - 34], pole: [0.1, -0.6, 0.7] },
    legR: { ankle: [24, ANKLE_H, hz + 4], pole: [0.3, 0.2, 1] },
    scene,
  };
}

// ---------------------------------------------------------------- seated cable rows
interface SeatRowO { label: string; phase: Ph; kind: Handle; g: number; end: boolean; wideElbow?: boolean }
const SR_HIP: V3 = [0, 46, -44];
const SR_PULLEY: V3 = [0, 22, 92];
function seatedCableFrame(o: SeatRowO): Frame {
  const base: Frame = { label: o.label, phase: o.phase, hip: SR_HIP, pitch: o.end ? -6 : 16 };
  const sm = shMid(base);
  const wr = (s: number): V3 => (o.end ? torsoPt(base, o.wideElbow ? 44 : 26, o.wideElbow ? 12 : 14, s * o.g) : [s * o.g, sm[1] - 6, sm[2] + 56]);
  const wl = wr(-1), wrr = wr(1);
  const pole = (s: number): V3 => (o.wideElbow ? [s * 1, 0.2, -0.5] : [s * 0.2, 0.1, -1]);
  const scene: SceneSeg[] = [
    ...seat(34, -58, -30), seg([0, 4, 50], [0, 40, 56], 6), seg([-26, 22, 53], [26, 22, 53], 6),
    seg([0, 0, 96], [0, 34, 96], 10),
    ...handle(o.kind, wl, wrr, SR_PULLEY),
  ];
  return {
    ...base,
    armL: { wrist: wl, pole: pole(-1) }, armR: { wrist: wrr, pole: pole(1) },
    legL: { ankle: [-13, 26, 44], pole: [-0.1, 1, 0.3] }, legR: { ankle: [13, 26, 44], pole: [0.1, 1, 0.3] },
    scene,
  };
}

// ---------------------------------------------------------------- lat pulldowns
interface PdO { label: string; phase: Ph; kind: Handle; g: number; bottom: boolean; t?: number; f?: number; pole?: (s: number) => V3 }
const PD_HIP: V3 = [0, 46, -24];
const PD_PULLEY: V3 = [0, 192, 24];
function pulldownFrame(o: PdO): Frame {
  const base: Frame = { label: o.label, phase: o.phase, hip: PD_HIP, pitch: o.bottom ? -14 : -4 };
  const sm = shMid(base);
  const wr = (s: number): V3 => {
    if (o.bottom) return torsoPt(base, o.t ?? 50, o.f ?? 13, s * o.g);
    const dx = o.g - 18;
    const dz = 6;
    const dy = Math.sqrt(Math.max(0, 59 * 59 - dx * dx - dz * dz));
    return [s * o.g, sm[1] + dy, sm[2] + dz];
  };
  const wl = wr(-1), wrr = wr(1);
  const pole = o.pole ?? ((s: number): V3 => [s * 0.5, -1, o.bottom ? -0.5 : -0.1]);
  const scene: SceneSeg[] = [
    ...seat(34, -48, -10), seg([-20, 62, 14], [20, 62, 14], 10), seg([0, 62, 14], [0, 62, 14], 10),
    post(-54, -56), post(54, -56), seg([-54, 192, -56], [54, 192, -56], 6), seg([0, 192, -56], PD_PULLEY, 6),
    ...handle(o.kind, wl, wrr, PD_PULLEY),
  ];
  return {
    ...base,
    armL: { wrist: wl, pole: pole(-1) }, armR: { wrist: wrr, pole: pole(1) },
    legL: { ankle: [-17, ANKLE_H, 22], pole: [-0.15, 1, 0.6] }, legR: { ankle: [17, ANKLE_H, 22], pole: [0.15, 1, 0.6] },
    scene,
  };
}

// ---------------------------------------------------------------- straight-arm pulldown (standing, high pulley)
const SA_PULLEY: V3 = [0, 194, 74];
function straightArmFrame(label: string, phase: Ph, a: number): Frame {
  const base: Frame = { label, phase, hip: [0, 80, -10], pitch: 18 };
  const sm = shMid(base);
  const wr = (s: number): V3 => [s * 18, sm[1] - 58 * Math.cos(rad(a)), sm[2] + 58 * Math.sin(rad(a))];
  const wl = wr(-1), wrr = wr(1);
  return {
    ...base,
    armL: { wrist: wl, pole: [-0.3, 0.2, 0.2] }, armR: { wrist: wrr, pole: [0.3, 0.2, 0.2] },
    legL: { ankle: [-14, ANKLE_H, 0], pole: [-0.2, 0.2, 1] }, legR: { ankle: [14, ANKLE_H, 0], pole: [0.2, 0.2, 1] },
    scene: [post(-40, 78), post(40, 78), seg([-40, 194, 78], [40, 194, 78], 6), ...handle('bar', wl, wrr, SA_PULLEY)],
  };
}
/** Single-arm circular pulldown: arm angles (flex/abd from the torso frame). */
function armDir(f: Frame, side: 1 | -1, flex: number, abd: number): V3 {
  const b = bodyFrame(f);
  const vx = Math.sin(rad(abd)), vy = -Math.cos(rad(abd));
  const y2 = vy * Math.cos(rad(flex));
  const z2 = -vy * Math.sin(rad(flex));
  return [
    b.lat[0] * side * vx + b.up[0] * y2 + b.fwd[0] * z2,
    b.lat[1] * side * vx + b.up[1] * y2 + b.fwd[1] * z2,
    b.lat[2] * side * vx + b.up[2] * y2 + b.fwd[2] * z2,
  ];
}
const CP_PULLEY: V3 = [34, 192, 60];
function circularFrame(label: string, phase: Ph, flex: number, abd: number, elbowCut: number): Frame {
  const base: Frame = { label, phase, hip: [0, 80, -8], pitch: 14 };
  const shR = bodyFrame(base).shoulderR;
  const L = 58 - elbowCut;
  const wR = v3add(shR, v3mul(armDir(base, 1, flex, abd), L));
  return {
    ...base,
    armR: { wrist: wR, pole: [0.5, -0.4, -0.5] },
    armL: { wrist: [-26, 70, -6], pole: [-0.4, -0.2, -0.5] },
    legL: { ankle: [-16, ANKLE_H, 10], pole: [-0.2, 0.2, 1] }, legR: { ankle: [16, ANKLE_H, -14], pole: [0.2, 0.2, 1] },
    scene: [post(34, 64), seg([34, 192, 64], CP_PULLEY, 6), ...handle('single', wR, wR, CP_PULLEY)],
  };
}

// ---------------------------------------------------------------- pull-ups
interface PuO { label: string; phase: Ph; g: number; top: boolean; grip: 'pro' | 'sup' | 'neu'; wideFlare?: boolean; assist?: boolean }
const BAR_Y = 170;
function pullFrame(o: PuO): Frame {
  const dx = o.g - 18;
  const shY = o.top ? BAR_Y - 13 : BAR_Y - Math.sqrt(59.5 * 59.5 - dx * dx - 4);
  const shZ = o.top ? -10 : -2;
  const pitch = o.top ? -6 : 0;
  const up: V3 = [0, Math.cos(rad(pitch)), Math.sin(rad(pitch))];
  const hip: V3 = [0, shY - up[1] * 58, shZ - up[2] * 58];
  const wz = o.grip === 'neu' ? 0 : 0;
  const wl: V3 = [-o.g, BAR_Y, wz], wrr: V3 = [o.g, BAR_Y, wz];
  const pole = (s: number): V3 => (o.top ? (o.wideFlare ? [s * 1, -0.5, -0.1] : o.grip === 'sup' ? [s * 0.1, -1, -0.5] : [s * 0.4, -1, -0.3]) : [s * 0.2, -1, -0.1]);
  const scene: SceneSeg[] = [post(-70, 0, BAR_Y), post(70, 0, BAR_Y)];
  if (o.grip === 'neu') {
    scene.push(seg([-o.g, BAR_Y - 3, -10], [-o.g, BAR_Y - 3, 10], 5, GRAY), seg([o.g, BAR_Y - 3, -10], [o.g, BAR_Y - 3, 10], 5, GRAY));
  }
  let legs: Pick<Frame, 'legL' | 'legR'>;
  if (o.assist) {
    const ky = hip[1] - 41;
    const pz = hip[2] + 6;
    legs = {
      legL: { ankle: [-9, ky + 4, pz - 40], pole: [0, -1, 0.3] }, legR: { ankle: [9, ky + 4, pz - 40], pole: [0, -1, 0.3] },
    };
    scene.push(seg([-20, ky - 7, pz], [20, ky - 7, pz], 12), seg([0, ky - 7, pz - 34], [0, ky - 7, pz + 6], 12), seg([0, 0, pz + 12], [0, ky - 7, pz + 12], 9), seg([0, 0, -60], [0, 130, -60], 8));
  } else {
    legs = {
      legL: { ankle: [-5, hip[1] - 44, hip[2] - 30], pole: [-0.1, -0.3, 1] }, legR: { ankle: [5, hip[1] - 44, hip[2] - 30], pole: [0.1, -0.3, 1] },
    };
  }
  return {
    label: o.label, phase: o.phase, hip, pitch,
    armL: { wrist: wl, pole: pole(-1) }, armR: { wrist: wrr, pole: pole(1) },
    ...legs, neck: o.top ? 8 : 0,
    prop: 'pullup_bar', propA: [-62, BAR_Y, 0], propB: [62, BAR_Y, 0], scene,
  };
}

// ---------------------------------------------------------------- machine rows (seated, chest pad)
interface MrO { label: string; phase: Ph; g: number; mode: 'high' | 'seated' | 'incline'; end: boolean }
const MR_HIP: V3 = [0, 46, -50];
function machineRowFrame(o: MrO): Frame {
  const pitch = o.mode === 'incline' ? 30 : o.mode === 'high' ? -4 : 4;
  const base: Frame = { label: o.label, phase: o.phase, hip: o.mode === 'incline' ? [0, 48, -56] : MR_HIP, pitch };
  const sm = shMid(base);
  let wr: (s: number) => V3;
  if (o.end) wr = (s) => torsoPt(base, o.mode === 'high' ? 48 : o.mode === 'seated' ? 40 : 36, o.mode === 'incline' ? 6 : 13, s * o.g);
  else if (o.mode === 'high') wr = (s) => [s * o.g, sm[1] + 26, sm[2] + 44];
  else if (o.mode === 'seated') wr = (s) => [s * o.g, sm[1] - 12, sm[2] + 55];
  else wr = (s) => [s * o.g, sm[1] - 48, sm[2] + 28];
  const wl = wr(-1), wrr = wr(1);
  const padA = torsoPt(base, o.mode === 'incline' ? 14 : 26, 17);
  const padB = torsoPt(base, o.mode === 'incline' ? 54 : 58, 17);
  const piv = (s: number): V3 => [s * 40, o.mode === 'high' ? 150 : o.mode === 'seated' ? 100 : 40, 80];
  const scene: SceneSeg[] = [
    ...seat(34, -66, -36), seg(padA, padB, 15), seg([0, 0, padA[2]], [0, padA[1] - 4, padA[2]], 8),
    seg([0, 0, 90], [0, 168, 90], 8),
    seg(piv(-1), wl, 5, GRAY), seg(piv(1), wrr, 5, GRAY),
    seg(wl, v3add(wl, [0, 0, 0]), 8, GRAY), seg(wrr, v3add(wrr, [0, 0, 0]), 8, GRAY),
  ];
  const pole = (s: number): V3 => (o.mode === 'high' ? [s * 0.4, -0.6, -1] : [s * 0.35, 0.2, -1]);
  return {
    ...base,
    armL: { wrist: wl, pole: pole(-1) }, armR: { wrist: wrr, pole: pole(1) },
    legL: { ankle: [-15, ANKLE_H, base.hip[2] + 40], pole: [-0.1, 1, 0.3] }, legR: { ankle: [15, ANKLE_H, base.hip[2] + 40], pole: [0.1, 1, 0.3] },
    scene,
  };
}

// ---------------------------------------------------------------- chest-supported dumbbell row (prone on incline bench)
function csDbFrame(label: string, phase: Ph, top: boolean): Frame {
  const base: Frame = { label, phase, hip: [0, 52, -34], pitch: 50 };
  const sm = shMid(base);
  const wr = (s: number): V3 => (top ? torsoPt(base, 34, 3, s * 26) : [s * 16, sm[1] - 56, sm[2] + 14]);
  const wl = wr(-1), wrr = wr(1);
  const a = torsoPt(base, 10, 15), b = torsoPt(base, 48, 15);
  return {
    ...base,
    armL: { wrist: wl, pole: [-0.5, 0.6, -1] }, armR: { wrist: wrr, pole: [0.5, 0.6, -1] },
    legL: { ankle: [-22, ANKLE_H, -92], pole: [-0.2, 0.5, 0.3] }, legR: { ankle: [22, ANKLE_H, -92], pole: [0.2, 0.5, 0.3] },
    prop: 'dumbbell', neck: 14,
    scene: [seg(a, b, 18), seg([0, 0, a[2]], [0, a[1], a[2]], 6), seg([-16, 0, a[2] - 10], [16, 0, a[2] - 10], 5), seg([0, 0, b[2]], [0, b[1], b[2]], 6)],
  };
}

// ---------------------------------------------------------------- inverted row
const IR_BAR_Y = 92;
function invertedFrame(label: string, phase: Ph, theta: number, g: number, wrapZ: number): Frame {
  const d: V3 = [0, Math.sin(rad(theta)), -Math.cos(rad(theta))];
  const ankZ = 142 * Math.cos(rad(theta)) + wrapZ;
  const ank: V3 = [0, ANKLE_H, ankZ];
  const hip = v3add(ank, v3mul(d, 84));
  const sm = v3add(ank, v3mul(d, 142));
  const top = theta > 20;
  return {
    label, phase, hip, pitch: -(90 - theta), neck: -6,
    armL: { wrist: [-g, IR_BAR_Y, wrapZ], pole: [-0.5, -1, top ? 0.2 : 0] }, armR: { wrist: [g, IR_BAR_Y, wrapZ], pole: [0.5, -1, top ? 0.2 : 0] },
    legL: { ankle: [-10, ANKLE_H, ankZ], pole: [0, 1, 0] }, legR: { ankle: [10, ANKLE_H, ankZ], pole: [0, 1, 0] },
    prop: 'barbell', propA: [-g - 14, IR_BAR_Y, wrapZ], propB: [g + 14, IR_BAR_Y, wrapZ],
    scene: [seg([-46, 0, wrapZ], [-46, IR_BAR_Y + 14, wrapZ], 6), seg([46, 0, wrapZ], [46, IR_BAR_Y + 14, wrapZ], 6), seg([-46, IR_BAR_Y + 14, wrapZ], [46, IR_BAR_Y + 14, wrapZ], 5)],
    ...(void sm, {}),
  };
}

// ---------------------------------------------------------------- rack pull
function rackFrame(label: string, phase: Ph, lock: boolean): Frame {
  const hip: V3 = lock ? [0, 85, -2] : [0, 72, -36];
  const base: Frame = { label, phase, hip, pitch: lock ? 0 : 52 };
  const sm = shMid(base);
  const wy = lock ? 86 : 52;
  const wz = lock ? hip[2] + 14 : sm[2] + 2;
  const posts = [post(-58, 8, 120), post(58, 8, 120), seg([-58, 41, 8], [-34, 41, 8], 5), seg([58, 41, 8], [34, 41, 8], 5)];
  return {
    ...base,
    armL: { wrist: [-20, wy, wz], pole: [-0.3, 0, -1] }, armR: { wrist: [20, wy, wz], pole: [0.3, 0, -1] },
    legL: { ankle: [-16, ANKLE_H, 0], pole: [-0.2, 0.2, 1] }, legR: { ankle: [16, ANKLE_H, 0], pole: [0.2, 0.2, 1] },
    prop: 'barbell', scene: posts,
  };
}

// ---------------------------------------------------------------- 45-degree hyperextension
function hyperFrame(label: string, phase: Ph, pitch: number): Frame {
  const hip: V3 = [0, 104, 0];
  const ank: V3 = [0, hip[1] + 59, -59];
  const dir: V3 = [0, 0.707, -0.707]; // along the legs
  const n: V3 = [0, -0.707, -0.707]; // ventral side (toward the bench)
  const padTop = v3add(hip, v3add(v3mul(dir, -4), v3mul(n, 15)));
  const padBot = v3add(ank, v3add(v3mul(dir, 6), v3mul(n, 15)));
  const base: Frame = { label, phase, hip, pitch };
  const ch = (s: number): V3 => torsoPt(base, 48, 6, s * 7);
  const rollA = v3add(ank, v3mul(n, -8));
  return {
    ...base, neck: 0,
    armL: { wrist: ch(-1), pole: [-1, -0.3, 0.3] }, armR: { wrist: ch(1), pole: [1, -0.3, 0.3] },
    legL: { ankle: [-10, ank[1], ank[2]], pole: [0, 0, 1] }, legR: { ankle: [10, ank[1], ank[2]], pole: [0, 0, 1] },
    scene: [
      seg(padBot, padTop, 28), seg([0, 0, padTop[2] + 4], [0, padTop[1] - 6, padTop[2] + 4], 8), seg([0, 0, padBot[2]], [0, padBot[1], padBot[2]], 8),
      seg([-20, rollA[1], rollA[2]], [20, rollA[1], rollA[2]], 10), seg([-30, 0, -40], [30, 0, -40], 5),
    ],
  };
}

// ---------------------------------------------------------------- superman (prone)
function supermanFrame(label: string, phase: Ph, lift: boolean): Frame {
  const hip: V3 = [0, 9, -122];
  const pitch = lift ? 76 : 90;
  const base: Frame = { label, phase, hip, pitch };
  const sm = shMid(base);
  const ele = lift ? 24 : 0;
  const wr = (s: number): V3 => [s * 14, lift ? sm[1] + 52 * Math.sin(rad(ele)) : 7, sm[2] + 52 * Math.cos(rad(ele))];
  const lz = lift ? 20 : 0;
  return {
    ...base, neck: lift ? 0 : 0,
    armL: { wrist: wr(-1), pole: [-0.2, 1, 0] }, armR: { wrist: wr(1), pole: [0.2, 1, 0] },
    legL: { ankle: [-8, 8 + lz, hip[2] - 78], pole: [0, 1, 0] }, legR: { ankle: [8, 8 + lz, hip[2] - 78], pole: [0, 1, 0] },
    scene: [],
  };
}
void bench;

// ================================================================ EXERCISES
const LIB: LibraryExercise[] = [];
const add = (e: LibraryExercise) => { LIB.push(e); };

// ---- hinged rows
add({
  id: 'pendlay-row', name: 'Pendlay Row', group: 'Back', secondaryGroups: ['Biceps', 'Hamstrings', 'Forearms'],
  equipment: 'Barbell', difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Dead-Stop Barbell Row', 'Barbell Row From Floor'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'lower_back', 'hamstrings'] },
  start: 'Stand with the bar over mid-foot, hinge until your torso is roughly parallel to the floor, and grip the bar just outside your knees with arms straight. The bar rests fully on the floor.',
  steps: [
    'Brace your abs, pull your shoulder blades slightly back and keep your spine flat.',
    'Explosively row the bar from the floor to your lower chest or upper abdomen, driving elbows up and back.',
    'Touch the bar to your torso without lifting your chest.',
    'Lower the bar under control until it comes to a complete stop on the floor.',
    'Reset your brace, then start the next rep from the dead stop.',
  ],
  technique: ['Torso stays parallel to the floor for the whole set; hips do not rise as the bar leaves the floor.', 'Every rep starts from a dead stop, so no stretch-reflex or momentum carries over.', 'Row in a straight line from mid-foot to lower sternum.'],
  breathing: 'Take a breath and brace before each pull; exhale as the bar touches your torso, then reset your breath on the floor.',
  mistakes: ['Standing the torso up to heave the bar higher', 'Bouncing the bar off the floor instead of pausing', 'Rounding the lower back at the bottom', 'Yanking the bar to the throat instead of the lower chest'],
  safety: ['Use a weight that lets you keep a flat back on every rep.', 'Use bumper or full-size plates so the bar starts at the right height.', 'Keep collars on the sleeves.'],
  sets: 4, reps: '5-8', rest: 120,
  related: ['bent-over-barbell-row', 'underhand-barbell-row', 'rack-pull', 't-bar-row'],
  views: renderViews([
    hingeRow({ label: 'Bar On Floor', phase: 'Setup', pitch: 88, hip: [0, 70, -36], ankZ: 10, grip: 28, hangY: 13, prop: 'barbell' }),
    hingeRow({ label: 'Bar To Lower Chest', phase: 'Concentric', pitch: 88, hip: [0, 70, -36], ankZ: 10, grip: 28, pull: { t: 46, f: 12 }, pole: (s) => [s * 0.6, 0.7, -1], prop: 'barbell' }),
  ], { frontTilt: 0.3, sideShift: -12 }),
});

add({
  id: 'underhand-barbell-row', name: 'Underhand Barbell Row', group: 'Back', secondaryGroups: ['Biceps', 'Forearms'],
  equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Reverse-Grip Barbell Row', 'Yates Row', 'Supinated Barbell Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'lower_back', 'forearms'] },
  start: 'Hinge forward to about 60 degrees with a flat back and knees soft, holding the bar with an underhand, shoulder-width grip hanging below your shoulders.',
  steps: [
    'Brace your core and set your shoulder blades down and back.',
    'Pull the bar toward your lower stomach, keeping your elbows tight to your ribs.',
    'Squeeze your lats at the top with the bar touching your abdomen.',
    'Lower the bar until your arms are straight without letting your torso drop.',
  ],
  technique: ['The supinated grip keeps elbows close to the body, shifting emphasis to lower lats and biceps.', 'Keep a slightly more upright torso than a pronated row so the bar path stays near your thighs.', 'Pull with the elbows, not the hands.'],
  breathing: 'Inhale and brace at the bottom; exhale as you pull the bar into your stomach.',
  mistakes: ['Jerking the torso upright to move the weight', 'Letting the elbows flare wide', 'Rounding the back when the bar is lowered', 'Gripping too wide, losing the tucked elbow path'],
  safety: ['Keep wrists neutral; do not let the bar roll back in the hands.', 'Lighten the load if you feel your lower back taking over.'],
  sets: 4, reps: '8-10', rest: 90,
  related: ['bent-over-barbell-row', 'pendlay-row', 'bent-over-dumbbell-row', 'reverse-grip-lat-pulldown'],
  views: renderViews([
    hingeRow({ label: 'Arms Extended', phase: 'Setup', pitch: 60, hip: [0, 76, -34], ankZ: 8, grip: 15, prop: 'barbell', pole: (s) => [s * 0.1, 0, -1] }),
    hingeRow({ label: 'Bar To Stomach', phase: 'Concentric', pitch: 60, hip: [0, 76, -34], ankZ: 8, grip: 15, pull: { t: 22, f: 12 }, prop: 'barbell', pole: (s) => [s * 0.1, 0.1, -1] }),
  ], { frontTilt: 0.2, sideShift: -8 }),
});

add({
  id: 'bent-over-dumbbell-row', name: 'Bent-Over Dumbbell Row', group: 'Back', secondaryGroups: ['Biceps', 'Forearms'],
  equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Row',
  aliases: ['Two-Arm Dumbbell Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'lower_back', 'forearms'] },
  start: 'Stand with feet hip-width, hinge at the hips to about 60 degrees with a flat back and a soft knee bend, and let a dumbbell hang in each hand with palms facing each other.',
  steps: [
    'Brace your core and keep your neck in line with your spine.',
    'Row both dumbbells toward your lower ribs, leading with the elbows.',
    'Pause with your shoulder blades squeezed together.',
    'Lower the dumbbells until your arms are fully extended, keeping the torso still.',
  ],
  technique: ['Neutral grip keeps elbows about 30-45 degrees from the torso.', 'Hold the hinge angle fixed; only the arms move.', 'Eyes on a spot a metre or so ahead of your feet.'],
  breathing: 'Exhale as you row up; inhale as the weights lower.',
  mistakes: ['Standing up as the weights rise', 'Rounding the upper back', 'Shrugging the shoulders toward the ears', 'Swinging with momentum'],
  safety: ['Keep a slight knee bend to protect the lower back.', 'Choose dumbbells you can control for the whole range.'],
  sets: 3, reps: '8-12', rest: 75,
  related: ['bent-over-barbell-row', 'single-arm-dumbbell-row', 'chest-supported-dumbbell-row', 'underhand-barbell-row'],
  views: renderViews([
    hingeRow({ label: 'Arms Hanging', phase: 'Setup', pitch: 60, hip: [0, 76, -34], ankZ: 8, grip: 16, prop: 'dumbbell', pole: (s) => [s * 0.3, 0, -1] }),
    hingeRow({ label: 'Elbows Back', phase: 'Concentric', pitch: 60, hip: [0, 76, -34], ankZ: 8, grip: 20, pull: { t: 24, f: 8 }, prop: 'dumbbell', pole: (s) => [s * 0.45, 0.4, -1] }),
  ], { frontTilt: 0.2, sideShift: -8 }),
});

add({
  id: 'single-arm-dumbbell-row', name: 'Single-Arm Dumbbell Row', group: 'Back', secondaryGroups: ['Biceps', 'Shoulders', 'Forearms'],
  equipment: 'Dumbbell & Flat Bench', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Row',
  aliases: ['One-Arm Dumbbell Row', 'Bench-Supported Dumbbell Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'shoulders', 'forearms'] },
  start: 'Place one hand and the same-side knee on a flat bench, with the other foot on the floor. Keep your back flat and parallel to the floor and hold a dumbbell hanging straight below the shoulder.',
  steps: [
    'Brace your core and let the shoulder blade reach slightly forward at the bottom.',
    'Pull the dumbbell toward your hip, driving the elbow past your torso.',
    'Pause at the top with your shoulder blade pulled back and the lat squeezed.',
    'Lower slowly until the arm is straight and the lat is stretched.',
  ],
  technique: ['Keep the torso level; do not twist toward the working arm.', 'Think of pulling the elbow to the ceiling, not curling the weight.', 'The dumbbell travels in a slight arc from below the shoulder to the hip.'],
  breathing: 'Exhale as you row up; inhale on the lowering phase.',
  mistakes: ['Rotating the torso to heave the weight up', 'Pulling the dumbbell to the chest instead of the hip', 'Letting the lower back sag', 'Shrugging into the ear'],
  safety: ['Keep the supporting hand and knee firmly on the bench.', 'Set the dumbbell down carefully rather than dropping it.'],
  sets: 3, reps: '8-12 per side', rest: 75,
  related: ['bent-over-dumbbell-row', 'single-arm-cable-row', 'meadows-row', 'chest-supported-dumbbell-row'],
  views: renderViews([
    benchRowFrame('Arm Extended', 'Setup', true, 'db'),
    benchRowFrame('Dumbbell To Hip', 'Concentric', false, 'db'),
  ], { frontTilt: 0.3, sideShift: 6 }),
});

add({
  id: 't-bar-row', name: 'T-Bar Row', group: 'Back', secondaryGroups: ['Biceps', 'Forearms', 'Hamstrings'],
  equipment: 'Landmine', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Landmine T-Bar Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'lower_back', 'forearms'] },
  start: 'Straddle a landmine bar with a V-handle under it, feet shoulder-width and knees bent, hinged to about 50-55 degrees with a flat back and arms hanging straight.',
  steps: [
    'Brace your core and set your shoulder blades back and down.',
    'Pull the handle toward your lower chest, driving the elbows back along your ribs.',
    'Squeeze your mid-back for a beat at the top.',
    'Lower the plates under control until the arms are fully extended.',
  ],
  technique: ['The neutral grip lets the elbows travel close to the body for a heavy, thick-back pull.', 'Torso angle stays constant; do not let the hips shoot back or the chest rise.', 'Keep the plates from touching the floor between reps.'],
  breathing: 'Brace before pulling, exhale at the top, inhale as you lower.',
  mistakes: ['Using body English to swing the bar up', 'Rounding the lower back at the bottom', 'Cutting the range short', 'Standing too upright so the lats are not loaded'],
  safety: ['Make sure the landmine sleeve is secure and the bar cannot slip.', 'Keep a soft knee bend and a flat back; reduce load if your form breaks.'],
  sets: 4, reps: '8-10', rest: 90,
  related: ['bent-over-barbell-row', 'meadows-row', 'machine-chest-supported-row', 'pendlay-row'],
  views: renderViews([tbarFrame('Arms Extended', 'Setup', true), tbarFrame('Handle To Chest', 'Concentric', false)], { frontTilt: 0.2, sideShift: 24 }),
});

add({
  id: 'meadows-row', name: 'Meadows Row', group: 'Back', secondaryGroups: ['Biceps', 'Shoulders', 'Forearms'],
  equipment: 'Landmine', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Landmine Single-Arm Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'shoulders', 'forearms'] },
  start: 'Stand perpendicular to a landmine bar in a staggered stance, hinge to about 50 degrees, and grip the sleeve end of the bar with the near hand while the other hand braces on your thigh.',
  steps: [
    'Keep the torso set and let the arm hang fully straight so the lat stretches.',
    'Row the sleeve toward your hip, driving the elbow up and slightly flared.',
    'Squeeze the lat at the top without rotating your shoulders.',
    'Lower slowly until the arm is straight again.',
  ],
  technique: ['The arc of the bar gives resistance that is hardest at the top, a different feel from a dumbbell row.', 'Stay square to the floor; resist twisting toward the bar.', 'Use an overhand grip on the thick sleeve for extra forearm work.'],
  breathing: 'Exhale as you row; inhale as you lower.',
  mistakes: ['Opening the torso up to swing the bar', 'Standing too upright', 'Letting the hips drift forward', 'Rowing straight up the chest instead of toward the hip'],
  safety: ['Make sure the landmine anchor is stable and the bar sleeve is secure.', 'Keep your supporting hand planted and your back flat.'],
  sets: 3, reps: '8-12 per side', rest: 75,
  related: ['t-bar-row', 'single-arm-dumbbell-row', 'single-arm-cable-row', 'bent-over-dumbbell-row'],
  views: renderViews([meadowsFrame('Arm Extended', 'Setup', true), meadowsFrame('Sleeve To Hip', 'Concentric', false)], { frontTilt: 0.2 }),
});

add({
  id: 'rack-pull', name: 'Rack Pull', group: 'Back', secondaryGroups: ['Glutes', 'Hamstrings', 'Forearms'],
  equipment: 'Barbell & Power Rack', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Deadlift',
  aliases: ['Pin Pull', 'Block Pull'],
  muscles: { primary: ['upper_back', 'traps', 'glutes'], secondary: ['lower_back', 'hamstrings', 'lats', 'forearms', 'quads'] },
  start: 'Set the bar on the pins just below knee height. Stand with feet hip-width and the bar over mid-foot, hinge down, grip just outside the knees, flatten your back and take the slack out of the bar.',
  steps: [
    'Brace hard, pull your chest up and wedge the lats against the bar.',
    'Drive your feet through the floor and extend your hips and knees together.',
    'Stand tall at lockout with glutes squeezed and the bar close to your thighs.',
    'Hinge back and lower the bar under control until it rests on the pins, then reset.',
  ],
  technique: ['The shortened range lets you overload the upper back and lockout.', 'Keep the bar dragging up your thighs.', 'Finish with hips, not by leaning back.'],
  breathing: 'Inhale and brace before each rep; exhale after lockout or hold the brace to the top for heavy sets.',
  mistakes: ['Hyperextending the lower back at lockout', 'Letting the bar drift forward of the shins', 'Jerking the bar off the pins with slack in the arms', 'Using straps and loading so heavy that form breaks'],
  safety: ['Set the safeties and pins securely and check that the bar sits level.', 'Do not bounce the bar off the pins.', 'Use a belt and collars on heavy sets.'],
  sets: 4, reps: '3-6', rest: 150,
  related: ['conventional-deadlift', 'romanian-deadlift', 'pendlay-row', 'barbell-shrug'],
  views: renderViews([rackFrame('Bar On Pins', 'Setup', false), rackFrame('Lockout', 'Concentric', true)], { frontTilt: 0, sideShift: 10 }),
});

// ---- seated cable rows
add({
  id: 'seated-cable-row', name: 'Seated Cable Row', group: 'Back', secondaryGroups: ['Biceps', 'Forearms'],
  equipment: 'Cable & V-Handle', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Low Cable Row', 'Seated Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'lower_back', 'forearms'] },
  start: 'Sit at a low-pulley station with feet on the platform and knees slightly bent. Hold a close-grip V-handle with arms extended and your torso tall, leaning forward only slightly.',
  steps: [
    'Brace your core and sit tall with the chest lifted.',
    'Pull the handle to your lower ribs, driving the elbows straight back along your sides.',
    'Squeeze your shoulder blades together and pause briefly.',
    'Extend your arms slowly and let the shoulder blades protract without rounding your spine.',
  ],
  technique: ['Torso stays nearly upright; a small lean back of a few degrees at the finish is the limit.', 'Neutral V-grip keeps elbows tucked for a lat-dominant pull.', 'Initiate the pull by drawing the shoulder blades down and back.'],
  breathing: 'Exhale as you pull to the torso; inhale as the handle returns.',
  mistakes: ['Rocking the torso back and forth to move the weight', 'Shrugging the shoulders up toward the ears', 'Rounding the back during the stretch', 'Stopping the pull short of the torso'],
  safety: ['Keep knees slightly bent and do not lock them.', 'Use a weight you can control in the stretch without being pulled out of position.'],
  sets: 3, reps: '10-12', rest: 75,
  related: ['wide-grip-seated-cable-row', 'seated-machine-row', 'single-arm-cable-row', 'bent-over-barbell-row'],
  views: renderViews([
    seatedCableFrame({ label: 'Arms Extended', phase: 'Setup', kind: 'v', g: 6, end: false }),
    seatedCableFrame({ label: 'Handle To Ribs', phase: 'Concentric', kind: 'v', g: 6, end: true }),
  ], { sideShift: 0 }),
});

add({
  id: 'wide-grip-seated-cable-row', name: 'Wide-Grip Seated Cable Row', group: 'Back', secondaryGroups: ['Shoulders', 'Biceps', 'Forearms'],
  equipment: 'Cable & Straight Bar', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Wide Cable Row', 'Seated Wide-Grip Row'],
  muscles: { primary: ['upper_back', 'traps'], secondary: ['lats', 'shoulders', 'biceps', 'forearms'] },
  start: 'Sit at a low cable station with feet braced and a long straight bar held overhand with hands well outside shoulder width. Arms are extended and torso is upright.',
  steps: [
    'Lift your chest and set your shoulder blades.',
    'Pull the bar to your upper abdomen, with elbows flared out about 70-80 degrees from your torso.',
    'Squeeze the rear delts and mid-back for a one-second hold.',
    'Return the bar slowly with control until the arms are straight.',
  ],
  technique: ['The wide overhand grip and flared elbows bias the rhomboids, mid-traps and rear delts rather than the lower lats.', 'Pull the bar to the lower chest or upper abdomen; keep forearms roughly vertical.', 'Keep the torso still rather than rocking.'],
  breathing: 'Exhale on the pull, inhale on the return.',
  mistakes: ['Leaning back to swing the weight', 'Pulling the bar too low so elbows tuck in', 'Letting the shoulders roll forward in the stretch', 'Using a grip so wide that the range is cut short'],
  safety: ['Keep the spine neutral and avoid rounding when the bar is released forward.', 'Choose a load that lets you finish each rep without leaning.'],
  sets: 3, reps: '10-12', rest: 75,
  related: ['seated-cable-row', 'seated-machine-row', 'face-pull', 'bent-over-barbell-row'],
  views: renderViews([
    seatedCableFrame({ label: 'Arms Extended', phase: 'Setup', kind: 'bar', g: 30, end: false, wideElbow: true }),
    seatedCableFrame({ label: 'Bar To Upper Abs', phase: 'Concentric', kind: 'bar', g: 30, end: true, wideElbow: true }),
  ], { sideShift: 0 }),
});

add({
  id: 'single-arm-cable-row', name: 'Single-Arm Cable Row', group: 'Back', secondaryGroups: ['Biceps', 'Abs & Core', 'Forearms'],
  equipment: 'Cable & D-Handle', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['One-Arm Cable Row', 'Standing Cable Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['biceps', 'obliques', 'traps', 'forearms'] },
  start: 'Stand facing a low pulley in a staggered stance with a slight forward hinge, holding a D-handle in one hand with the arm straight and the other hand free at your side.',
  steps: [
    'Brace your abs and keep your hips and shoulders square.',
    'Pull the handle to your hip, driving the elbow past your torso.',
    'Pause with the shoulder blade drawn back and the lat contracted.',
    'Let the arm extend slowly until the lat is fully stretched.',
  ],
  technique: ['Keep the torso still; the cable will try to pull you forward and rotate you.', 'Row toward the hip rather than the chest to align with the lat fibres.', 'Back foot braced, front knee soft.'],
  breathing: 'Exhale as you pull, inhale on the way out.',
  mistakes: ['Twisting the torso to cheat the weight up', 'Shrugging the shoulder', 'Leaning back at the top', 'Letting the cable yank the shoulder forward at the bottom'],
  safety: ['Use a staggered stance so you do not get pulled off balance.', 'Do not let the handle snap back; control the return.'],
  sets: 3, reps: '10-12 per side', rest: 60,
  related: ['seated-cable-row', 'single-arm-dumbbell-row', 'meadows-row', 'circular-cable-pulldown'],
  views: renderViews([singleCableFrame('Arm Extended', 'Setup', false), singleCableFrame('Handle To Hip', 'Concentric', true)], { sideShift: -4 }),
});

add({
  id: 'seated-machine-row', name: 'Seated Machine Row', group: 'Back', secondaryGroups: ['Biceps', 'Shoulders', 'Forearms'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Chest-Supported Machine Row', 'Horizontal Row Machine'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'shoulders', 'forearms'] },
  start: 'Adjust the seat so the handles line up with the middle of your chest. Sit with your sternum against the pad, feet planted and arms extended to the neutral-grip handles.',
  steps: [
    'Press your chest into the pad and set your shoulder blades.',
    'Pull the handles back until your hands reach your lower ribs.',
    'Squeeze your shoulder blades together for a beat.',
    'Release slowly to a full stretch without lifting off the pad.',
  ],
  technique: ['The pad removes lower-back involvement, so all the work stays in the upper back.', 'Drive with elbows, keep wrists straight and shoulders down.', 'Maintain contact with the pad the entire set.'],
  breathing: 'Exhale as you row, inhale as you return.',
  mistakes: ['Peeling the chest off the pad', 'Shrugging the shoulders', 'Letting the weight stack crash at the end of the rep', 'Short reps that never reach the stretch'],
  safety: ['Set the seat height before loading so your shoulders are not pulled forward.', 'Control the return and do not release the handles suddenly.'],
  sets: 3, reps: '10-12', rest: 75,
  related: ['machine-chest-supported-row', 'seated-cable-row', 'machine-high-row', 't-bar-row'],
  views: renderViews([
    machineRowFrame({ label: 'Arms Extended', phase: 'Setup', g: 14, mode: 'seated', end: false }),
    machineRowFrame({ label: 'Handles To Ribs', phase: 'Concentric', g: 20, mode: 'seated', end: true }),
  ], { sideShift: 0 }),
});

add({
  id: 'machine-high-row', name: 'Machine High Row', group: 'Back', secondaryGroups: ['Shoulders', 'Biceps', 'Forearms'],
  equipment: 'Machine', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Hammer Strength High Row', 'Plate-Loaded High Row'],
  muscles: { primary: ['upper_back', 'lats'], secondary: ['traps', 'shoulders', 'biceps', 'forearms'] },
  start: 'Sit with your chest on the pad and your hands on the high handles, arms extended in front of you at or above shoulder height.',
  steps: [
    'Set your shoulder blades down and back against the pad.',
    'Pull the handles toward your upper chest, driving elbows down and back.',
    'Hold the squeeze at the end of the contraction.',
    'Return slowly until the arms are straight and the upper back is stretched.',
  ],
  technique: ['The pulling path sweeps down and back so it hits upper lats and mid-traps together.', 'Do not lean back to get the handles home.', 'Keep neck long and chin tucked slightly.'],
  breathing: 'Exhale on the pull, inhale on the release.',
  mistakes: ['Shrugging as the handles come in', 'Leaning back so the lats unload', 'Cutting the stretch short', 'Starting the rep with a jerk'],
  safety: ['Adjust the seat so you do not need to reach awkwardly for the handles.', 'Load plates evenly on both sides of a plate-loaded machine.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['seated-machine-row', 'machine-chest-supported-row', 'lat-pulldown', 'face-pull'],
  views: renderViews([
    machineRowFrame({ label: 'Arms Reaching', phase: 'Setup', g: 22, mode: 'high', end: false }),
    machineRowFrame({ label: 'Handles To Chest', phase: 'Concentric', g: 26, mode: 'high', end: true }),
  ], { sideShift: 0 }),
});

add({
  id: 'machine-chest-supported-row', name: 'Machine Chest-Supported Row', group: 'Back', secondaryGroups: ['Biceps', 'Shoulders', 'Forearms'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Incline Machine Row', 'Chest-Supported T-Bar Row Machine'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['traps', 'biceps', 'forearms', 'shoulders'] },
  start: 'Set the chest pad so you lean forward onto it at roughly 30 degrees, with arms hanging forward and down to the low handles.',
  steps: [
    'Brace your chest against the pad with your neck in line with the spine.',
    'Row the handles back, driving your elbows past your torso toward your hips.',
    'Pause at the top with the shoulder blades squeezed.',
    'Lower the handles until your arms are fully straight.',
  ],
  technique: ['The incline pad pins the torso, so every rep is strict.', 'Keep your ribs on the pad and avoid lifting the chest to finish the pull.', 'Neutral-grip handles keep elbows close for a lat emphasis.'],
  breathing: 'Exhale as you row; inhale on the return.',
  mistakes: ['Pushing off the pad with the chest to finish the rep', 'Elbows pulling too high into the shoulders', 'Dropping the weight on the way back', 'Seat set too high so the arms cannot extend'],
  safety: ['Adjust the pad so your shoulders are free to move.', 'Keep your feet on the platform so you cannot slide off the seat.'],
  sets: 3, reps: '8-12', rest: 75,
  related: ['seated-machine-row', 'chest-supported-dumbbell-row', 't-bar-row', 'machine-high-row'],
  views: renderViews([
    machineRowFrame({ label: 'Arms Extended', phase: 'Setup', g: 16, mode: 'incline', end: false }),
    machineRowFrame({ label: 'Elbows Back', phase: 'Concentric', g: 22, mode: 'incline', end: true }),
  ], { frontTilt: 0.2, sideShift: 4 }),
});

add({
  id: 'chest-supported-dumbbell-row', name: 'Chest-Supported Dumbbell Row', group: 'Back', secondaryGroups: ['Biceps', 'Shoulders', 'Forearms'],
  equipment: 'Dumbbell & Incline Bench', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Row',
  aliases: ['Incline Bench Dumbbell Row', 'Prone Dumbbell Row'],
  muscles: { primary: ['upper_back', 'lats'], secondary: ['traps', 'shoulders', 'biceps', 'forearms'] },
  start: 'Lie face down on an incline bench set to about 40-45 degrees with your chest on the pad, feet on the floor, and a dumbbell in each hand hanging straight down.',
  steps: [
    'Retract your shoulder blades slightly while keeping your chest on the pad.',
    'Row both dumbbells up toward your lower ribs, leading with the elbows.',
    'Squeeze at the top without lifting your chest off the bench.',
    'Lower to full arm extension under control.',
  ],
  technique: ['No lower-back drive is possible, making it a clean upper-back exercise.', 'Elbows travel 45-60 degrees from the torso for balanced lat and rhomboid work.', 'Keep your head neutral and eyes looking at the floor.'],
  breathing: 'Exhale as you pull the dumbbells up; inhale as they lower.',
  mistakes: ['Lifting the chest off the pad to finish reps', 'Letting the shoulders shrug up', 'Using momentum from the legs', 'Stopping short of full extension'],
  safety: ['Set the bench securely and brace your feet to prevent sliding.', 'Do not drop heavy dumbbells while lying face down.'],
  sets: 3, reps: '10-12', rest: 75,
  related: ['bent-over-dumbbell-row', 'machine-chest-supported-row', 'single-arm-dumbbell-row', 'seated-machine-row'],
  views: renderViews([csDbFrame('Arms Hanging', 'Setup', false), csDbFrame('Elbows Back', 'Concentric', true)], { frontTilt: 0.3, sideShift: 12 }),
});

add({
  id: 'inverted-row', name: 'Inverted Row', group: 'Back', secondaryGroups: ['Biceps', 'Abs & Core', 'Forearms'],
  equipment: 'Bodyweight & Bar', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Row',
  aliases: ['Bodyweight Row', 'Australian Pull-up', 'Body Row'],
  muscles: { primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'abs', 'glutes', 'forearms'] },
  start: 'Lie under a fixed bar set at about hip height. Grip it overhand slightly wider than shoulders, hang with straight arms and heels on the floor, body held in a straight line.',
  steps: [
    'Squeeze your glutes and brace your core so your body forms a plank.',
    'Pull your chest up to the bar, driving elbows down and back.',
    'Pause at the top with your shoulder blades squeezed.',
    'Lower yourself slowly until your arms are fully straight.',
  ],
  technique: ['Body stays rigid from heels to head; no sagging hips.', 'Lower the bar height or bend knees to make it easier; raise your feet to make it harder.', 'Aim the bar at the lower chest.'],
  breathing: 'Exhale as you pull up; inhale as you lower.',
  mistakes: ['Letting the hips sag toward the floor', 'Pulling with the neck and chin poking forward', 'Half reps that never touch the chest', 'Flaring the elbows straight out'],
  safety: ['Make sure the bar or rack is stable and cannot roll or tip.', 'Use a barbell secured in the rack with the safeties set; check the pins.'],
  sets: 3, reps: '8-15', rest: 60,
  related: ['pull-up', 'assisted-pull-up', 'seated-cable-row', 'chin-up'],
  views: renderViews([invertedFrame('Arms Extended', 'Setup', 12, 22, -140), invertedFrame('Chest To Bar', 'Concentric', 30, 22, -128)], { frontTilt: 0.25, sideShift: 92 }),
});

// ---- pulldowns
function pdEntry(o: {
  id: string; name: string; aliases?: string[]; equipment: string; difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  primary: LibraryExercise['muscles']['primary']; secondary: LibraryExercise['muscles']['secondary']; secGroups: LibraryExercise['secondaryGroups'];
  start: string; steps: string[]; technique: string[]; breathing: string; mistakes: string[]; safety: string[]; reps: string; related: string[];
  kind: Handle; g: number; t?: number; f?: number; poleBottom?: (s: number) => V3; poleTop?: (s: number) => V3;
}) {
  add({
    id: o.id, name: o.name, group: 'Back', secondaryGroups: o.secGroups, equipment: o.equipment, difficulty: o.difficulty,
    type: 'Compound', location: 'Gym', category: 'Pulldown', aliases: o.aliases,
    muscles: { primary: o.primary, secondary: o.secondary },
    start: o.start, steps: o.steps, technique: o.technique, breathing: o.breathing, mistakes: o.mistakes, safety: o.safety,
    sets: 3, reps: o.reps, rest: 75, related: o.related,
    views: renderViews([
      pulldownFrame({ label: 'Arms Overhead', phase: 'Setup', kind: o.kind, g: o.g, bottom: false, pole: o.poleTop }),
      pulldownFrame({ label: 'Bar To Chest', phase: 'Concentric', kind: o.kind, g: o.g, bottom: true, t: o.t, f: o.f, pole: o.poleBottom }),
    ], { sideShift: 0 }),
  });
}

pdEntry({
  id: 'lat-pulldown', name: 'Lat Pulldown', aliases: ['Cable Pulldown'], equipment: 'Cable & Lat Bar', difficulty: 'Beginner',
  primary: ['lats'], secondary: ['upper_back', 'biceps', 'traps', 'forearms'], secGroups: ['Biceps', 'Forearms'],
  start: 'Sit with your thighs locked under the pad and hold the bar with an overhand grip a little wider than shoulder width, arms extended overhead.',
  steps: [
    'Lean back a few degrees and lift your chest toward the bar.',
    'Drive your elbows down and slightly back to pull the bar to your upper chest.',
    'Squeeze the lats at the bottom, keeping the shoulders down.',
    'Let the bar rise slowly until your arms are straight and the lats are stretched.',
  ],
  technique: ['Pull with the elbows rather than curling the hands.', 'Keep the torso at a steady slight backward lean; do not swing.', 'The bar finishes at the collarbones, not behind the neck.'],
  breathing: 'Exhale as you pull down; inhale as the bar rises.',
  mistakes: ['Leaning far back and turning it into a row', 'Pulling the bar behind the neck', 'Shrugging the shoulders to the ears', 'Letting the weight yank the arms up'],
  safety: ['Adjust the thigh pad so your legs cannot lift out.', 'Do not use momentum on heavy sets; lighten the load instead.'],
  reps: '8-12', related: ['wide-grip-lat-pulldown', 'close-grip-lat-pulldown', 'pull-up', 'neutral-grip-lat-pulldown'], kind: 'bar', g: 32,
});
pdEntry({
  id: 'wide-grip-lat-pulldown', name: 'Wide-Grip Lat Pulldown', aliases: ['Wide Pulldown'], equipment: 'Cable & Lat Bar', difficulty: 'Intermediate',
  primary: ['lats'], secondary: ['upper_back', 'traps', 'biceps', 'shoulders'], secGroups: ['Biceps', 'Shoulders'],
  start: 'Sit with thighs under the pad and take a wide overhand grip on the bar, about 1.5 times shoulder width, arms fully extended.',
  steps: [
    'Set your shoulder blades down and lean back slightly.',
    'Pull the bar to your upper chest, letting the elbows flare out to the sides.',
    'Hold a brief squeeze at the bottom.',
    'Return the bar with control to a full overhead stretch.',
  ],
  technique: ['The wide grip lengthens the path of the elbows and emphasises the outer lats.', 'The bar only needs to reach the collarbones.', 'Keep forearms roughly vertical throughout.'],
  breathing: 'Exhale on the pull; inhale on the way up.',
  mistakes: ['Gripping so wide the range of motion shrinks', 'Pulling the bar behind the neck', 'Leaning back excessively', 'Rolling the shoulders forward at the top'],
  safety: ['Avoid very wide grips if your shoulders feel pinched.', 'Keep the bar in front of your face.'],
  reps: '8-12', related: ['lat-pulldown', 'wide-grip-pull-up', 'close-grip-lat-pulldown', 'straight-arm-pulldown'], kind: 'bar', g: 46,
  t: 50, f: 14, poleBottom: (s) => [s * 0.9, -1, -0.3],
});
pdEntry({
  id: 'close-grip-lat-pulldown', name: 'Close-Grip Lat Pulldown', aliases: ['V-Bar Pulldown', 'Narrow-Grip Pulldown'], equipment: 'Cable & V-Handle', difficulty: 'Beginner',
  primary: ['lats'], secondary: ['biceps', 'upper_back', 'forearms'], secGroups: ['Biceps', 'Forearms'],
  start: 'Sit with thighs secured under the pad and grip a V-handle with palms facing each other, arms extended overhead.',
  steps: [
    'Lean back a few degrees and open your chest.',
    'Pull the handle down toward your upper abdomen, keeping elbows close to your sides.',
    'Pause with the lats contracted.',
    'Allow the handle to rise slowly to a full stretch.',
  ],
  technique: ['A closer grip keeps the elbows tucked and lengthens the pulling path past the chest.', 'Finish with the handle just below the chest.', 'Keep the torso angle fixed.'],
  breathing: 'Exhale as the handle comes down; inhale as it returns.',
  mistakes: ['Swinging back with the whole torso', 'Letting the elbows flare', 'Pulling with the biceps only', 'Releasing the stretch too quickly'],
  safety: ['Check that the handle is securely attached.', 'Use a controlled return rather than letting the stack fall.'],
  reps: '10-12', related: ['lat-pulldown', 'neutral-grip-lat-pulldown', 'seated-cable-row', 'chin-up'], kind: 'v', g: 7,
  t: 40, f: 15, poleBottom: (s) => [s * 0.15, -1, -0.5],
});
pdEntry({
  id: 'neutral-grip-lat-pulldown', name: 'Neutral-Grip Lat Pulldown', aliases: ['Parallel-Grip Pulldown'], equipment: 'Cable & Parallel Handles', difficulty: 'Beginner',
  primary: ['lats'], secondary: ['upper_back', 'biceps', 'forearms'], secGroups: ['Biceps', 'Forearms'],
  start: 'Sit with thighs under the pad and hold the parallel handles with palms facing each other, hands about shoulder width apart.',
  steps: [
    'Sit tall, lean back slightly and set the shoulders down.',
    'Pull the handles to the upper chest, elbows travelling down and slightly forward of the body line.',
    'Squeeze the lats for a count.',
    'Return slowly to a full overhead reach.',
  ],
  technique: ['Neutral palms are friendly on the wrists and shoulders and allow strong biceps assistance.', 'Elbows travel in the plane just in front of the torso.', 'Keep the ribs down; do not arch.'],
  breathing: 'Exhale on the descent of the handles; inhale on the return.',
  mistakes: ['Using momentum from the hips', 'Over-arching the lower back', 'Pulling too low and rounding the shoulders forward', 'Cutting the top stretch short'],
  safety: ['Make sure both handles are the same height and secure.', 'Keep the weight manageable for a full range.'],
  reps: '8-12', related: ['close-grip-lat-pulldown', 'lat-pulldown', 'neutral-grip-pull-up', 'reverse-grip-lat-pulldown'], kind: 'neutral', g: 16,
  t: 46, f: 13, poleBottom: (s) => [s * 0.3, -1, -0.4],
});
pdEntry({
  id: 'reverse-grip-lat-pulldown', name: 'Reverse-Grip Lat Pulldown', aliases: ['Underhand Lat Pulldown', 'Supinated Pulldown'], equipment: 'Cable & Lat Bar', difficulty: 'Beginner',
  primary: ['lats'], secondary: ['biceps', 'upper_back', 'forearms'], secGroups: ['Biceps', 'Forearms'],
  start: 'Sit with thighs under the pad and grip the bar underhand about shoulder width, arms extended overhead.',
  steps: [
    'Lean back slightly and lift your chest.',
    'Pull the bar toward your upper chest, keeping elbows tight to your sides.',
    'Squeeze the lats and biceps at the bottom.',
    'Let the bar rise under control until arms are straight.',
  ],
  technique: ['The underhand grip brings the biceps in more and lets the elbows stay close.', 'Maintain a tall chest and avoid leaning back.', 'Elbows point down and slightly back at the bottom.'],
  breathing: 'Exhale on the pull; inhale as the bar goes up.',
  mistakes: ['Swinging the torso to get the bar down', 'Letting the elbows flare away from the body', 'Gripping too narrow, which pinches the wrists', 'Pulling the bar to the stomach instead of the chest'],
  safety: ['Stop if you feel strain at the elbow or biceps tendon.', 'Warm up with a lighter set first.'],
  reps: '8-12', related: ['lat-pulldown', 'chin-up', 'close-grip-lat-pulldown', 'underhand-barbell-row'], kind: 'bar', g: 16,
  t: 42, f: 14, poleBottom: (s) => [s * 0.1, -1, -0.5],
});

function singleCableFrame(label: string, phase: Ph, end: boolean): Frame {
  const base: Frame = { label, phase, hip: [0, 80, -12], pitch: end ? 14 : 24 };
  const sm = shMid(base);
  const wR: V3 = end ? torsoPt(base, 14, 14, 20) : [18, sm[1] - 20, sm[2] + 54];
  const pulley: V3 = [18, 22, 100];
  return {
    ...base,
    armR: { wrist: wR, pole: end ? [0.2, 0.2, -1] : [0.3, 0, -0.3] },
    armL: { wrist: [-30, 62, -14], pole: [-0.6, 0.1, -0.3] },
    legL: { ankle: [-14, ANKLE_H, 30], pole: [-0.1, 0.3, 1] }, legR: { ankle: [16, ANKLE_H, -22], pole: [0.2, 0.3, 1] },
    scene: [seg([18, 0, 104], [18, 40, 104], 10), ...handle('single', wR, wR, pulley)],
  };
}

add({
  id: 'straight-arm-pulldown', name: 'Straight-Arm Pulldown', group: 'Back', secondaryGroups: ['Triceps', 'Abs & Core', 'Shoulders'],
  equipment: 'Cable & Straight Bar', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Pulldown',
  aliases: ['Straight-Arm Lat Pushdown', 'Cable Lat Prayer'],
  muscles: { primary: ['lats'], secondary: ['triceps', 'abs', 'shoulders', 'upper_back'] },
  start: 'Stand facing a high pulley a step back, hinge forward slightly from the hips, and hold a straight bar overhand with arms extended up and forward and elbows nearly locked.',
  steps: [
    'Brace your abs and keep a slight bend in your elbows that stays fixed.',
    'Sweep the bar down in an arc to your thighs by pushing through your shoulders.',
    'Squeeze the lats at the bottom with the bar by your quads.',
    'Return the bar slowly along the same arc until you feel a deep lat stretch.',
  ],
  technique: ['The arms stay almost straight; the shoulders do the movement, not the triceps.', 'Keep the torso angle and a soft knee bend constant.', 'Think of pushing the bar toward the floor with your whole back.'],
  breathing: 'Exhale as you sweep the bar down; inhale as it rises.',
  mistakes: ['Bending the elbows so it becomes a triceps pushdown', 'Rocking the torso to move the bar', 'Letting the ribs flare and the lower back arch', 'Standing too close to the pulley'],
  safety: ['Use light-to-moderate loads; this is an isolation movement.', 'Keep the knees soft so the back is not forced into extension.'],
  sets: 3, reps: '12-15', rest: 60,
  related: ['lat-pulldown', 'circular-cable-pulldown', 'wide-grip-lat-pulldown', 'pull-up'],
  views: renderViews([
    straightArmFrame('Arms Up And Forward', 'Setup', 130),
    straightArmFrame('Arms Mid-Sweep', 'Concentric', 70),
    straightArmFrame('Bar At Thighs', 'Pause', 8),
  ], { sideShift: -12 }),
});

add({
  id: 'circular-cable-pulldown', name: 'Circular Cable Pulldown', group: 'Back', secondaryGroups: ['Shoulders', 'Abs & Core'],
  equipment: 'Cable & D-Handle', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Pulldown',
  aliases: ['Single-Arm Arc Pulldown', 'Cable Lat Sweep'],
  muscles: { primary: ['lats'], secondary: ['upper_back', 'shoulders', 'abs', 'triceps'] },
  start: 'Stand side-on to a high pulley with a slight hip hinge and hold a D-handle in your near hand with the arm raised forward and slightly out, elbow almost straight.',
  steps: [
    'Keep your chest tall and brace your core.',
    'Pull the handle down and out in a wide arc, sweeping past shoulder height with a soft elbow.',
    'Continue the arc until the hand finishes beside your hip with the lat squeezed.',
    'Retrace the arc slowly to the stretched start.',
  ],
  technique: ['The arc follows the lat fibres through a long range, loading both the stretch and the squeeze.', 'The elbow stays slightly bent but fixed.', 'Square the hips; do not swing the torso.'],
  breathing: 'Exhale as the hand sweeps down; inhale on the way back.',
  mistakes: ['Turning the arc into a bent-arm pull', 'Rotating the torso to chase more range', 'Shrugging as the arm lifts', 'Using a load that you cannot control in the stretch'],
  safety: ['Start light to learn the arc.', 'Do not force the shoulder into an end-range stretch you cannot control.'],
  sets: 3, reps: '10-12 per side', rest: 60,
  related: ['straight-arm-pulldown', 'single-arm-cable-row', 'lat-pulldown', 'meadows-row'],
  views: renderViews([
    circularFrame('Arm Reaching High', 'Setup', 140, 20, 3),
    circularFrame('Arm Sweeping Out', 'Eccentric', 100, 55, 4),
    circularFrame('Hand At Hip', 'Concentric', 8, 14, 6),
  ], { sideShift: -6 }),
});

// ---- pull-up family
function puEntry(o: {
  id: string; name: string; aliases?: string[]; difficulty: 'Beginner' | 'Intermediate' | 'Advanced'; equipment: string; location: 'Gym' | 'Home' | 'Both';
  primary: LibraryExercise['muscles']['primary']; secondary: LibraryExercise['muscles']['secondary']; secGroups: LibraryExercise['secondaryGroups'];
  start: string; steps: string[]; technique: string[]; breathing: string; mistakes: string[]; safety: string[]; reps: string; related: string[];
  g: number; grip: 'pro' | 'sup' | 'neu'; wideFlare?: boolean; assist?: boolean; rest?: number;
}) {
  add({
    id: o.id, name: o.name, group: 'Back', secondaryGroups: o.secGroups, equipment: o.equipment, difficulty: o.difficulty,
    type: 'Compound', location: o.location, category: 'Pull-up', aliases: o.aliases,
    muscles: { primary: o.primary, secondary: o.secondary },
    start: o.start, steps: o.steps, technique: o.technique, breathing: o.breathing, mistakes: o.mistakes, safety: o.safety,
    sets: 4, reps: o.reps, rest: o.rest ?? 90, related: o.related,
    views: renderViews([
      pullFrame({ label: o.assist ? 'Arms Extended' : 'Dead Hang', phase: 'Setup', g: o.g, top: false, grip: o.grip, wideFlare: o.wideFlare, assist: o.assist }),
      pullFrame({ label: 'Chin Over Bar', phase: 'Concentric', g: o.g, top: true, grip: o.grip, wideFlare: o.wideFlare, assist: o.assist }),
    ], { sideShift: 0 }),
  });
}

puEntry({
  id: 'chin-up', name: 'Chin-up', aliases: ['Underhand Pull-up', 'Supinated Pull-up'], difficulty: 'Intermediate', equipment: 'Bodyweight & Pull-up Bar', location: 'Both',
  primary: ['lats', 'biceps'], secondary: ['upper_back', 'traps', 'forearms', 'abs'], secGroups: ['Biceps', 'Forearms', 'Abs & Core'],
  start: 'Hang from a bar with an underhand grip about shoulder width, arms straight, shoulders packed, legs bent behind you or straight and still.',
  steps: [
    'Squeeze the bar, pull the shoulder blades down and brace your abs.',
    'Pull your chest toward the bar, driving the elbows down and forward along your ribs.',
    'Clear your chin over the bar without craning the neck.',
    'Lower slowly to a full dead hang.',
  ],
  technique: ['The underhand grip lets the biceps help, so most people can lift more reps than with an overhand grip.', 'Keep elbows tracking in front of the body rather than flaring.', 'Keep your ribs down and glutes tight to avoid swinging.'],
  breathing: 'Inhale at the bottom and exhale as you pull up.',
  mistakes: ['Kipping or swinging to get over the bar', 'Stopping short of full extension at the bottom', 'Craning the neck to get the chin over', 'Letting the shoulders shrug toward the ears at the top'],
  safety: ['Check that the bar is secure and rated for your weight.', 'Come down under control to protect your elbows.', 'Use a band or assistance if you cannot control the negative.'],
  reps: '5-10', related: ['pull-up', 'neutral-grip-pull-up', 'assisted-pull-up', 'reverse-grip-lat-pulldown'], g: 16, grip: 'sup',
});
puEntry({
  id: 'wide-grip-pull-up', name: 'Wide-Grip Pull-up', aliases: ['Wide Pull-up'], difficulty: 'Advanced', equipment: 'Bodyweight & Pull-up Bar', location: 'Both',
  primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'shoulders', 'forearms'], secGroups: ['Biceps', 'Shoulders', 'Forearms'],
  start: 'Hang from the bar with an overhand grip well outside shoulder width, arms straight and shoulders engaged.',
  steps: [
    'Pull the shoulder blades down and back to initiate the movement.',
    'Drive your elbows down toward your sides, letting them flare out wide.',
    'Pull until your chin is above the bar or the bar is near your upper chest.',
    'Lower with control to full extension.',
  ],
  technique: ['The wide grip shortens the range and puts the lats at a strong stretch, stressing the outer lats.', 'Think of pulling the bar to your collarbones.', 'Keep the chest up and avoid pulling the head forward.'],
  breathing: 'Exhale as you rise and inhale as you descend.',
  mistakes: ['Gripping so wide that the range collapses and the shoulders protest', 'Kipping instead of strict reps', 'Pulling the chin to the bar with a forward neck', 'Dropping fast into the bottom'],
  safety: ['Build up with a shoulder-width grip before going very wide.', 'Stop the set if the shoulders feel pinched or unstable.'],
  reps: '4-8', related: ['pull-up', 'wide-grip-lat-pulldown', 'chin-up', 'neutral-grip-pull-up'], g: 46, grip: 'pro', wideFlare: true, rest: 120,
});
puEntry({
  id: 'neutral-grip-pull-up', name: 'Neutral-Grip Pull-up', aliases: ['Parallel-Grip Pull-up', 'Hammer Grip Pull-up'], difficulty: 'Intermediate', equipment: 'Bodyweight & Pull-up Bar', location: 'Both',
  primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'forearms', 'abs'], secGroups: ['Biceps', 'Forearms', 'Abs & Core'],
  start: 'Grip a pair of parallel handles with palms facing each other, hands about shoulder width apart, arms straight in a dead hang.',
  steps: [
    'Set your shoulders down and brace the core.',
    'Pull your elbows down toward your hips and your chest up toward the handles.',
    'Bring your chin level with or above the handles.',
    'Lower slowly to a full hang.',
  ],
  technique: ['The neutral grip is the most shoulder-friendly option and recruits the biceps and brachialis strongly.', 'Keep the elbows pointing straight down and slightly forward.', 'Stay vertical; no swinging.'],
  breathing: 'Exhale on the way up and inhale on the way down.',
  mistakes: ['Kicking or swinging the legs', 'Half reps from a bent-arm hang', 'Shrugging at the top', 'Letting the handles pull the shoulders forward at the bottom'],
  safety: ['Use handles that are solidly fixed.', 'Control the descent to protect the elbows.'],
  reps: '6-10', related: ['pull-up', 'chin-up', 'neutral-grip-lat-pulldown', 'wide-grip-pull-up'], g: 14, grip: 'neu',
});
puEntry({
  id: 'assisted-pull-up', name: 'Assisted Pull-up', aliases: ['Machine Assisted Pull-up', 'Counterweight Pull-up'], difficulty: 'Beginner', equipment: 'Machine', location: 'Gym',
  primary: ['lats', 'upper_back'], secondary: ['biceps', 'traps', 'forearms'], secGroups: ['Biceps', 'Forearms'],
  start: 'Select an assist weight, kneel on the pad and grip the bar overhand slightly wider than shoulders with arms straight.',
  steps: [
    'Set your shoulders down and brace your core.',
    'Pull your chest toward the bar, driving elbows down and back.',
    'Raise your chin above the bar.',
    'Lower smoothly to full extension without dropping onto the pad.',
  ],
  technique: ['Less assistance means more bodyweight to lift; reduce the counterweight as you progress.', 'Keep your torso tall; do not use the pad to bounce.', 'Treat each rep like a regular strict pull-up.'],
  breathing: 'Exhale on the way up, inhale on the way down.',
  mistakes: ['Using too much assistance and never progressing', 'Jumping off the pad to start the rep', 'Swinging the legs', 'Cutting the bottom range short'],
  safety: ['Make sure the knee pad is secure before starting.', 'Step on and off the platform carefully.'],
  reps: '8-12', related: ['pull-up', 'chin-up', 'lat-pulldown', 'inverted-row'], g: 30, grip: 'pro', assist: true, rest: 75,
});

// ---- hyperextension & superman
add({
  id: 'hyperextension', name: 'Hyperextension', group: 'Back', secondaryGroups: ['Glutes', 'Hamstrings'],
  equipment: 'Machine & Back Extension Bench', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Extension',
  aliases: ['Back Extension', '45-Degree Back Extension', 'Roman Chair Extension'],
  muscles: { primary: ['lower_back', 'glutes'], secondary: ['hamstrings', 'upper_back'] },
  start: 'Set the pad just below your hips with your ankles locked under the rollers and legs straight. Cross your arms over your chest and hang forward with a neutral spine.',
  steps: [
    'Keep your core braced and your neck in line with the spine.',
    'Squeeze your glutes and raise your torso by hinging at the hips until your body is in a straight line.',
    'Pause briefly at the top without arching beyond neutral.',
    'Lower slowly back down, hinging at the hips until you feel a hamstring stretch.',
  ],
  technique: ['Hinge from the hips; the spine stays long rather than curling.', 'Stop at a straight line from head to heels; over-arching adds nothing.', 'Add a plate held to the chest only after bodyweight reps are easy.'],
  breathing: 'Exhale as you lift, inhale as you lower.',
  mistakes: ['Hyperextending the lower back at the top', 'Swinging with momentum', 'Setting the pad too high so the hips cannot hinge', 'Rounding the spine at the bottom'],
  safety: ['Set the pad so it sits below the hip bones, not on the belly.', 'Skip heavy loading if you have back pain and consult a coach.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['superman', 'romanian-deadlift', 'rack-pull', 'conventional-deadlift'],
  views: renderViews([hyperFrame('Torso Hanging', 'Setup', 150), hyperFrame('Body In A Line', 'Concentric', 135)], { frontTilt: 0.3, sideShift: 6 }),
});

add({
  id: 'superman', name: 'Superman', group: 'Back', secondaryGroups: ['Glutes', 'Hamstrings', 'Shoulders'],
  equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Extension',
  aliases: ['Prone Back Extension', 'Superman Hold'],
  muscles: { primary: ['lower_back', 'glutes'], secondary: ['upper_back', 'hamstrings', 'shoulders'] },
  start: 'Lie face down on a mat with arms extended overhead and legs straight, forehead resting lightly on the floor.',
  steps: [
    'Brace your abs lightly and gaze at the floor to keep the neck neutral.',
    'Simultaneously lift your arms, chest and legs a few inches off the floor.',
    'Hold the top for 2-3 seconds while squeezing the glutes and back.',
    'Lower back down slowly and reset before the next rep.',
  ],
  technique: ['Lift from the glutes and spinal erectors, reaching long through fingertips and toes.', 'Keep the neck in line with the spine; do not crane up.', 'Small, controlled lift beats a big arch.'],
  breathing: 'Breathe steadily; exhale as you lift and inhale as you lower.',
  mistakes: ['Cranking the head up to look forward', 'Over-arching the lower back by lifting too high', 'Bending the knees', 'Bouncing between reps'],
  safety: ['Stay within a comfortable range with no pinching in the lower back.', 'Perform on a mat or padded surface.'],
  sets: 3, reps: '10-15', rest: 45,
  related: ['hyperextension', 'romanian-deadlift', 'barbell-hip-thrust', 'plank-shoulder-tap'],
  views: renderViews([supermanFrame('Flat On Floor', 'Setup', false), supermanFrame('Arms And Legs Lifted', 'Pause', true)], { frontTilt: 0.3, sideShift: 103 }),
});

export default LIB;
