/**
 * Anatomy highlighting shared by the website and the mobile app. Pure geometry: given a stick-figure
 * pose and a view (front/side) it returns capsule shapes for each muscle so both renderers draw the
 * same thing and highlighting stays consistent when the camera angle changes.
 */
import type { Exercise, MuscleGroup, MuscleId, Point2D, StickPose } from '../types/repwise.ts';

export type MuscleRole = 'primary' | 'secondary';
export type ViewAngle = 'front' | 'side';

export const MUSCLE_COLORS = {
  primary: '#FF5A4D',
  secondary: '#F5B83D',
} as const;

export const MUSCLES: Record<MuscleId, { name: string; description: string }> = {
  chest: {
    name: 'Chest (pectorals)',
    description: 'Pushes the arms forward and together. The main driver of presses, push-ups and flyes.',
  },
  shoulders: {
    name: 'Shoulders (deltoids)',
    description: 'Raise the arm forward, to the side and overhead. Stabilise the shoulder in nearly every upper-body lift.',
  },
  traps: {
    name: 'Trapezius',
    description: 'Large muscle from the neck to the mid-back. Lifts and steadies the shoulder blades, and holds the shoulders up under heavy loads.',
  },
  lats: {
    name: 'Latissimus dorsi',
    description: 'The wide muscles of the back that pull the arms down and back. The key muscle in pull-ups and rows.',
  },
  upper_back: {
    name: 'Upper back (rhomboids & rear delts)',
    description: 'Pull the shoulder blades together and keep the shoulders healthy. Work hard in rows and when holding posture.',
  },
  lower_back: {
    name: 'Lower back (erector spinae)',
    description: 'Keep the spine neutral and extend the torso. Essential for hinging and heavy pulling.',
  },
  biceps: {
    name: 'Biceps',
    description: 'Bend the elbow and turn the palm up. Assist every pulling movement.',
  },
  triceps: {
    name: 'Triceps',
    description: 'Straighten the elbow. They finish every pressing movement and make up most of the upper-arm size.',
  },
  forearms: {
    name: 'Forearms',
    description: 'Control the wrist and grip. They decide how well you can hold the bar, dumbbell or kettlebell.',
  },
  abs: {
    name: 'Abdominals',
    description: 'Brace the trunk and resist unwanted movement. They keep the torso rigid so force travels safely.',
  },
  obliques: {
    name: 'Obliques',
    description: 'Rotate and side-bend the torso and resist twisting. Important for balance and single-side work.',
  },
  glutes: {
    name: 'Glutes',
    description: 'Extend the hip. The strongest muscles for squatting, hinging, lunging and sprinting.',
  },
  quads: {
    name: 'Quadriceps',
    description: 'Straighten the knee. They drive squats, lunges and leg presses.',
  },
  hamstrings: {
    name: 'Hamstrings',
    description: 'Bend the knee and help extend the hip. Heavily loaded in deadlifts and hip hinges.',
  },
  calves: {
    name: 'Calves',
    description: 'Point the foot and absorb impact. They help with balance in every standing exercise.',
  },
};

const GROUP_TO_MUSCLES: Record<MuscleGroup, MuscleId[]> = {
  Chest: ['chest'],
  Back: ['lats', 'upper_back'],
  Shoulders: ['shoulders'],
  Biceps: ['biceps'],
  Triceps: ['triceps'],
  Forearms: ['forearms'],
  'Abs & Core': ['abs', 'obliques'],
  Quadriceps: ['quads'],
  Hamstrings: ['hamstrings'],
  Glutes: ['glutes'],
  Calves: ['calves'],
  'Full Body': ['quads', 'glutes', 'shoulders', 'abs'],
};

/** Explicit per-exercise muscles when available, otherwise a mapping from the coarse muscle groups. */
export function resolveMuscles(exercise: Pick<Exercise, 'muscles' | 'muscleGroup' | 'secondaryMuscles'>): {
  primary: MuscleId[];
  secondary: MuscleId[];
} {
  if (exercise.muscles && (exercise.muscles.primary?.length || exercise.muscles.secondary?.length)) {
    return { primary: exercise.muscles.primary ?? [], secondary: exercise.muscles.secondary ?? [] };
  }
  const primary = GROUP_TO_MUSCLES[exercise.muscleGroup] ?? [];
  const secondary = (exercise.secondaryMuscles ?? [])
    .flatMap((g) => GROUP_TO_MUSCLES[g] ?? [])
    .filter((m) => !primary.includes(m));
  return { primary, secondary: [...new Set(secondary)] };
}

