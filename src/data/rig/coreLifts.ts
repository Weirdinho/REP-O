/**
 * Five of the oldest exercises were drawn by hand in two dimensions, and their two views do not describe one real body: the bar of the back
 * squat lay in front of the neck, for example. In 3D that shows, so the figure takes their key positions from here. The stored exercise data is
 * not touched. Same number of positions, in the same order, as the exercise itself (checked by figure.test.ts).
 */
import type { StickPose } from '../../types/repwise.ts';
import { ANKLE_H, bodyFrame, renderViews, seg, type Frame, type V3 } from './rig.ts';

const D = Math.PI / 180;
type Views = { front: StickPose[]; side: StickPose[] };
const two = (f: (s: -1 | 1) => V3, pole: (s: -1 | 1) => V3) => ({ armL: { wrist: f(-1), pole: pole(-1) }, armR: { wrist: f(1), pole: pole(1) } });

/** Bar on the upper back, over the middle of the foot from top to bottom. */
function backSquat(): Views {
  const at = (phase: Frame['phase'], y: number, z: number, pitch: number, out: number): Frame => {
    const f: Frame = { label: '', phase, hip: [0, y, z], pitch, legL: { ankle: [-17, ANKLE_H, 2], pole: [-out, 0, 1] }, legR: { ankle: [17, ANKLE_H, 2], pole: [out, 0, 1] } }, b = bodyFrame(f);
    const bar = (x: number): V3 => [x, b.neck[1] - b.up[1] * 7 - b.fwd[1] * 10.5, b.neck[2] - b.up[2] * 7 - b.fwd[2] * 10.5];
    return { ...f, prop: 'barbell', propA: bar(-34), propB: bar(34), ...two((s) => bar(s * 33), (s) => [s * 0.25, -1, -0.5]) };
  };
  return renderViews([at('Setup', 85, 0, 4, 0.3), at('Eccentric', 64, -13, 25, 0.45), at('Pause', 45, -22, 36, 0.55), at('Concentric', 64, -13, 27, 0.45)]);
}

/** Backrest at 30 degrees, seat, and the dumbbells over the upper chest. */
function inclinePress(): Views {
  const t = 32, up: [number, number] = [Math.sin(t * D), -Math.cos(t * D)], n: [number, number] = [Math.cos(t * D), Math.sin(t * D)], hipY = 50, P0: [number, number] = [hipY - 26 * n[0], -26 * n[1]];
  const on = (k: number): V3 => [0, P0[0] + k * up[0], P0[1] + k * up[1]], spot = (s: number, off: number): [number, number] => [hipY + s * up[0] + off * n[0], s * up[1] + off * n[1]], q = on(60);
  const scene = [seg(on(-4), on(104), 34), seg([0, P0[0] - 2, P0[1] + 2], [0, P0[0] - 2, P0[1] + 42], 34), seg([0, 0, P0[1] + 40], [0, P0[0] - 8, P0[1] + 40], 5), seg([0, 0, q[2] - 14], [0, q[1], q[2]], 5)];
  const at = (phase: Frame['phase'], x: number, y: number, z: number): Frame => ({ label: '', phase, hip: [0, hipY, 0], pitch: t - 90, prop: 'dumbbell', scene, legL: { ankle: [-20, ANKLE_H, 34], pole: [-0.3, 0.4, 1] }, legR: { ankle: [20, ANKLE_H, 34], pole: [0.3, 0.4, 1] }, ...two((s) => [s * x, y, z], (s) => [s * 0.8, -1, 0]) });
  const top = spot(58, 0), low = spot(50, 12);
  return renderViews([at('Setup', 17, top[0] + 58, top[1] + 2), at('Eccentric', 34, low[0], low[1]), at('Concentric', 27, top[0] + 42, top[1] + 1)]);
}

/** A straight line from the heels to the head, turning about the toes. */
const plankBody = (phase: Frame['phase'], shoulder: number): Pick<Frame, 'label' | 'phase' | 'hip' | 'pitch' | 'legL' | 'legR'> & { p: number } => {
  const ay = 11, L = 142, top = Math.acos((62 - ay) / L), p = Math.acos((shoulder - ay) / L), az = -L * Math.sin(top);
  return { label: '', phase, p, hip: [0, ay + 84 * Math.cos(p), az + 84 * Math.sin(p)], pitch: p / D, legL: { ankle: [-9, ay, az] }, legR: { ankle: [9, ay, az] } };
};
function pushUp(): Views {
  const at = (phase: Frame['phase'], shoulder: number): Frame => { const { p: _p, ...b } = plankBody(phase, shoulder); return { ...b, prop: 'mat', ...two((s) => [s * 25, 2, 0], (s) => [s * 0.6, 0.4, -0.7]) }; };
  return renderViews([at('Setup', 62), at('Eccentric', 27), at('Concentric', 45)]);
}
function shoulderTap(): Views {
  const at = (phase: Frame['phase'], tap: -1 | 0 | 1): Frame => {
    const { p: _p, ...b } = plankBody(phase, 62), f = bodyFrame(b), other = tap < 0 ? f.shoulderR : f.shoulderL, hand = (s: -1 | 1): V3 => (s === tap ? [other[0] * 0.75, other[1] - 7, other[2] + 7] : [s * 20, 2, 0]);
    return { ...b, legL: { ankle: [-17, 11, b.legL!.ankle![2]] }, legR: { ankle: [17, 11, b.legR!.ankle![2]] }, ...two(hand, (s) => (s === tap ? [s * 0.8, -1, 0.1] : [s * 0.5, 0.2, -0.8])) };
  };
  // The person's right hand is on the viewer's left in the front view.
  return renderViews([at('Setup', 0), at('Concentric', -1), at('Eccentric', 0), at('Concentric', 1)]);
}

/** Front foot flat, back foot on its toes, and the back knee straight down to just above the floor. */
function splitLunge(): Views {
  const at = (phase: Frame['phase'], y: number, backKnee: number): Frame => {
    const hip: V3 = [0, y, 0], f: Frame = { label: '', phase, hip, pitch: 5, prop: 'dumbbell', legL: { ankle: [-11, ANKLE_H, 40], pole: [-0.1, 0.1, 1] }, legR: { ankle: [11, backKnee, -50], pole: [0.1, -0.6, 1] } };
    return { ...f, ...two((s) => [s * 23, y + 1, 5], (s) => [s * 0.5, 0, -1]) };
  };
  return renderViews([at('Setup', 72, 11), at('Eccentric', 58, 11), at('Pause', 47, 11), at('Concentric', 60, 11)]);
}

const MAKE: Record<string, () => Views> = { 'barbell-back-squat': backSquat, 'incline-dumbbell-press': inclinePress, 'push-up': pushUp, 'plank-shoulder-tap': shoulderTap, 'dumbbell-split-lunge': splitLunge };
export const REDRAWN_IDS = Object.keys(MAKE);
/** The redrawn key positions of an exercise, with its own labels; null for every other exercise. */
export function redrawn(id: string | undefined, poses: readonly StickPose[]): { poses: StickPose[]; sidePoses: StickPose[] } | null {
  const v = id && Object.hasOwn(MAKE, id) ? MAKE[id]() : null;
  if (!v || v.front.length !== poses.length) return null;
  const named = (l: StickPose[]) => l.map((p, i) => ({ ...p, label: poses[i].label, phase: poses[i].phase }));
  return { poses: named(v.front), sidePoses: named(v.side) };
}
