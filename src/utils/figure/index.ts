/**
 * What the screens use of the figure: one prepared object per exercise, its named views, and the small picture for lists.
 * See docs/FIGURES.md for the coordinate system and for how to add exercises and muscles.
 */
import type { Exercise } from '../../types/repwise.ts';
import type { FineMuscleId } from '../../data/anatomy/muscles.ts';
import { resolveExerciseMuscles, roleMapFor } from '../../data/anatomy/resolve.ts';
import { bestCamera, drawFigure, frameOf, workingSide, type Box, type Camera, type Roles, type Shape } from './draw.ts';
import { liftMotion, type Motion } from './motion.ts';
import { dist, sub } from './vec.ts';

export type { Box, Camera, Roles, Shape } from './draw.ts';
export { drawFigure, frameOf } from './draw.ts';
export { REPS, poseAt } from './motion.ts';

export type FigureView = 'angle' | 'front' | 'side' | 'back';
export const FIGURE_VIEWS: ReadonlyArray<{ id: FigureView; label: string; name: string }> = [
  { id: 'angle', label: '3D', name: '3D view' },
  { id: 'front', label: 'Front', name: 'Front view' },
  { id: 'side', label: 'Side', name: 'Side view' },
  { id: 'back', label: 'Back', name: 'Back view' },
];

export interface Figure {
  motion: Motion;
  /** Length of one repetition at normal speed, in milliseconds. */
  repMs: number;
  roles: Roles;
  cameras: Record<FigureView, Camera>;
  /** Moment (0-1) of the position that differs most from the start: the bottom of a squat, the top of a curl. */
  peak: number;
}
type FigureExercise = Pick<Exercise, 'id' | 'name' | 'category' | 'poses' | 'sidePoses' | 'muscleGroup' | 'secondaryMuscles' | 'muscles'>;

function peakOf(m: Motion): number {
  const first = m.keys[0].body, far = (i: number) => {
    const b = m.keys[i].body;
    return dist(b.hip, first.hip) * 1.5 + dist(b.neck, first.neck) + (['armL', 'armR', 'legL', 'legR'] as const).reduce((s, l) => s + dist(sub(b[l].end, b.neck), sub(first[l].end, first.neck)) * 0.6, 0);
  };
  let best = 0, most = 1;
  m.keys.forEach((_, i) => { const d = far(i); if (d > most) { most = d; best = i; } });
  return m.times[best] ?? 0;
}

const figures = new WeakMap<object, Figure>();
/** Everything needed to draw an exercise; null when it has no positions yet. The same exercise gives the same object back. */
export function figureOf(ex: FigureExercise | null | undefined): Figure | null {
  if (!ex?.poses?.length) return null;
  const hit = figures.get(ex.poses);
  if (hit) return hit;
  const motion = liftMotion(ex), roles = roleMapFor(resolveExerciseMuscles(ex)), lying = motion.keys.some((k) => Math.abs(k.body.up[1]) < 0.5 && k.body.hip[1] < 66), pitch = lying ? 24 : 6, side = workingSide(motion);
  const figure: Figure = { motion, repMs: motion.seconds * 1000, roles, peak: peakOf(motion), cameras: { angle: bestCamera(motion, roles), front: { yaw: 0, pitch }, side: { yaw: 90 * side, pitch: lying ? 10 : 6 }, back: { yaw: 180 * side, pitch } } };
  figures.set(ex.poses, figure);
  return figure;
}

/** From one camera to another along the shorter way round. */
export function turnCamera(a: Camera, b: Camera, t: number): Camera {
  const d = ((((b.yaw - a.yaw) % 360) + 540) % 360) - 180;
  return { yaw: a.yaw + d * t, pitch: a.pitch + (b.pitch - a.pitch) * t };
}

