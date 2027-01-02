/**
 * How each exercise is done: its tempo, which way the palms face, what the spine does, and which part of the body moves first. The positions
 * come from the exercise itself; this file says how a person gets from one to the next.
 *
 * Every exercise starts from the mechanics of its movement family and then gets what is particular to it. Times are seconds at normal speed.
 */
import type { Exercise } from '../../types/repwise.ts';

/** Which way the palm faces: degrees of forearm rotation (0 palm up in a curl, 90 thumb up, 180 palm down) or a direction of the body. */
export type Palm = number | 'front' | 'back' | 'in' | 'feet' | 'down' | 'up';
export interface Mechanics {
  /**
   * lift: out and back, with a stop at both ends. hold: a position that is kept. swing: thrown by the hips, never stops hard.
   * cycle: left and right in turn, at a steady beat. jump: leaves the floor.
   */
  kind: 'lift' | 'hold' | 'swing' | 'cycle' | 'jump';
  /** Seconds to lower or return the weight, and to lift it. */
  lower: number; lift: number;
  /** Seconds of rest at the start, in the stretched position and in the finished (squeezed) position. */
  rest: number; stretch: number; squeeze: number;
  /** Palms, for the whole movement or for each position. */
  palm: Palm | readonly Palm[];
  /** Backward bend of the wrist in degrees, for the whole movement or for each position. */
  wrist: number | readonly number[];
  /** Forward bend of the spine in degrees, for each position; `round` is what it does on the way. */
  curl: number | readonly number[]; round: number;
  /** Bend sideways, towards the person's R side. */
  side: number | readonly number[];
  /** Shoulder blades pulled up, in centimetres. */
  shrug: number | readonly number[];
  /** What goes first (positive) or last (negative), -1 to 1: hips going back, the trunk leaning, the arms, the legs. */
  hips: number; trunk: number; arms: number; legs: number;
  /** What the bar weighs, as a share of body weight: a light bar held far in front hardly moves the body back. */
  load: number;
  /** How far the path of the hands bows out, in centimetres: [towards the head, away from the chest]. */
  bow: readonly [number, number];
  /** plate: pressed on a plate that moves. stay: never leave their place although the drawing moved them. air: hang free, also close to the floor. */
  feet: 'auto' | 'plate' | 'stay' | 'air';
  /** Bend of the knees in degrees in each position, where the drawing has it wrong: nearly straight in a hinge, straight when standing. */
  knees: readonly number[] | null;
  /** How far the heels are up, in degrees, for each position; null takes it from the drawing. */
  heel: readonly number[] | null;
  /** How far the toes point away from the shin when the foot hangs free, in degrees. */
  point: number | readonly number[];
  /** Parts of the machine that the soles press against (number in the drawing, and which ends): they are moved until they touch. */
  plate: ReadonlyArray<readonly [number, 'ab' | 'b']> | null;
  /** What stays on the floor or the seat while the spine bends. */
  anchor: 'hips' | 'shoulders' | null;
  /** The bar is held behind the body; the frame of a trap bar goes around it. */
  behind: boolean; around: boolean;
  /** Radius of the plates in centimetres; larger ones for lifts from the floor, which start with the bar at their height. */
  plates: number;
  /** The weight rests on the front of the shoulders, elbows in front; for the whole movement or for each position. */
  rack: boolean | readonly boolean[];
  /** The bar lies in the bend of the elbows. */
  crook: boolean;
  /** The top of the rear foot lies on a bench. */
  laces: boolean;
  /** One leg does the exercise and the other one carries: the moving leg never takes weight. */
  swings: boolean;
  /** And it stays straight. */
  straight: boolean;
  /** The hands hold on to something that does not move, although the drawing moved them along with the body. */
  grab: boolean;
  /** The arms stay straight although they were drawn bent. */
  locked: boolean;
  /** The upper arms lie on a slanted pad. */
  armPad: boolean;
  /** The back rests on a wall or a sled, so balance does not matter. */
  leans: boolean;
  /** Empty hands that are closed. */
  fist: boolean;
  /** The elbows straighten completely at the end of the press. */
  locks: boolean;
  /** What the flat hands press on when it is not the floor; `floor` keeps them flat also while they are off it. */
  surface: 'bench' | 'wall' | 'floor' | null;
  /** Degrees the fingers of a hand on the floor turn outwards. */
  fingers: number;
  /** Only the wrists move. */
  wristOnly: boolean;
  /** Seconds of each part and of the rest before it, when they all differ. */
  beats: readonly number[] | null; pauses: readonly number[] | null;
  /** The positions where the movement turns round, when the drawing does not show it. */
  turns: readonly number[] | null;
  /** Runs through all positions without stopping: the seconds from each position to the next, and from the last to the first. */
  flow: readonly number[] | null;
  /** Positions in which both feet are off the floor, however close to it they are. */
  air: readonly number[];
  /** Small movements of balance: 1 is somebody standing on two feet. */
  sway: number;
  /** The way back is not the way out. */
  oneWay: boolean;
}

