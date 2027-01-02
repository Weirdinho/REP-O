/**
 * Reads the key positions of an exercise. The data keeps every position twice, seen from the front (x, y) and from the side (z, y); together
 * they are the 3D place of every joint. Nothing is corrected here beyond what the drawing itself needs: `plan.ts` turns these positions into a
 * movement.
 */
import { redrawn } from '../../data/rig/coreLifts.ts';
import { sequence } from '../../data/rig/sequences.ts';
import type { Exercise, StickPose } from '../../types/repwise.ts';
import { BODY, GROUND, SIDES, type Side } from './skeleton.ts';
import { cross, dist, dot, len, mad, norm, perp, reject, spin, sub, type V3 } from './vec.ts';

/** A piece of equipment or furniture between two points. `w` and `h` are what it measures across, seen from the front and from the side. */
export interface Prop { a: V3; b: V3; w: number; h: number; kind: 'furniture' | 'steel' | 'cable' | 'band' | 'plate' }
export interface Anchored { a: V3; b: V3 }
export interface RawLimb { root: V3; mid: V3; end: V3; /** Bend of the joint in radians. */ bend: number; /** Where the joint points; null when the limb was drawn straight. */ pole: V3 | null }
export interface Key {
  label: string; phase: StickPose['phase'];
  hip: V3; neck: V3; head: V3; up: V3; shoulders: V3; pelvis: V3;
  arm: Record<Side, RawLimb>; leg: Record<Side, RawLimb>;
  props: Prop[]; held: Anchored | null;
}
export type Readable = Pick<Exercise, 'name' | 'poses' | 'sidePoses'> & { id?: string; category?: string };

type Joint = 'hip' | 'neck' | 'head' | 'shoulderL' | 'shoulderR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR' | 'kneeL' | 'kneeR' | 'ankleL' | 'ankleR';
const at = (f: StickPose, s: StickPose, k: Joint): V3 => [f[k].x - 120, 212 - s[k].y, s[k].x - 120];

function limb(root: V3, mid: V3, end: V3, l: number): RawLimb {
  const d = dist(root, end), out = reject(sub(mid, root), norm(sub(end, root)));
  // Drawn straight, perhaps a little short: then it is straight.
  if (len(out) < 1.2 && d > l * 1.8) return { root, mid, end, bend: 0, pole: null };
  return { root, mid, end, bend: 2 * Math.acos(Math.min(1, d / (2 * l))), pole: len(out) > 1.2 ? norm(out) : null };
}

function solve(f: StickPose, s: StickPose): Omit<Key, 'props' | 'held'> {
  const hip = at(f, s, 'hip'), up = norm(sub(at(f, s, 'neck'), hip)), neck = mad(hip, up, BODY.torso);
  const shoulders = perp(sub(at(f, s, 'shoulderR'), at(f, s, 'shoulderL')), up, [1, 0, 0]);
  const head = mad(neck, norm(sub(at(f, s, 'head'), at(f, s, 'neck')), up), BODY.head), knee = { L: at(f, s, 'kneeL'), R: at(f, s, 'kneeR') };
  // The pelvis is not in the data, but both thighs start on it and have a known length. It stays square to the shoulders or to the front
  // unless the thighs clearly ask for a turn.
  const level = perp([1, 0, 0], up, shoulders), off = (t: number) => { const p = spin(shoulders, up, t); return (dist(mad(hip, p, -12), knee.L) - BODY.thigh) ** 2 + (dist(mad(hip, p, 12), knee.R) - BODY.thigh) ** 2; };
  const square = Math.atan2(dot(cross(shoulders, level), up), dot(shoulders, level)), cost = (t: number) => off(t) + 30 * Math.min(t * t, (t - square) ** 2);
  let turn = 0;
  for (let t = -1.2; t <= 1.2; t += 0.05) if (cost(t) < cost(turn) - 1e-9) turn = t;
  for (let w = 0.05; w > 0.001; w /= 2) for (const t of [turn - w, turn + w]) if (cost(t) < cost(turn)) turn = t;
  for (const t of [0, square]) if (cost(t) < cost(turn) + 5) turn = t;
  const pelvis = spin(shoulders, up, turn);
  const arm = (k: Side): RawLimb => limb(mad(mad(neck, up, -BODY.shoulderDrop), shoulders, (k === 'L' ? -1 : 1) * BODY.shoulder), at(f, s, `elbow${k}`), at(f, s, `wrist${k}`), 30);
  const leg = (k: Side): RawLimb => limb(mad(hip, pelvis, (k === 'L' ? -1 : 1) * BODY.hip), knee[k], at(f, s, `ankle${k}`), BODY.thigh);
  return { label: f.label, phase: f.phase, hip, neck, head, up, shoulders, pelvis, arm: { L: arm('L'), R: arm('R') }, leg: { L: leg('L'), R: leg('R') } };
}