export interface MuscleShape {
  id: MuscleId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
  /** Muscle sits on the far side of the body in this view (drawn fainter, dashed). */
  hidden?: boolean;
}

type P = Point2D;
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const len = (a: P) => Math.hypot(a.x, a.y) || 1;
const unit = (a: P): P => mul(a, 1 / len(a));
const lerp = (a: P, b: P, t: number): P => add(a, mul(sub(b, a), t));
const mid = (a: P, b: P): P => lerp(a, b, 0.5);
const perp = (v: P): P => ({ x: v.y, y: -v.x });
/** Component of `n` perpendicular to direction `d` (so offsets sit beside the limb, never along it). */
function perpTo(d: P, n: P): P {
  const u = unit(d);
  const dot = n.x * u.x + n.y * u.y;
  const r = { x: n.x - dot * u.x, y: n.y - dot * u.y };
  return len(r) < 0.2 ? perp(u) : unit(r);
}

function shape(id: MuscleId, a: P, b: P, w: number, hidden?: boolean): MuscleShape {
  return { id, x1: a.x, y1: a.y, x2: b.x, y2: b.y, w, hidden };
}

/** Segment between fractions t0..t1 of a→b, optionally shifted sideways by `off`. */
const seg = (a: P, b: P, t0: number, t1: number, off: P = { x: 0, y: 0 }): [P, P] => [
  add(lerp(a, b, t0), off),
  add(lerp(a, b, t1), off),
];

/**
 * Capsules for every muscle in this pose/view. In the front view offsets are lateral (left/right of
 * the body); in the side view they follow the body's "front" normal, so the same function works for
 * standing, bent-over, lying and plank poses.
 */