// ---------- small pictures ----------
const esc = (s: string) => s.replace(/"/g, '&quot;');
/** The shapes as one SVG document. */
export function toSvg(shapes: readonly Shape[], box: Box, background?: string): string {
  let defs = '', body = '';
  shapes.forEach((s, i) => {
    let fill = 'none';
    if (typeof s.fill === 'string') fill = s.fill;
    else if (s.fill) { const g = s.fill, n = g.stops.length - 1; fill = `url(#g${i})`; defs += `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${g.x1.toFixed(1)}" y1="${g.y1.toFixed(1)}" x2="${g.x2.toFixed(1)}" y2="${g.y2.toFixed(1)}">${g.stops.map((c, j) => `<stop offset="${j / n}" stop-color="${c}"/>`).join('')}</linearGradient>`; }
    body += `<path d="${esc(s.d)}" fill="${fill}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.sw ?? 1}" stroke-linecap="round" stroke-linejoin="round"` : ''}${s.opacity !== undefined ? ` opacity="${s.opacity}"` : ''}/>`;
  });
  const r = (v: number) => v.toFixed(1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(box.x)} ${r(box.y)} ${r(box.w)} ${r(box.h)}"><defs>${defs}</defs>${background ? `<rect x="${r(box.x)}" y="${r(box.y)}" width="${r(box.w)}" height="${r(box.h)}" fill="${background}"/>` : ''}${body}</svg>`;
}

/** The still for lists: the working position from the view that explains it best, without the floor. */
export function thumbOf(f: Figure): { shapes: Shape[]; box: Box } {
  return { shapes: drawFigure(f.motion, f.peak, { camera: f.cameras.angle, roles: f.roles, small: true, merge: true, floor: false }), box: frameOf(f.motion, f.cameras.angle, 1, 4, f.peak) };
}

// ---------- the player ----------
/** Legend colours; the same lime family as on the body. */
export const ROLE_COLOURS = { primary: '#B7F36B', secondary: '#84AE54', stabiliser: '#8B9C7C' } as const;
/** The moving picture. `clock` counts repetitions, see `poseAt`. The tall format keeps room for the text above and below the figure. */
export function stageOf(f: Figure, clock: number, camera: Camera, aspect: number, o: { tall?: boolean; selected?: Parameters<typeof drawFigure>[2]['selected']; merge?: boolean; reps?: number } = {}): { shapes: Shape[]; box: Box } {
  const shapes = drawFigure(f.motion, clock, { camera, roles: f.roles, selected: o.selected, merge: o.merge, reps: o.reps }), room = o.tall ? 0.76 : 1, box = frameOf(f.motion, camera, aspect / room);
  return { shapes, box: o.tall ? { x: box.x, w: box.w, y: box.y - box.h * 0.1, h: box.h / room } : box };
}

/** More than the sliver of a muscle that just shows around the edge of the body. */
const wideEnough = (d: string): boolean => outline(d).some((l) => { const x = l.map((p) => p[0]), y = l.map((p) => p[1]); return Math.max(...x) - Math.min(...x) > 2.5 && Math.max(...y) - Math.min(...y) > 2.5; });
/** A view that shows this muscle, starting with the one that is open now. */
export function viewShowing(f: Figure, muscle: string, now: Camera, progress: number): FigureView | null {
  const shows = (camera: Camera) => drawFigure(f.motion, progress, { camera, roles: f.roles, floor: false }).some((s) => s.muscle === muscle && wideEnough(s.d));
  if (shows(now)) return null;
  return FIGURE_VIEWS.find((v) => shows(f.cameras[v.id]))?.id ?? null;
}

// ---------- tapping ----------
/** Corner points of a path made of M, L, C, Q and Z; arcs (the rounded ends of a limb) are skipped. */
function outline(d: string): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  let run: Array<[number, number]> = [];
  for (const m of d.matchAll(/([MLCQAZ])([^MLCQAZ]*)/g)) {
    const n = m[2].match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
    if (m[1] === 'M') { if (run.length > 2) out.push(run); run = [[n[0], n[1]]]; }
    else if (m[1] === 'L') for (let i = 0; i + 1 < n.length; i += 2) run.push([n[i], n[i + 1]]);
    else if (m[1] === 'C' || m[1] === 'Q') {
      const step = m[1] === 'C' ? 6 : 4;
      for (let i = 0; i + step - 1 < n.length; i += step) {
        const a = run[run.length - 1], p = n.slice(i, i + step);
        for (const t of [0.25, 0.5, 0.75, 1]) {
          const u = 1 - t, at = (k: 0 | 1) => (step === 6 ? u ** 3 * a[k] + 3 * u * u * t * p[k] + 3 * u * t * t * p[2 + k] + t ** 3 * p[4 + k] : u * u * a[k] + 2 * u * t * p[k] + t * t * p[2 + k]);
          run.push([at(0), at(1)]);
        }
      }
    }
  }
  if (run.length > 2) out.push(run);
  return out;
}
const inside = (loops: ReturnType<typeof outline>, x: number, y: number): boolean => loops.some((l) => {
  let hit = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > y !== l[j][1] > y && x < ((l[j][0] - l[i][0]) * (y - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) hit = !hit;
  return hit;
});
/** The muscle at a point of the picture (in its own units). Whatever covers it wins; a near miss of `reach` counts, because muscles are small on a phone. */
export function muscleAt(f: Figure, progress: number, camera: Camera, x: number, y: number, reach = 4): FineMuscleId | null {
  const shapes = drawFigure(f.motion, progress, { camera, roles: f.roles, floor: false }).filter((s) => s.fill).reverse().map((s) => ({ muscle: s.muscle, loops: outline(s.d) }));
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const top = shapes.find((s) => inside(s.loops, x + dx * reach, y + dy * reach));
    if (top?.muscle) return top.muscle;
  }
  return null;
}