const KIND = (color: string | undefined, width: number): Prop['kind'] =>
  !color ? 'furniture' : width < 3 ? (color === '#B7F36B' ? 'band' : 'cable') : color === '#B7F36B' || color === '#6B756E' || color === '#4B544E' ? 'plate' : color === '#929B94' ? 'steel' : 'furniture';

function propsOf(f: StickPose, s: StickPose): Prop[] {
  const a = f.scenery ?? [], b = s.scenery ?? [];
  // Both views list the same things in the same order. Where one was drawn with extra detail, only the pairs that agree in height are used.
  return a.flatMap((g, i) => {
    const t = b[i];
    if (!t || (a.length !== b.length && Math.abs(g.from.y - t.from.y) + Math.abs(g.to.y - t.to.y) > 24)) return [];
    return [{ a: [g.from.x - 120, 212 - t.from.y, t.from.x - 120] as V3, b: [g.to.x - 120, 212 - t.to.y, t.to.x - 120] as V3, w: g.width, h: t.width, kind: KIND(g.color, g.width) }];
  });
}

/** Without a side view the body is flat: everything keeps its place from left to right, and depth is only what bent limbs need. */
const flat = (f: StickPose): StickPose => {
  const o = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(f)) o[k] = v && typeof v === 'object' && 'x' in v ? { x: 120, y: (v as { y: number }).y } : v;
  return { ...(o as unknown as StickPose), scenery: f.scenery?.map((s) => ({ ...s, from: { x: 120, y: s.from.y }, to: { x: 120, y: s.to.y } })) };
};