const BASE: Mechanics = { kind: 'lift', lower: 1.7, lift: 1.15, rest: 0.35, stretch: 0.12, squeeze: 0.25, palm: 'in', wrist: 0, curl: 0, round: 0, side: 0, shrug: 0, hips: 0, trunk: 0, arms: 0, legs: 0, load: 0.9, bow: [0, 0], feet: 'auto', knees: null, heel: null, point: 18, plate: null, anchor: null, behind: false, around: false, plates: 13.5, rack: false, crook: false, laces: false, swings: false, straight: false, grab: false, locked: false, armPad: false, leans: false, fist: false, locks: false, surface: null, fingers: 8, wristOnly: false, beats: null, pauses: null, turns: null, flow: null, air: [], sway: 1, oneWay: false };
type Part = Partial<Mechanics>;

const SQUAT: Part = { lower: 1.9, lift: 1.3, rest: 0.45, stretch: 0.18, hips: 0.35, trunk: 0.3 };
const HINGE: Part = { lower: 2, lift: 1.25, rest: 0.4, stretch: 0.15, squeeze: 0.4, hips: 0.3, trunk: 0.05 };
const STEP: Part = { lower: 1.7, lift: 1.3, rest: 0.4, stretch: 0.2, sway: 1.3 };
/** What a movement family has in common. */
const FAMILY: Record<string, Part> = {
  Press: { load: 0.6, locks: true, lower: 1.7, lift: 1.1, stretch: 0.15, rest: 0.4, palm: 'feet', wrist: 12 },
  'Push-up': { lower: 1.5, lift: 1, stretch: 0.1, rest: 0.3 },
  'Pull-up': { feet: 'air', point: 30, lower: 1.9, lift: 1.3, squeeze: 0.25, rest: 0.45, palm: 'front', arms: -0.15, sway: 0.6 },
  Row: { load: 0.6, lower: 1.6, lift: 0.95, squeeze: 0.35, rest: 0.25, palm: 90, arms: -0.15 },
  Raise: { load: 0.2, lower: 1.9, lift: 1.1, squeeze: 0.2, rest: 0.35, palm: 90 },
  Curl: { load: 0.35, lower: 1.8, lift: 1.1, squeeze: 0.3, rest: 0.3, palm: 0 },
  Dip: { lower: 1.7, lift: 1.1, stretch: 0.15, rest: 0.4 },
  Extension: { load: 0.3, locks: true, lower: 1.7, lift: 1.1, stretch: 0.2, squeeze: 0.3, rest: 0.3, palm: 90 },
  Plank: { lower: 1.2, lift: 1.2, rest: 0.4, squeeze: 1.2, stretch: 0.5, sway: 0.5 },
  Squat: SQUAT,
  Lunge: STEP,
  Hinge: HINGE,
  Deadlift: { ...HINGE, lift: 1.5, lower: 1.7, stretch: 0.35, hips: 0.1, trunk: -0.1 },
  Bridge: { lower: 1.4, lift: 1, squeeze: 0.7, rest: 0.25 },
  'Calf Raise': { knees: [4, 4, 4, 4], lower: 1.6, lift: 0.9, squeeze: 0.5, rest: 0.25, sway: 1.1 },
  Fly: { lower: 2, lift: 1.3, squeeze: 0.3, stretch: 0.25, palm: 'in' },
  Pullover: { lower: 2.1, lift: 1.4, stretch: 0.3, palm: 'up' },
  Pulldown: { lower: 1.8, lift: 1.1, squeeze: 0.3, rest: 0.3, palm: 'front', arms: -0.15 },
  Pull: { load: 0.35, lower: 1.6, lift: 1, squeeze: 0.45, rest: 0.25, palm: 180 },
  Shrug: { lower: 1.3, lift: 0.8, squeeze: 0.6, rest: 0.3 },
  Pushdown: { locks: true, lower: 1.6, lift: 0.95, squeeze: 0.35, rest: 0.2, palm: 180 },
  Kickback: { locks: true, lower: 1.5, lift: 0.95, squeeze: 0.4, rest: 0.25, palm: 90 },
  'Step-up': { ...STEP, lower: 1.7, lift: 1.5, squeeze: 0.45 },
  'Leg Press': { lower: 1.9, lift: 1.25, stretch: 0.15, rest: 0.35, feet: 'plate' },
  Abduction: { swings: true, straight: true, lower: 1.5, lift: 0.95, squeeze: 0.35, sway: 1.3 },
  Adduction: { swings: true, straight: true, lower: 1.6, lift: 1, squeeze: 0.4, sway: 1.3 },
  'Leg Curl': { lower: 1.8, lift: 1.1, squeeze: 0.35, rest: 0.25 },
  Crunch: { lower: 1.5, lift: 1.1, squeeze: 0.4, rest: 0.25 },
  'Sit-up': { lower: 2, lift: 1.5, squeeze: 0.25, rest: 0.3, round: 42 },
  'Leg Raise': { feet: 'air', point: 40, lower: 1.9, lift: 1.2, squeeze: 0.25, rest: 0.25, palm: 'front', sway: 0.6 },
  Rollout: { lower: 2.1, lift: 1.5, stretch: 0.2, rest: 0.4 },
  Rotation: { kind: 'cycle', lower: 1.3, lift: 1.3, rest: 0.15, squeeze: 0.15, stretch: 0.15 },
  'Side Bend': { lower: 1.7, lift: 1.3, stretch: 0.25, rest: 0.3 },
  Hold: { kind: 'hold', lower: 1.4, lift: 1.4, rest: 0.9, squeeze: 2.6 },
  Conditioning: { kind: 'cycle', lower: 0.5, lift: 0.5, rest: 0.05, squeeze: 0.05, stretch: 0.05 },
  Jump: { kind: 'jump' },
  Handstand: { kind: 'hold', lower: 1.4, lift: 1.4, rest: 1.2, squeeze: 1.2, sway: 0.5 },
  'Prone Raise': { lower: 1.5, lift: 1.1, squeeze: 0.5, rest: 0.3, palm: 'down' },
};