export function buildMuscleShapes(pose: StickPose, view: ViewAngle): MuscleShape[] {
  const out: MuscleShape[] = [];
  const N = pose.neck;
  const H = pose.hip;
  const axis = sub(H, N);
  const torsoLen = len(axis);
  const u = unit(axis);
  const front = perp(u) as P; // direction the chest faces (side view)
  const at = (t: number): P => lerp(N, H, t);

  if (view === 'front') {
    const lat = unit(sub(pose.shoulderR, pose.shoulderL));
    const sides: Array<{ s: 'L' | 'R'; sign: number }> = [
      { s: 'L', sign: -1 },
      { s: 'R', sign: 1 },
    ];
    const S = { L: pose.shoulderL, R: pose.shoulderR };
    const E = { L: pose.elbowL, R: pose.elbowR };
    const W = { L: pose.wristL, R: pose.wristR };
    const K = { L: pose.kneeL, R: pose.kneeR };
    const A = { L: pose.ankleL, R: pose.ankleR };
    const C = at(0.2);
    for (const { s, sign } of sides) {
      const out_ = mul(lat, sign);
      out.push(shape('chest', lerp(S[s], C, 0.3), add(C, mul(out_, 3)), 12));
      out.push(shape('shoulders', S[s], S[s], 15));
      out.push(shape('traps', add(N, mul(out_, 2)), add(lerp(N, S[s], 0.85), { x: 0, y: -1 }), 9));
      out.push(shape('lats', add(at(0.28), mul(out_, 9)), add(at(0.82), mul(out_, 9)), 8));
      const [b0, b1] = seg(S[s], E[s], 0.12, 0.88);
      out.push(shape('biceps', b0, b1, 8));
      const [t0, t1] = seg(S[s], E[s], 0.12, 0.88, mul(perpTo(sub(E[s], S[s]), mul(out_, 1)), 4));
      out.push(shape('triceps', t0, t1, 6, true));
      const [f0, f1] = seg(E[s], W[s], 0.1, 0.92);
      out.push(shape('forearms', f0, f1, 7));
      out.push(shape('obliques', add(at(0.42), mul(out_, 9)), add(at(0.95), mul(out_, 8)), 6));
      out.push(shape('glutes', add(H, mul(out_, 8)), add(H, mul(out_, 8)), 14, true));
      const [q0, q1] = seg(H, K[s], 0.1, 0.9);
      out.push(shape('quads', q0, q1, 13));
      const [h0, h1] = seg(H, K[s], 0.1, 0.9, mul(out_, 4));
      out.push(shape('hamstrings', h0, h1, 8, true));
      const [c0, c1] = seg(K[s], A[s], 0.12, 0.85);
      out.push(shape('calves', c0, c1, 10));
    }
    out.push(shape('upper_back', add(at(0.13), mul(lat, -12)), add(at(0.13), mul(lat, 12)), 8, true));
    out.push(shape('lower_back', at(0.62), at(0.98), 8, true));
    out.push(shape('abs', at(0.45), at(0.95), 12));
    return out;
  }

  // ----- side view -----
  const sh = mid(pose.shoulderL, pose.shoulderR);
  const el = mid(pose.elbowL, pose.elbowR);
  const wr = mid(pose.wristL, pose.wristR);
  const kn = mid(pose.kneeL, pose.kneeR);
  const an = mid(pose.ankleL, pose.ankleR);
  const f = (k: number) => mul(front, k);
  out.push(shape('chest', ...seg(N, H, 0.14, 0.3, f(5)), 12));
  out.push(shape('shoulders', sh, sh, 16));
  out.push(shape('traps', add(N, f(-3)), add(at(0.2), f(-6)), 9));
  out.push(shape('upper_back', ...seg(N, H, 0.14, 0.4, f(-6)), 8));
  out.push(shape('lats', ...seg(N, H, 0.3, 0.72, f(-6)), 8));
  out.push(shape('lower_back', ...seg(N, H, 0.62, 0.97, f(-5)), 8));
  out.push(shape('abs', ...seg(N, H, 0.42, 0.95, f(6)), 9));
  out.push(shape('obliques', ...seg(N, H, 0.45, 0.95, f(0)), 6));
  out.push(shape('glutes', add(H, f(-7)), add(H, f(-7)), 15));
  const armDir = sub(el, sh);
  const armFront = perpTo(armDir, front);
  out.push(shape('biceps', ...seg(sh, el, 0.15, 0.88, mul(armFront, 4)), 8));
  out.push(shape('triceps', ...seg(sh, el, 0.15, 0.88, mul(armFront, -4)), 8));
  out.push(shape('forearms', ...seg(el, wr, 0.1, 0.92), 7));
  const thighFront = perpTo(sub(kn, H), front);
  out.push(shape('quads', ...seg(H, kn, 0.1, 0.9, mul(thighFront, 4)), 13));
  out.push(shape('hamstrings', ...seg(H, kn, 0.1, 0.9, mul(thighFront, -4)), 9));
  const shinFront = perpTo(sub(an, kn), front);
  out.push(shape('calves', ...seg(kn, an, 0.12, 0.85, mul(shinFront, -3)), 10));
  return out;
}

/** Faint body mass behind the skeleton so the figure reads as a body, not just lines. */
export function buildBodyMass(pose: StickPose, view: ViewAngle): Array<{ x1: number; y1: number; x2: number; y2: number; w: number }> {
  const out: Array<{ x1: number; y1: number; x2: number; y2: number; w: number }> = [];
  const push = (a: P, b: P, w: number) => out.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, w });
  push(pose.neck, pose.hip, view === 'front' ? 28 : 21);
  push(pose.shoulderL, pose.elbowL, 10);
  push(pose.elbowL, pose.wristL, 8);
  push(pose.shoulderR, pose.elbowR, 10);
  push(pose.elbowR, pose.wristR, 8);
  push(pose.hip, pose.kneeL, 15);
  push(pose.kneeL, pose.ankleL, 11);
  push(pose.hip, pose.kneeR, 15);
  push(pose.kneeR, pose.ankleR, 11);
  return out;
}

export function muscleRoleMap(m: { primary: MuscleId[]; secondary: MuscleId[] }): Map<MuscleId, MuscleRole> {
  const map = new Map<MuscleId, MuscleRole>();
  for (const id of m.secondary) map.set(id, 'secondary');
  for (const id of m.primary) map.set(id, 'primary');
  return map;
}