export function readKeys(ex: Readable): { keys: Key[]; equipment: NonNullable<StickPose['equipment']> } {
  const better = sequence(ex.id, ex.poses, ex.sidePoses) ?? redrawn(ex.id, ex.poses), poses = better?.poses ?? ex.poses, views = better?.sidePoses ?? ex.sidePoses, side = views?.length === poses.length ? views : null;
  const keys = poses.map((f, i): Key => {
    const s = side ? side[i] : flat(f);
    const held = f.propAnchorA && f.propAnchorB && s.propAnchorA && s.propAnchorB ? { a: [f.propAnchorA.x - 120, 212 - s.propAnchorA.y, s.propAnchorA.x - 120] as V3, b: [f.propAnchorB.x - 120, 212 - s.propAnchorB.y, s.propAnchorB.x - 120] as V3 } : null;
    return { ...solve(f, s), props: propsOf(f, s), held };
  });
  // A low block was drawn as two bars across each other, one for each view.
  const first = keys[0]?.props ?? [], along = (p: Prop, i: 0 | 2) => Math.abs(p.a[i] - p.b[i]) > 20 && Math.abs(p.a[2 - i] - p.b[2 - i]) < 2 && Math.abs(p.a[1] - p.b[1]) < 12 && p.kind === 'furniture', same = (p: Prop, q: Prop) => [0, 2].every((i) => Math.abs(p.a[i] + p.b[i] - q.a[i] - q.b[i]) < 3) && Math.abs(p.h - q.h) < 1;
  const blocks = first.flatMap((p, i) => { const j = along(p, 2) ? first.findIndex((q) => along(q, 0) && same(p, q) && (q.a[1] + q.b[1]) / 2 + q.h / 2 < 16) : -1; return j < 0 ? [] : [[i, j] as const]; });
  if (blocks.length) for (const k of keys) { for (const [i, j] of blocks) { const p = k.props[i], q = k.props[j], y = (q.a[1] + q.b[1]) / 2; k.props[j] = { ...q, a: [q.a[0], y, p.a[2]], b: [q.b[0], y, p.b[2]], w: q.h }; } k.props = k.props.filter((_, n) => !blocks.some(([i]) => i === n)); }
  // A wall seen from the side is a line; from the front it is a wall.
  if (/\bwall\b/i.test(ex.name)) for (const k of keys) k.props = k.props.map((p) => (p.kind === 'furniture' && Math.abs(p.a[1] - p.b[1]) > 150 && Math.abs(p.a[0]) < 2 ? { ...p, a: [-50, (p.a[1] + p.b[1]) / 2, p.a[2]], b: [50, (p.a[1] + p.b[1]) / 2, p.a[2]], w: p.h, h: Math.abs(p.a[1] - p.b[1]) } : p));
  if (!keys.every((k) => k.props.length === keys[0].props.length)) for (const k of keys) k.props = keys[0].props;
  return { keys, equipment: poses.find((p) => p.equipment)?.equipment ?? 'none' };
}

/** Height of the top of a block or pad that lies level; null for everything else. */
export const stepTop = (p: Prop): number | null => (p.kind === 'furniture' && p.h >= 5 && Math.abs(p.a[1] - p.b[1]) < 3 && Math.abs(p.a[0] - p.b[0]) > 12 && p.a[1] < 60 ? (p.a[1] + p.b[1]) / 2 + p.h / 2 : null);
export const onStep = (p: Prop, ankle: V3): boolean => {
  const top = stepTop(p), z0 = Math.min(p.a[2], p.b[2]), z1 = Math.max(p.a[2], p.b[2]), deep = z1 - z0 > 6 ? 0 : p.w / 2;
  return top !== null && ankle[1] > top - 7 && ankle[1] < top + 16 && ankle[0] > Math.min(p.a[0], p.b[0]) - 2 && ankle[0] < Math.max(p.a[0], p.b[0]) + 2 && ankle[2] > z0 - deep - 20 && ankle[2] < z1 + deep + 2;
};
/** What is under this foot: the floor, or the top of the block it stands on. Blocks somebody stands on are as much lower than in the data as the floor is. */
export function support(steps: ReadonlySet<number>, props: readonly Prop[], ankle: V3): number {
  let y: number = GROUND;
  for (const i of steps) if (onStep(props[i], ankle)) y = Math.max(y, stepTop(props[i])! + GROUND);
  return y;
}
/** The blocks somebody stands on at any time: they do not move, and of a stack only the top counts. */
export function stepsOf(keys: readonly Key[]): Set<number> {
  const out = new Set<number>(), first = keys[0].props, still = (i: number) => keys.every((k) => dist(k.props[i].a, first[i].a) + dist(k.props[i].b, first[i].b) < 2);
  const over = (p: Prop, q: Prop) => stepTop(q)! > stepTop(p)! + 1 && Math.abs(p.a[0] + p.b[0] - q.a[0] - q.b[0]) < 16 && Math.abs(p.a[2] + p.b[2] - q.a[2] - q.b[2]) < 40;
  first.forEach((p, i) => { if (stepTop(p) !== null && still(i) && !first.some((q, j) => j !== i && still(j) && stepTop(q) !== null && over(p, q)) && keys.some((k) => SIDES.some((s) => onStep(p, k.leg[s].end)))) out.add(i); });
  return out;
}