/** What is particular to one exercise. */
const OWN: Record<string, Part> = {
  // ---- presses: bar path and palms
  'barbell-bench-press': { bow: [3, 0] }, 'incline-barbell-bench-press': { bow: [2, 0] }, 'decline-barbell-bench-press': { bow: [2, 0] }, 'close-grip-bench-press': { bow: [2, 0] },
  'jm-press': { palm: 'feet' }, 'dumbbell-squeeze-press': { palm: 'in' }, 'kettlebell-floor-press': { palm: ['feet', 'in'] }, 'dumbbell-floor-press': { stretch: 0.4 },
  'dumbbell-overhead-press': { palm: 'front' }, 'seated-dumbbell-shoulder-press': { palm: 'front' }, 'barbell-overhead-press': { palm: 'front' }, 'seated-barbell-shoulder-press': { palm: 'front' },
  'z-press': { palm: 'front' }, 'smith-machine-shoulder-press': { palm: 'front' }, 'machine-shoulder-press': { palm: 'front' }, 'band-overhead-press': { palm: 'front' },
  'arnold-press': { palm: ['back', 'front', 'front'], lift: 1.5, lower: 2 }, 'kettlebell-overhead-press': { palm: ['in', 'front'] }, 'landmine-press': { palm: 'in' },
  'push-press': { palm: 'front', beats: [0.5, 0.55, 1.35], pauses: [0.5, 0.02, 0.5], hips: 0, trunk: 0 }, 'dumbbell-thruster': { rack: [true, true, false, true], palm: 'in', lower: 1.5, lift: 1.15, squeeze: 0.3, hips: 0.3, trunk: 0.3, arms: -0.5 },
  'machine-chest-press': { palm: 'down' }, 'machine-incline-press': { palm: 'down' }, 'cable-chest-press': { palm: 'down' }, 'resistance-band-chest-press': { palm: 'down' }, 'pallof-press': { palm: 'in', squeeze: 1 },
  'cuban-press': { palm: [180, 'front', 'front'], lift: 1.6, lower: 2 },
  // ---- push-ups
  'pseudo-planche-push-up': { fingers: 140 }, 'archer-push-up': { fingers: 30,  lower: 1.9, lift: 1.4 }, 'plank-shoulder-tap': { kind: 'cycle', lower: 0.6, lift: 0.6, squeeze: 0.2, rest: 0.25, stretch: 0.25 },
  // ---- pull-ups and pulldowns
  'chin-up': { palm: 'back' }, 'neutral-grip-pull-up': { palm: 'in' }, 'scapular-pull-up': { locked: true, lower: 1, lift: 0.8, squeeze: 0.5, shrug: [3.5, -2.5] }, 'dead-hang': { locked: true, feet: 'air', point: 30, palm: 'front', shrug: [3, 0.5] },
  'reverse-grip-lat-pulldown': { palm: 'back' }, 'neutral-grip-lat-pulldown': { palm: 'in' }, 'close-grip-lat-pulldown': { palm: 'in' }, 'straight-arm-pulldown': { palm: 180, arms: 0 }, 'circular-cable-pulldown': { beats: [1.1, 1.8], palm: 90, arms: 0 }, 'band-lat-pulldown': { palm: 'in' },
  // ---- rows
  'bent-over-barbell-row': { palm: 180 }, 'pendlay-row': { palm: 180, plates: 18, rest: 0.5, lift: 0.8 }, 'underhand-barbell-row': { palm: 0 }, 'wide-grip-seated-cable-row': { palm: 180, feet: 'air', point: 2, plate: [[2, 'ab'], [3, 'ab']] },
  'seated-cable-row': { trunk: 0.15, feet: 'air', point: 2, plate: [[2, 'ab'], [3, 'ab']] }, 'barbell-upright-row': { load: 0.35, palm: 180, arms: 0 }, 'cable-upright-row': { palm: 180, arms: 0 }, 'machine-high-row': { palm: 180 }, 'renegade-row': { sway: 0.5 },
  // ---- raises and flys
  'dumbbell-front-raise': { palm: 180, kind: 'cycle', lift: 1.1, lower: 1.1 }, 'barbell-front-raise': { palm: 180 }, 'cable-front-raise': { palm: 180 }, 'dumbbell-y-raise': { palm: 90 }, 'face-pull': { palm: ['in', 'front'] },
  'cable-crossover': { bow: [0, 3] }, 'mid-cable-fly': { bow: [0, 3] }, 'high-to-low-cable-fly': { bow: [0, 3] }, 'low-to-high-cable-fly': { bow: [0, 3] },
  // ---- legs that hang or press
  'leg-extension': { feet: 'air', point: 5 }, 'single-leg-leg-extension': { feet: 'air', point: 5 }, 'seated-leg-curl': { feet: 'air', point: 0 }, 'nordic-hamstring-curl': { turns: [0, 2], lower: 2.8, lift: 1.5, stretch: 0.3 }, 'glute-ham-raise': { feet: 'plate', lower: 2.4, lift: 1.9 }, 'reverse-hyperextension': { feet: 'air', point: [4, 15, 35], squeeze: 0.4 }, 'inverted-row': { palm: 'front', feet: 'auto' },
  'standing-calf-raise': { heel: [-14, 46, 20] }, 'smith-machine-calf-raise': { heel: [-14, 46] }, 'donkey-calf-raise': { grab: true, heel: [-14, 46] }, 'seated-calf-raise': { knees: null, heel: [-14, 40] }, 'seated-dumbbell-calf-raise': { knees: null, heel: [-14, 40] },
  'leg-press-calf-raise': { knees: null, feet: 'air', point: [-14, 38], plate: [[3, 'ab'], [4, 'ab'], [5, 'b']] }, 'bodyweight-calf-raise': { heel: [0, 46] }, 'barbell-standing-calf-raise': { heel: [0, 46] }, 'kettlebell-calf-raise': { heel: [0, 46] },
  // ---- arms
  'dumbbell-bicep-curl': { palm: [60, 0, 0, 20] }, 'hammer-wrist-curl': { palm: 90 }, 'hammer-curl': { palm: 90 }, 'cross-body-hammer-curl': { palm: 90, kind: 'cycle', lift: 1.1, lower: 1.1 }, 'preacher-hammer-curl': { palm: 90, armPad: true }, 'preacher-curl': { armPad: true }, 'dumbbell-preacher-curl': { armPad: true }, 'machine-preacher-curl': { armPad: true },
  'alternating-dumbbell-curl': { palm: 10, kind: 'cycle', lift: 1.1, lower: 1.1 }, 'zottman-curl': { palm: [0, 90, 180], oneWay: true, lift: 1.1, lower: 1.9, squeeze: 0.6 }, 'concentration-curl': { squeeze: 0.5 },
  'reverse-curl': { palm: 180 }, 'dumbbell-reverse-curl': { palm: 180 }, 'barbell-reverse-curl': { palm: 180 }, 'drag-curl': { arms: 0 },
  'barbell-wrist-curl': { wristOnly: true, wrist: [48, -52], lower: 1.3, lift: 0.8, squeeze: 0.5 }, 'reverse-wrist-curl': { wristOnly: true, wrist: [-50, 48], palm: 180, lower: 1.3, lift: 0.8, squeeze: 0.5 }, 'behind-the-back-wrist-curl': { behind: true, wristOnly: true, wrist: [26, -48], palm: 180, lower: 1.3, lift: 0.8, squeeze: 0.5 },
  'skull-crushers': { palm: 'feet' }, 'ez-bar-skull-crushers': { palm: 'feet' }, 'dumbbell-skull-crushers': { palm: 'in' }, 'rope-tricep-pushdown': { palm: [90, 120] }, 'reverse-grip-tricep-pushdown': { palm: 0 }, 'single-arm-cable-tricep-extension': { palm: 180 }, 'band-triceps-pushdown': { palm: 90 },
  'tricep-kickback': { palm: 90 }, 'overhead-tricep-extension': { palm: 'up' }, 'seated-overhead-dumbbell-tricep-extension': { palm: 'up' },
  hyperextension: { feet: 'air', point: 0, palm: 'in', lower: 2, lift: 1.5, squeeze: 0.4 }, superman: { feet: 'air', point: 50, palm: 'down', squeeze: 0.9, curl: [0, -18] },
  // ---- squats, lunges
  'bulgarian-split-squat': { laces: true }, 'chair-split-squat': { laces: true }, 'donkey-kick': { feet: 'air', point: [58, 20, 4] }, 'cable-glute-kickback': { swings: true }, 'standing-leg-curl': { swings: true, point: 5 }, 'single-leg-calf-raise': { swings: true, heel: [-14, 46] },
  'heel-elevated-goblet-squat': { knees: [6, 127], heel: [14, 14] },
  'hip-abductor-machine': { feet: 'air', point: 2, swings: false }, 'hip-adductor-machine': { feet: 'air', point: 2, swings: false },
  'box-squat': { stretch: 0.6, hips: 0.5 }, 'wall-sit': { leans: true, kind: 'hold', lower: 1.5, lift: 1.5, rest: 0.6, squeeze: 3, feet: 'stay' }, 'cossack-squat': { kind: 'cycle', lower: 1.5, lift: 1.1, rest: 0.1, stretch: 0.25, squeeze: 0.25, feet: 'stay', hips: 0 },
  'sissy-squat': { hips: -0.2, trunk: 0 }, 'wall-push-up': { surface: 'wall' }, 'incline-push-up': { surface: 'bench' }, 'tricep-bench-dip': { surface: 'bench' }, 'pistol-squat': { lower: 2.3, lift: 1.6, sway: 1.6 }, 'assisted-pistol-squat': { lower: 2.1, lift: 1.5 }, 'shrimp-squat': { lower: 2.1, lift: 1.5, sway: 1.6 },
  'hack-squat': { leans: true, knees: [14, 112], rack: true, palm: 'in', hips: 0, trunk: 0, feet: 'auto' }, 'front-squat': { rack: true, palm: 'front', wrist: 62, hips: 0.1, trunk: 0.1 }, 'cyclist-squat': { knees: [6, 134], heel: [22, 22], hips: 0, trunk: 0.1 },
  'zercher-squat': { palm: 'up', crook: true }, 'dumbbell-front-squat': { rack: true, palm: 'in' }, 'band-squat': { rack: true, palm: 'in' }, 'band-good-morning': { knees: [4, 24], rack: true, palm: 'in' },
  // ---- hinges
  'good-morning': { knees: [4, 16, 24] }, 'bodyweight-good-morning': { knees: [4, 22] },
  'kettlebell-swing': { kind: 'swing', flow: [0.34, 0.36, 0.36, 0.38], palm: 180 },
  'romanian-deadlift': { knees: [5, 15, 22, 13], palm: 180 }, 'conventional-deadlift': { palm: 180, plates: 18, rest: 0.5, lift: 1.6, squeeze: 0.5 }, 'stiff-leg-deadlift': { knees: [4, 8, 11], palm: 180 }, 'smith-machine-romanian-deadlift': { knees: [5, 16, 23], palm: 180 }, 'sumo-deadlift': { palm: 180, plates: 18 }, 'rack-pull': { palm: 180 },
  'dumbbell-romanian-deadlift': { knees: [5, 16, 23], palm: 180 }, 'kettlebell-romanian-deadlift': { palm: 180 }, 'kettlebell-deadlift': { palm: 180 }, 'trap-bar-deadlift': { palm: 90, plates: 18, around: true }, 'barbell-hack-squat': { palm: 180, behind: true, hips: 0.1, trunk: 0.1 }, 'single-leg-romanian-deadlift': { swings: true, palm: 150, sway: 1.7 }, 'bodyweight-single-leg-rdl': { swings: true, sway: 1.7 },
  'cable-pull-through': { knees: [5, 22, 32], palm: 90 }, 'band-romanian-deadlift': { knees: [4, 24], palm: 180 },
  // ---- bridges, trunk
  'frog-pump': { lower: 0.8, lift: 0.6, squeeze: 0.4 }, 'glute-bridge-march': { kind: 'lift', lift: 1, lower: 1, squeeze: 0.3 },
  crunch: { curl: [0, 42], anchor: 'hips' }, 'reverse-crunch': { curl: [0, 30], anchor: 'shoulders' }, 'bicycle-crunch': { kind: 'cycle', lift: 0.95, lower: 0.95, squeeze: 0.15, curl: 34 }, 'v-up': { curl: [0, 22], round: 16 }, 'toe-touch-crunch': { curl: [0, 64] }, 'cable-crunch': { curl: [6, 64] }, 'machine-ab-crunch': { curl: [0, 46] },
  'sit-up': { curl: [0, 10] }, 'decline-sit-up': { curl: [0, 10] }, 'hollow-body-hold': { kind: 'hold', lower: 1.3, lift: 1.3, squeeze: 2.6, curl: [0, 24] }, 'hollow-rock': { kind: 'swing', lift: 0.75, lower: 0.75, rest: 0, squeeze: 0, stretch: 0, curl: 24 },
  'hanging-leg-raise': { locked: true, curl: [0, 24] }, 'hanging-knee-raise': { locked: true, curl: [0, 34] }, 'captains-chair-knee-raise': { curl: [0, 24] }, 'flutter-kicks': { kind: 'cycle', lift: 0.42, lower: 0.42, rest: 0, squeeze: 0, stretch: 0, curl: 12 }, 'lying-leg-raise': { curl: [0, 6] },
  'russian-twist': { curl: 20, lift: 0.95, lower: 0.95 }, 'weighted-russian-twist': { curl: 20, lift: 1.1, lower: 1.1 }, 'woodchopper-high-to-low': { kind: 'lift', lift: 0.95, lower: 1.5, hips: 0.2, trunk: 0.2, arms: -0.1 }, 'woodchopper-low-to-high': { kind: 'lift', lift: 1, lower: 1.5, hips: 0.2, trunk: 0.2, arms: -0.1 },
  'landmine-rotation': { lift: 1.1, lower: 1.1, trunk: 0.15 }, 'dumbbell-side-bend': { side: [0, 30] }, 'cable-side-bend': { side: [0, 30] },
  'forearm-plank': { kind: 'hold', lower: 1.3, lift: 1.3, rest: 0.6, squeeze: 3.2 }, 'side-plank': { kind: 'hold', lower: 1.4, lift: 1.4, rest: 0.6, squeeze: 3 }, 'dead-bug-core': { kind: 'hold', lower: 1.3, lift: 1.3, squeeze: 2, palm: 'down' },
  'dead-bug': { kind: 'cycle', lower: 1.3, lift: 1.2, rest: 0.2, squeeze: 0.2, stretch: 0.35, palm: 'in' }, 'bird-dog': { kind: 'cycle', feet: 'air', point: 50, lower: 1.2, lift: 1.3, squeeze: 0.6, rest: 0.3, stretch: 0.3, palm: 'in' },
  'ab-wheel-rollout': { fist: true, curl: [14, 2], palm: 'down' },
  'plate-pinch-hold': { palm: 90 }, 'farmers-hold': { palm: 90 },
  // ---- shrugs: the shoulder blades do all of it
  'dumbbell-shrug': { shrug: [-1, 6] }, 'barbell-shrug': { palm: 180, shrug: [-1, 6] },
  // ---- jumps, steps and other movements that run through (positions in data/rig/sequences.ts)
  'jump-squat': { kind: 'jump', flow: [0.35, 0.55, 0.18, 0.16, 0.25, 0.26, 0.2, 0.5], air: [5], point: 48, palm: 90 },
  'jumping-jack': { kind: 'jump', flow: [0.11, 0.13, 0.12, 0.12, 0.11, 0.13, 0.12, 0.12], air: [3, 7], point: 34, palm: 90 },
  'high-knees': { kind: 'cycle', flow: [0.1, 0.11, 0.11, 0.1, 0.11, 0.11], point: 26, palm: 90 },
  'march-in-place': { kind: 'cycle', flow: [0.32, 0.3, 0.32, 0.3], point: 22, palm: 90 },
  'shadow-boxing': { fist: true, kind: 'cycle', flow: [0.17, 0.2, 0.16, 0.2, 0.24, 0.22], palm: [90, 170, 90, 90, 170, 90] },
  burpee: { kind: 'jump', flow: [0.3, 0.26, 0.24, 0.22, 0.5, 0.42, 0.22, 0.26, 0.28, 0.17, 0.224, 0.239, 0.17, 0.5], air: [3, 7, 11], point: 44, palm: 90 },
  'step-back-burpee': { kind: 'cycle', flow: [0.4, 0.4, 0.4, 0.32, 0.36, 0.36, 0.34, 0.35, 0.34, 0.36, 0.36, 0.32, 0.45, 0.45], palm: 90 },
  'skater-hop': { kind: 'jump', flow: [0.2, 0.27, 0.14, 0.18, 0.2, 0.27, 0.14, 0.18], air: [3, 7], point: 30, palm: 90 },
  'jump-lunge': { kind: 'jump', flow: [0.27, 0.2, 0.22, 0.26, 0.27, 0.2, 0.22, 0.26], air: [2, 6], point: 40, palm: 90 },
  'explosive-push-up': { kind: 'jump', surface: 'floor', flow: [0.3, 0.14, 0.14, 0.5, 0.18] },
  'hamstring-walkout': { kind: 'cycle', flow: [0.42, 0.42, 0.42, 0.5, 0.42, 0.42, 0.42, 0.5], heel: [-14], palm: 'down' },
  'plank-up-down': { kind: 'cycle', flow: [0.45, 0.75, 0.75, 0.45, 0.8, 0.8], sway: 0.5 },
  'mountain-climber': { kind: 'cycle', flow: [0.22, 0.2, 0.22, 0.2], air: [1, 3], point: 20 },
  swimmer: { kind: 'cycle', lift: 0.5, lower: 0.5, rest: 0, squeeze: 0 }, 'reverse-snow-angel': { lift: 1.6, lower: 1.8, palm: 'down' },
};

const made = new Map<string, Mechanics>();
export function mechanicsOf(ex: Pick<Exercise, 'name'> & { id?: string; category?: string }): Mechanics {
  const id = ex.id ?? '', key = `${id}|${ex.category ?? ''}|${ex.name}`, hit = made.get(key);
  if (hit) return hit;
  const family = ex.category ? FAMILY[ex.category] : undefined, m = { ...BASE, ...family, ...(Object.hasOwn(OWN, id) ? OWN[id] : {}) };
  made.set(key, m);
  return m;
}
/** The value for one position. */
export const perKey = <T,>(v: T | readonly T[], i: number): T => (Array.isArray(v) ? (v as readonly T[])[Math.min(i, v.length - 1)] : (v as T));
