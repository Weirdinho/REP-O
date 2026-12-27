import type { LibraryExercise } from './builder.ts';
import { renderViews, seg, bench, cable, post, ANKLE_H, STAND_HIP_Y, type Frame, type V3, type SceneSeg, type LegSpec, type ArmSpec } from '../rig/rig.ts';

const LIB: LibraryExercise[] = [];

// ---------------------------------------------------------------- helpers
const D = Math.PI / 180;
const sn = (d: number) => Math.sin(d * D);
const cs = (d: number) => Math.cos(d * D);
type Sd = -1 | 1;
const SIDES: Sd[] = [-1, 1];
const armsOf = (w: (s: Sd) => V3, pole: (s: Sd) => V3): { armL: ArmSpec; armR: ArmSpec } => ({
  armL: { wrist: w(-1), pole: pole(-1) },
  armR: { wrist: w(1), pole: pole(1) },
});
const legsOf = (a: (s: Sd) => V3, pole: (s: Sd) => V3): { legL: LegSpec; legR: LegSpec } => ({
  legL: { ankle: a(-1), pole: pole(-1) },
  legR: { ankle: a(1), pole: pole(1) },
});

/** Lying/seated bench geometry. theta = backrest angle from horizontal (0 flat, +incline, -decline). */
interface Bench {
  pitch: number;
  hip: V3;
  scene: SceneSeg[];
  /** (y,z) of a point `s` along the spine from the hip, plus `off` along the chest normal */
  pt: (s: number, off?: number) => [number, number];
}
function mkBench(theta: number, hipY: number): Bench {
  const up: [number, number] = [sn(theta), -cs(theta)];
  const n: [number, number] = [cs(theta), sn(theta)];
  const P0: [number, number] = [hipY - 26 * n[0], -26 * n[1]];
  const at = (k: number): V3 => [0, P0[0] + k * up[0], P0[1] + k * up[1]];
  let scene: SceneSeg[];
  if (theta === 0) {
    scene = bench(at(104), at(-36), 34);
  } else if (theta > 0) {
    const q = at(60);
    scene = [
      seg(at(-4), at(104), 34),
      seg([0, P0[0] - 2, P0[1] + 2], [0, P0[0] - 2, P0[1] + 42], 34),
      seg([0, 0, P0[1] + 40], [0, P0[0] - 8, P0[1] + 40], 5),
      seg([0, 0, q[2] - 14], [0, q[1], q[2]], 5),
    ];
  } else {
    const head = at(104);
    const foot = at(-40);
    scene = [
      seg(head, foot, 34),
      seg([0, 0, head[2]], [0, Math.max(head[1] - 6, 0), head[2]], 5),
      seg([0, 0, foot[2]], [0, foot[1] - 6, foot[2]], 5),
    ];
  }
  return {
    pitch: theta - 90,
    hip: [0, hipY, 0],
    scene,
    pt: (s, off = 0) => [hipY + s * up[0] + off * n[0], s * up[1] + off * n[1]],
  };
}

const flatFeet = legsOf((s) => [s * 20, ANKLE_H, 34], (s) => [s * 0.3, 0.4, 1]);

interface PressOpt {
  prop: 'barbell' | 'dumbbell';
  topX: number;
  botX: number;
  touchS: number;
  touchOff?: number;
  /** extra z shift of the lockout wrist relative to the shoulder */
  topDz?: number;
  botDz?: number;
  legs?: { legL: LegSpec; legR: LegSpec };
  extra?: SceneSeg[];
  topLabel?: string;
  botLabel?: string;
  tilt?: number;
  frontShift?: number;
  sideShift?: number;
  botPole?: (s: Sd) => V3;
}
function pressViews(b: Bench, o: PressOpt) {
  const sh = b.pt(58);
  const ch = b.pt(o.touchS, o.touchOff ?? 10);
  const scene = [...b.scene, ...(o.extra ?? [])];
  const legs = o.legs ?? flatFeet;
  const base = { hip: b.hip, pitch: b.pitch, prop: o.prop, scene, ...legs } as const;
  const top: Frame = {
    ...base, label: o.topLabel ?? 'Arms Locked Out', phase: 'Setup',
    ...armsOf((s) => [s * o.topX, sh[0] + 58, sh[1] + (o.topDz ?? 0)], (s) => [s * 0.5, -0.4, 0]),
  };
  const bot: Frame = {
    ...base, label: o.botLabel ?? 'Bar To Chest', phase: 'Eccentric',
    ...armsOf((s) => [s * o.botX, ch[0], ch[1] + (o.botDz ?? 0)], o.botPole ?? ((s) => [s * 0.7, -1, 0])),
  };
  return renderViews([top, bot], { frontTilt: o.tilt ?? 0.45, frontShift: o.frontShift ?? 0, sideShift: o.sideShift ?? 22 });
}

const push = (e: LibraryExercise) => { LIB.push(e); };

// ---------------------------------------------------------------- bench presses
push({
  id: 'incline-barbell-bench-press', name: 'Incline Barbell Bench Press',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps'], equipment: 'Barbell & Incline Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Incline Bench Press', 'Incline Barbell Press'],
  muscles: { primary: ['chest', 'shoulders'], secondary: ['triceps', 'traps'] },
  start: 'Set the bench to roughly 30–40°. Lie back with eyes under the bar, feet flat, shoulder blades pinched down and back, and take a grip just outside shoulder width. Unrack and hold the bar over your upper chest with arms straight.',
  steps: [
    'Unrack and settle the bar over the line of your collarbones with elbows locked.',
    'Lower the bar under control, elbows tucked about 45–60° from your torso, toward the upper chest just below the collarbone.',
    'Touch lightly with forearms vertical, then drive the bar up and slightly back toward the rack.',
    'Lock out with the bar stacked over your shoulder joints, then repeat.',
  ],
  technique: ['Keep your upper back pressed into the pad and ribs down; do not shrug the shoulders toward the ears.', 'Aim for a forearm that is vertical at the bottom, wrists stacked over elbows.', 'Bar path is a slight arc: touch the upper chest, finish over the shoulders.'],
  breathing: 'Breathe in and brace as you lower the bar; exhale through the sticking point as you press.',
  mistakes: ['Setting the bench too steep (above ~45°), which turns the lift into a shoulder press.', 'Flaring the elbows to 90°, loading the shoulder joint instead of the chest.', 'Bouncing the bar off the chest or lifting the hips off the seat.'],
  safety: ['Use a spotter or safety arms set just above chest height.', 'Re-rack deliberately: guide the bar back until it clearly rests in the hooks.'],
  sets: 4, reps: '6-10', rest: 120,
  related: ['barbell-bench-press', 'incline-dumbbell-press', 'decline-barbell-bench-press', 'machine-incline-press'],
  views: pressViews(mkBench(35, 50), { prop: 'barbell', topX: 28, botX: 32, touchS: 50, touchOff: 10, topDz: 2 }),
});

(() => {
  const b = mkBench(-20, 78);
  const foot = b.pt(-40, -26);
  const rollerY = 53;
  push({
    id: 'decline-barbell-bench-press', name: 'Decline Barbell Bench Press',
    group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Barbell & Decline Bench',
    difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    aliases: ['Decline Bench Press'],
    muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
    start: 'Lock your ankles securely under the foot rollers of a 15–25° decline bench and lie back with head lower than hips. Grip the bar slightly wider than shoulders and unrack it over your lower chest.',
    steps: [
      'Unrack with a spotter or hand-off and hold the bar over your chest with locked elbows.',
      'Lower the bar to the lower chest around the bottom of the sternum, elbows about 45° from the torso.',
      'Pause briefly without relaxing, then press the bar up in a straight line to lockout.',
      'Re-rack by sliding the bar back until it contacts the uprights.',
    ],
    technique: ['Keep shoulder blades tucked and the bar over the lower chest, not the neck.', 'The shortened range lets you handle heavier loads; still touch the chest every rep.', 'Keep wrists straight and grip tight, thumbs wrapped around the bar.'],
    breathing: 'Inhale and brace before lowering; exhale on the press. Do not hold the breath for long sets as blood rushes to the head.',
    mistakes: ['Feet not secure under the rollers so you slide on the pad.', 'Letting the bar drift toward the face on the way up.', 'Using a steep decline that causes dizziness and cuts range of motion.'],
    safety: ['Always use a spotter: you cannot easily bail out of a decline press.', 'Skip it if you have uncontrolled high blood pressure or feel lightheaded when inverted.'],
    sets: 3, reps: '6-10', rest: 120,
    related: ['barbell-bench-press', 'decline-dumbbell-press', 'incline-barbell-bench-press', 'smith-machine-bench-press'],
    views: pressViews(b, {
      prop: 'barbell', topX: 28, botX: 32, touchS: 38, touchOff: 10, topDz: 2, tilt: 0.4, sideShift: 12,
      legs: legsOf((s) => [s * 14, 44, 58], (s) => [s * 0.2, 1, 0.3]),
      extra: [seg([-18, rollerY, 58], [18, rollerY, 58], 12), seg([0, 0, 70], [0, rollerY, 70], 6), seg([0, foot[0], foot[1]], [0, rollerY, 70], 6)],
    }),
  });
})();

push({
  id: 'flat-dumbbell-press', name: 'Flat Dumbbell Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Dumbbell & Flat Bench',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Dumbbell Bench Press', 'DB Bench Press'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
  start: 'Sit on a flat bench with dumbbells on your thighs, kick them up as you lie back, and set your shoulder blades back and down. Hold the dumbbells over your chest, palms facing forward or slightly inward.',
  steps: [
    'Press both dumbbells up until the arms are straight over the shoulders.',
    'Lower them in a controlled arc until your upper arms are just below bench level and the dumbbells sit beside the mid-chest.',
    'Keep forearms vertical and elbows about 45–70° from the torso.',
    'Press up and slightly inward until the dumbbells nearly touch at the top.',
  ],
  technique: ['Let the dumbbells travel deeper than a barbell would, for a full chest stretch without shoulder pain.', 'Keep wrists neutral and the dumbbells level, not tipping back.', 'Drive through the whole hand and keep feet planted.'],
  breathing: 'Inhale on the way down, exhale as you press up.',
  mistakes: ['Clanking the dumbbells together hard at the top.', 'Dropping the elbows to 90° from the torso.', 'Uneven lockout, with one arm racing ahead of the other.'],
  safety: ['Kick the dumbbells up with your knees and set them down on your thighs when finished; do not drop them from lockout.', 'Choose a load you can control; ask for a hand-off on heavy sets.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['barbell-bench-press', 'incline-dumbbell-press', 'dumbbell-squeeze-press', 'decline-dumbbell-press'],
  views: pressViews(mkBench(0, 50), { prop: 'dumbbell', topX: 13, botX: 38, touchS: 44, touchOff: 6, topLabel: 'Dumbbells Together', botLabel: 'Deep Stretch' }),
});

(() => {
  const b = mkBench(-20, 78);
  const foot = b.pt(-40, -26);
  push({
    id: 'decline-dumbbell-press', name: 'Decline Dumbbell Press',
    group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Dumbbell & Decline Bench',
    difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
    muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
    start: 'Hook your ankles under the rollers of a decline bench and lie back holding a dumbbell on each thigh, then kick them to your chest. Press them up so they are stacked over your lower chest.',
    steps: [
      'With arms straight, hold the dumbbells over the lower chest with palms facing your feet.',
      'Lower them in a smooth arc to either side of the lower ribs, elbows around 45–60° from your body.',
      'Press up and together, following the same arc until your arms are locked.',
      'Lower the dumbbells to your thighs and sit up before unhooking your feet.',
    ],
    technique: ['Move on a slightly curved path that finishes over the lower chest.', 'Keep both dumbbells level and at the same height.', 'Take a firm foot lock so your hips stay still.'],
    breathing: 'Breathe in on the lowering phase and out through the press, staying relaxed in the face.',
    mistakes: ['Over-arching the back to meet the dumbbells.', 'Using a weight too heavy to get into position safely.', 'Letting the dumbbells drift toward the face at lockout.'],
    safety: ['Get the dumbbells into and out of position by sitting up and using your thighs as a ramp.', 'Stop if you feel head pressure or dizziness.'],
    sets: 3, reps: '8-12', rest: 90,
    related: ['flat-dumbbell-press', 'decline-barbell-bench-press', 'incline-dumbbell-press', 'barbell-bench-press'],
    views: pressViews(b, {
      prop: 'dumbbell', topX: 13, botX: 36, touchS: 38, touchOff: 6, tilt: 0.4, sideShift: 12, topLabel: 'Arms Locked Out', botLabel: 'Dumbbells At Lower Chest',
      legs: legsOf((s) => [s * 14, 44, 58], (s) => [s * 0.2, 1, 0.3]),
      extra: [seg([-18, 53, 58], [18, 53, 58], 12), seg([0, 0, 70], [0, 53, 70], 6), seg([0, foot[0], foot[1]], [0, 53, 70], 6)],
    }),
  });
})();

push({
  id: 'smith-machine-bench-press', name: 'Smith Machine Bench Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Smith Machine & Flat Bench',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Smith Bench Press'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
  start: 'Slide a flat bench into the Smith machine so the bar lines up with your lower chest when lying down. Set your shoulder blades, plant your feet, grip just outside shoulder width, and rotate the bar to unhook it.',
  steps: [
    'Press the bar up so your arms are straight over your chest.',
    'Lower the bar along its fixed track to the lower chest, elbows about 45–60° from the body.',
    'Touch lightly, then press back up to lockout.',
    'Rotate the bar to re-hook it on the catches at the end of the set.',
  ],
  technique: ['Position the bench so your forearms are vertical at the bottom; the fixed track will not forgive a bad setup.', 'Keep feet slightly forward and glutes on the bench.', 'Use the guided path to push close to failure with safety catches set.'],
  breathing: 'Inhale at the top and brace; exhale through the press.',
  mistakes: ['Bench too far forward or back so the bar path forces awkward wrist/elbow angles.', 'Locking elbows hard and bouncing the bar.', 'Forgetting to set the safety stops.'],
  safety: ['Set the safety stops just above chest height before starting.', 'Rotate the bar to hook it as soon as form breaks down.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['barbell-bench-press', 'flat-dumbbell-press', 'machine-chest-press', 'incline-barbell-bench-press'],
  views: pressViews(mkBench(0, 50), { prop: 'barbell', topX: 28, botX: 30, touchS: 44, touchOff: 10, topDz: 4, botDz: 4, extra: [post(-62, -54), post(62, -54)], frontShift: 0 }),
});

push({
  id: 'dumbbell-squeeze-press', name: 'Dumbbell Squeeze Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Dumbbell & Flat Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Close-Grip Dumbbell Press', 'Hex Press', 'Glute Squeeze Press'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
  start: 'Lie on a flat bench holding two dumbbells pressed together end to end over your chest, palms facing each other. Plant your feet and set your shoulder blades back and down.',
  steps: [
    'Squeeze the dumbbells together as hard as you can and hold this isometric squeeze throughout the set.',
    'Lower them slowly to the middle of your chest, keeping elbows tucked about 30–45°.',
    'Press straight up while still squeezing until arms are fully extended.',
    'Repeat without letting the dumbbells separate.',
  ],
  technique: ['The squeeze drives constant inner-chest tension; light weights are enough.', 'Keep the dumbbells touching, handles parallel to the line of your body.', 'Move slowly so the squeeze never lapses.'],
  breathing: 'Exhale on the press and inhale during a slow lowering phase.',
  mistakes: ['Going too heavy so the squeeze fades.', 'Flaring the elbows wide.', 'Letting the dumbbells roll toward the face.'],
  safety: ['Keep the load light; a dropped dumbbell lands on your face or chest.', 'Set the dumbbells down on your thighs, not the floor from above.'],
  sets: 3, reps: '10-15', rest: 75,
  related: ['flat-dumbbell-press', 'dumbbell-fly', 'push-up', 'cable-crossover'],
  views: pressViews(mkBench(0, 50), { prop: 'dumbbell', topX: 9, botX: 9, touchS: 44, touchOff: 20, botDz: 4, topLabel: 'Squeeze At Lockout', botLabel: 'Squeezed To Mid Chest', botPole: (s) => [s * 0.5, -1, -0.2] }),
});

(() => {
  const mat = seg([0, 2, -100], [0, 2, 44], 4);
  const hip: V3 = [0, 12, 0];
  const sh: V3 = [0, 12, -58];
  const legs = legsOf((s) => [s * 20, ANKLE_H + 2, 40], (s) => [s * 0.3, 1, 1]);
  const base = { hip, pitch: -90, prop: 'dumbbell' as const, scene: [mat], ...legs };
  const top: Frame = { ...base, label: 'Arms Locked Out', phase: 'Setup', ...armsOf((s) => [s * 14, sh[1] + 58, sh[2] + 2], (s) => [s * 0.5, -0.4, 0]) };
  const bot: Frame = { ...base, label: 'Elbows Touch Floor', phase: 'Pause', ...armsOf((s) => [s * 40, 40, sh[2] + 2], (s) => [s * 1, -1, -0.2]) };
  push({
    id: 'dumbbell-floor-press', name: 'Dumbbell Floor Press',
    group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Press',
    aliases: ['Floor Press'],
    muscles: { primary: ['chest', 'triceps'], secondary: ['shoulders'] },
    start: 'Lie on the floor with knees bent and feet flat, holding a dumbbell in each hand over your chest with palms facing each other or forward.',
    steps: [
      'Lower the dumbbells slowly until the backs of your upper arms rest on the floor.',
      'Pause for a second without relaxing, keeping forearms vertical.',
      'Press the dumbbells up and slightly together until your arms are straight.',
      'Return under control and repeat, keeping elbows about 45° from your ribs.',
    ],
    technique: ['The floor stops your elbows, limiting shoulder stretch and emphasising the lockout half of the press.', 'Keep your upper back flat and shoulder blades pulled together on the floor.', 'Pause every rep to remove the stretch reflex.'],
    breathing: 'Inhale as you lower, exhale during the press.',
    mistakes: ['Bouncing the elbows off the floor.', 'Flaring the elbows straight out to the sides.', 'Arching the lower back to push harder.'],
    safety: ['Use a mat or soft floor to protect elbows.', 'Bring the dumbbells to your thighs and roll to sitting to finish.'],
    sets: 3, reps: '8-12', rest: 75,
    related: ['flat-dumbbell-press', 'push-up', 'dumbbell-squeeze-press', 'resistance-band-chest-press'],
    views: renderViews([top, bot], { frontTilt: 0.45, sideShift: 22 }),
  });
})();

// ---------------------------------------------------------------- seated machines
interface Seated { pitch: number; hip: V3; scene: SceneSeg[]; pt: (s: number) => [number, number] }
function mkSeated(pitch: number): Seated {
  const hipY = 53;
  const up: [number, number] = [cs(pitch), sn(pitch)];
  const n: [number, number] = [-sn(pitch), cs(pitch)];
  const base: [number, number] = [hipY - 20 * n[0], -20 * n[1]];
  const at = (k: number): V3 => [0, base[0] + k * up[0], base[1] + k * up[1]];
  return {
    pitch, hip: [0, hipY, 0],
    scene: [
      seg([0, 36, -18], [0, 36, 34], 16),
      seg(at(-8), at(92), 24),
      seg([0, 0, -40], [0, 150, -40], 6),
      seg([0, 0, 30], [0, 36, 30], 5),
    ],
    pt: (s) => [hipY + s * up[0], s * up[1]],
  };
}
const seatedLegs = legsOf((s) => [s * 18, ANKLE_H, 40], (s) => [s * 0.25, 0.2, 1]);

function machinePress(m: Seated, o: { start: (s: Sd) => V3; end: (s: Sd) => V3; pivot: (s: Sd) => V3; labels: [string, string]; pole: (s: Sd) => V3 }) {
  const mk = (label: string, phase: Frame['phase'], w: (s: Sd) => V3): Frame => ({
    hip: m.hip, pitch: m.pitch, label, phase, ...seatedLegs,
    scene: [...m.scene, seg(o.pivot(-1), w(-1), 6), seg(o.pivot(1), w(1), 6)],
    ...armsOf(w, o.pole),
  });
  return renderViews([mk(o.labels[0], 'Setup', o.end), mk(o.labels[1], 'Eccentric', o.start)], { frontTilt: 0, sideShift: 12 });
}

push({
  id: 'machine-chest-press', name: 'Machine Chest Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Seated Chest Press', 'Chest Press Machine'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders'] },
  start: 'Adjust the seat so the handles line up with the middle of your chest. Sit with your back flat on the pad, feet planted, and grip the handles with wrists straight and shoulder blades pulled back.',
  steps: [
    'Press the handles forward until your arms are almost fully straight.',
    'Pause briefly without locking the elbows hard.',
    'Return slowly until the handles are level with the chest and you feel a stretch.',
    'Keep the weight stack from touching down between reps.',
  ],
  technique: ['Keep your back and head against the pad throughout.', 'Push through the palms with elbows about 45–60° from the torso.', 'Control the return for about 2–3 seconds.'],
  breathing: 'Exhale as you press forward; inhale as the handles return.',
  mistakes: ['Seat too high or low so the handles pull the shoulders forward.', 'Shrugging shoulders toward ears.', 'Letting the weight stack slam back.'],
  safety: ['Set the seat before loading the pin.', 'Use the starting-position handle if available to avoid over-stretching the shoulders.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['barbell-bench-press', 'machine-incline-press', 'smith-machine-bench-press', 'pec-deck-fly'],
  views: machinePress(mkSeated(-6), {
    start: (s) => [s * 34, 100, 10], end: (s) => [s * 22, 104, 52], pivot: (s) => [s * 44, 118, -40],
    labels: ['Arms Extended', 'Handles At Chest'], pole: (s) => [s * 1, -0.5, -0.3],
  }),
});

push({
  id: 'machine-incline-press', name: 'Machine Incline Press',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps'], equipment: 'Machine',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Incline Chest Press Machine', 'Seated Incline Press'],
  muscles: { primary: ['chest', 'shoulders'], secondary: ['triceps'] },
  start: 'Sit on the incline-press machine with your back reclined against the pad, feet flat, and handles level with your upper chest. Set shoulder blades back and grip the handles with wrists stacked over elbows.',
  steps: [
    'Press the handles up and forward along the machine track until your arms are nearly straight.',
    'Squeeze the upper chest at the top without shrugging.',
    'Let the handles return slowly until your elbows are just behind your torso and your chest stretches.',
    'Repeat while keeping the back of your head, shoulders and hips on the pad.',
  ],
  technique: ['Match the seat height so the handles start at upper-chest level.', 'Drive the elbows forward and slightly in rather than flaring.', 'Keep your ribs down and avoid arching.'],
  breathing: 'Breathe out as you press, in as you return.',
  mistakes: ['Seat too low so the handles start below the chest.', 'Shrugging the traps to finish the rep.', 'Cutting the range short at the bottom.'],
  safety: ['Adjust the seat and any range limiter before loading weight.', 'Stop the set before the stack bounces or your lower back lifts off the pad.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['incline-barbell-bench-press', 'incline-dumbbell-press', 'machine-chest-press', 'incline-dumbbell-fly'],
  views: machinePress(mkSeated(-25), {
    start: (s) => [s * 34, 112, -2], end: (s) => [s * 22, 140, 22], pivot: (s) => [s * 44, 126, -40],
    labels: ['Arms Extended', 'Handles At Upper Chest'], pole: (s) => [s * 1, -0.6, -0.4],
  }),
});

// ---------------------------------------------------------------- standing band / cable press
function standPress(o: { anchor: (s: Sd) => V3; extra: SceneSeg[]; labels: [string, string] }) {
  const legs = { legL: { ankle: [-12, ANKLE_H, -18] as V3, pole: [-0.2, 0.2, 1] as V3 }, legR: { ankle: [12, ANKLE_H, 26] as V3, pole: [0.2, 0.2, 1] as V3 } };
  const mk = (label: string, phase: Frame['phase'], w: (s: Sd) => V3): Frame => ({
    hip: [0, 80, 0], pitch: 10, label, phase, ...legs,
    scene: [...o.extra, cable(o.anchor(-1), w(-1)), cable(o.anchor(1), w(1))],
    ...armsOf(w, (s) => [s * 1, -0.5, -0.2]),
  });
  return renderViews([
    mk(o.labels[0], 'Setup', (s) => [s * 12, 134, 64]),
    mk(o.labels[1], 'Eccentric', (s) => [s * 30, 126, 22]),
  ], { frontTilt: 0.2, sideShift: 22 });
}

push({
  id: 'resistance-band-chest-press', name: 'Resistance Band Chest Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Resistance Band',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Press',
  aliases: ['Band Chest Press', 'Standing Band Press'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders', 'abs'] },
  start: 'Anchor a band at chest height behind you (post, door anchor or wrapped around your upper back). Stand in a split stance, hands at the sides of your chest holding the handles, elbows bent behind the torso and a slight forward lean.',
  steps: [
    'Brace your core and press both hands straight forward until your arms are almost straight.',
    'Squeeze your chest as the hands come together at arm length.',
    'Control the band back until your elbows are slightly behind your torso.',
    'Maintain tension on the band throughout; do not let it go slack.',
  ],
  technique: ['Keep the split stance steady; the band tries to pull you backward.', 'Keep wrists straight and press at chest height.', 'Choose a band that lets you finish the rep with a firm squeeze at the end.'],
  breathing: 'Exhale as you press out; inhale while the band pulls your hands back.',
  mistakes: ['Standing too close to the anchor so the band has no tension at the start.', 'Leaning back to push.', 'Letting hands drift above shoulder level.'],
  safety: ['Check the band for nicks or tears before every session.', 'Use a secure anchor so it cannot release and snap back.'],
  sets: 3, reps: '12-20', rest: 60,
  related: ['push-up', 'cable-chest-press', 'dumbbell-floor-press', 'machine-chest-press'],
  views: standPress({ anchor: () => [0, 126, -72], extra: [post(0, -76, 170)], labels: ['Arms Extended', 'Hands At Chest'] }),
});

push({
  id: 'cable-chest-press', name: 'Standing Cable Chest Press',
  group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders', 'Abs & Core'], equipment: 'Cable',
  difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Press',
  aliases: ['Cable Chest Press', 'Standing Cable Press'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders', 'abs'] },
  start: 'Set both pulleys to mid-chest height and attach single handles. Hold one in each hand, step forward into a split stance with a slight forward lean and hands at the sides of your chest.',
  steps: [
    'Press both handles forward and slightly inward until your arms are straight.',
    'Squeeze your pecs for a count at the front.',
    'Return slowly until your hands are beside the chest and elbows are just behind the torso.',
    'Keep the torso still, using core bracing to resist the cable pull.',
  ],
  technique: ['Constant cable tension means no resting point: stay controlled in both directions.', 'Keep elbows about 45–60° from your body.', 'Do not rotate toward either side; press symmetrically.'],
  breathing: 'Exhale during the push, inhale on the return.',
  mistakes: ['Letting the weight stack touch between reps.', 'Pressing up or down rather than straight out.', 'Using the torso to shove the handles forward.'],
  safety: ['Step back until you feel the cable tension before starting.', 'Release the handles slowly and return them to the stack.'],
  sets: 3, reps: '10-15', rest: 75,
  related: ['resistance-band-chest-press', 'machine-chest-press', 'mid-cable-fly', 'barbell-bench-press'],
  views: standPress({ anchor: (s) => [s * 52, 132, -64], extra: [post(-52, -66, 180), post(52, -66, 180)], labels: ['Arms Extended', 'Hands At Chest'] }),
});

// ---------------------------------------------------------------- standing cable flies
interface CableFly {
  pitch: number; pulley: (s: Sd) => V3; open: (s: Sd) => V3; close: (s: Sd) => V3;
  openPole?: (s: Sd) => V3; closePole?: (s: Sd) => V3; stag?: [number, number]; labels: [string, string];
}
function cableFlyViews(o: CableFly) {
  const [zf, zr] = o.stag ?? [24, -16];
  const legs = { legL: { ankle: [-12, ANKLE_H, zr] as V3, pole: [-0.2, 0.2, 1] as V3 }, legR: { ankle: [12, ANKLE_H, zf] as V3, pole: [0.2, 0.2, 1] as V3 } };
  const towers = [post(-78, -25), post(78, -25)];
  const mk = (label: string, phase: Frame['phase'], w: (s: Sd) => V3, pole: (s: Sd) => V3): Frame => ({
    hip: [0, 82, 0], pitch: o.pitch, label, phase, ...legs,
    scene: [...towers, cable(o.pulley(-1), w(-1)), cable(o.pulley(1), w(1))],
    ...armsOf(w, pole),
  });
  return renderViews([
    mk(o.labels[0], 'Setup', o.close, o.closePole ?? ((s) => [s * 1, 0.1, 0])),
    mk(o.labels[1], 'Eccentric', o.open, o.openPole ?? ((s) => [s * 1, 0, 0.3])),
  ], { frontTilt: 0.2, sideShift: 22 });
}

push({
  id: 'mid-cable-fly', name: 'Mid Cable Fly',
  group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Cable',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Standing Cable Fly', 'Cable Chest Fly'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'biceps'] },
  start: 'Set both pulleys to shoulder height with single handles attached. Stand in the middle in a split stance with a slight forward lean, handles in hands and arms open to the sides with soft elbows so you feel a stretch across the chest.',
  steps: [
    'Brace your core and hold a fixed slight bend in your elbows.',
    'Sweep the handles forward in a wide hugging arc until the hands meet in front of the chest.',
    'Squeeze the pecs for a second at the point where the hands touch.',
    'Reverse the arc slowly, letting the elbows travel back only as far as comfortable.',
  ],
  technique: ['Imagine hugging a barrel: the elbow angle stays constant and the shoulders do the arc.', 'Keep your ribs down and torso still against the cable pull.', 'Stop opening up when the chest is stretched, before the shoulders roll forward.'],
  breathing: 'Exhale as you bring the hands together; inhale on the return.',
  mistakes: ['Bending and straightening the elbows so it becomes a press.', 'Swinging the torso to move the handles.', 'Dumping the weight at the end of the stretch.'],
  safety: ['Start light to learn the arc; the shoulder is stretched under load.', 'Never let go of a handle while it is under tension.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['high-to-low-cable-fly', 'low-to-high-cable-fly', 'cable-crossover', 'dumbbell-fly'],
  views: cableFlyViews({ pitch: 8, pulley: (s) => [s * 78, 140, -25], open: (s) => [s * 72, 140, 14], close: (s) => [s * 4, 126, 62], labels: ['Hands Together', 'Open Stretch'] }),
});

push({
  id: 'high-to-low-cable-fly', name: 'High-to-Low Cable Fly',
  group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Cable',
  difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Lower Chest Cable Fly', 'Downward Cable Fly'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'abs'] },
  start: 'Set both pulleys at the top of the stack. Hold a handle in each hand, step forward into a split stance, and lean slightly forward. Start with arms open just above shoulder height, elbows softly bent.',
  steps: [
    'Brace and keep the elbow bend fixed.',
    'Draw the handles down and forward in an arc until your hands meet in front of your lower chest, around navel level.',
    'Squeeze the lower chest together for a beat.',
    'Return along the same arc until you feel a stretch with the hands back at shoulder height.',
  ],
  technique: ['Think of scooping the handles toward your hips, leading with the elbows.', 'Keep the hands meeting in front of the lower sternum with no crossover.', 'Keep a steady torso and rib cage position.'],
  breathing: 'Breathe out as you squeeze down and in; breathe in as you return.',
  mistakes: ['Pulling with the lats by dropping the elbows behind the body.', 'Swinging the body forward to pull.', 'Turning it into a pressdown by straightening the arms.'],
  safety: ['Keep the stretch within comfortable shoulder range.', 'Keep your weight balanced between feet to avoid being pulled over.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['cable-crossover', 'mid-cable-fly', 'low-to-high-cable-fly', 'decline-dumbbell-press'],
  views: cableFlyViews({ pitch: 14, pulley: (s) => [s * 78, 188, -25], open: (s) => [s * 72, 152, 16], close: (s) => [s * 4, 94, 44], labels: ['Hands At Lower Chest', 'Open Stretch'] }),
});

push({
  id: 'low-to-high-cable-fly', name: 'Low-to-High Cable Fly',
  group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Cable',
  difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Upper Chest Cable Fly', 'Cable Scoop Fly'],
  muscles: { primary: ['chest', 'shoulders'], secondary: ['biceps'] },
  start: 'Set both pulleys at the lowest position and take a handle in each hand. Stand centred in a split stance, slightly leaning forward, arms down and out by your sides with soft elbows.',
  steps: [
    'Keep the elbows slightly bent and chest lifted.',
    'Sweep the handles up and inward in a scooping arc until your hands meet in front of your upper chest or chin.',
    'Squeeze your upper chest at the top.',
    'Lower the arms slowly back to the sides with tension on the pecs.',
  ],
  technique: ['Lead with the pinkies and elbows, as if scooping something up.', 'Stop at about chin height; going higher shifts work to the front delts.', 'Keep your torso upright and stable.'],
  breathing: 'Exhale as the handles rise and meet; inhale as you lower.',
  mistakes: ['Shrugging the shoulders to the ears at the top.', 'Using hips and legs to heave the weight up.', 'Bending the elbows to turn it into a front raise or press.'],
  safety: ['Use light-to-moderate load: the shoulder is exposed at the top.', 'Control the handles at the bottom so the weight stack does not yank your arms.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['incline-dumbbell-fly', 'mid-cable-fly', 'incline-dumbbell-press', 'high-to-low-cable-fly'],
  views: cableFlyViews({ pitch: 8, pulley: (s) => [s * 78, 14, -25], open: (s) => [s * 46, 92, 6], close: (s) => [s * 5, 150, 60], openPole: (s) => [s * 1, -0.2, 0.2], closePole: (s) => [s * 1, 0.1, 0], labels: ['Hands At Upper Chest', 'Arms Low And Wide'] }),
});

push({
  id: 'cable-crossover', name: 'Cable Crossover',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Abs & Core'], equipment: 'Cable',
  difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Standing Cable Crossover', 'Crossover'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'abs'] },
  start: 'Set both pulleys high and grab a handle in each hand. Take a wide staggered stance, hinge forward about 25–30°, and open your arms down and out with a slight elbow bend so the chest is stretched.',
  steps: [
    'Lock your torso and the elbow bend.',
    'Pull the handles down and forward in an arc until your hands pass the midline and cross in front of your hips.',
    'Cross the same wrist over the other and alternate each rep to stay balanced.',
    'Squeeze, then open the arms slowly until the stretch is full.',
  ],
  technique: ['The forward hinge and the crossing of the hands lengthen the arc and pull the inner and lower chest.', 'Keep a long spine; hinge from the hips, not by rounding the back.', 'Use the legs as a stable base and avoid rocking.'],
  breathing: 'Exhale on the downward squeeze; inhale on the return.',
  mistakes: ['Standing upright so it becomes a plain high fly.', 'Rounding the back to reach the handles.', 'Letting the weights slam the stack on the return.'],
  safety: ['Check your stance before loading; the cables pull you forward and out.', 'Choose a load you can stop at the stretch without bouncing.'],
  sets: 3, reps: '12-15', rest: 60,
  related: ['high-to-low-cable-fly', 'mid-cable-fly', 'low-to-high-cable-fly', 'pec-deck-fly'],
  views: cableFlyViews({
    pitch: 26, pulley: (s) => [s * 78, 188, -25], open: (s) => [s * 74, 150, 22], close: (s) => [-s * 6, 88, 50 + s * 4],
    stag: [30, -22], labels: ['Hands Crossed', 'Open Stretch'],
  }),
});

// ---------------------------------------------------------------- pec deck
(() => {
  const m = mkSeated(0);
  const mk = (label: string, phase: Frame['phase'], w: (s: Sd) => V3, pole: (s: Sd) => V3): Frame => ({
    hip: m.hip, pitch: 0, label, phase, ...seatedLegs,
    scene: [...m.scene, seg([-66, 110, -30], w(-1), 6), seg([66, 110, -30], w(1), 6)],
    ...armsOf(w, pole),
  });
  push({
    id: 'pec-deck-fly', name: 'Pec Deck Fly',
    group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Machine',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Fly',
    aliases: ['Pec Dec', 'Machine Fly', 'Butterfly Machine', 'Seated Chest Fly'],
    muscles: { primary: ['chest'], secondary: ['shoulders'] },
    start: 'Adjust the seat so the handles are at chest height. Sit with your back flat against the pad, feet planted, hold the handles with arms open to the sides and a slight elbow bend, shoulders down and back.',
    steps: [
      'Open the arms until the handles are about in line with your shoulders and you feel a chest stretch.',
      'Bring the handles together in front of the chest in a wide arc.',
      'Squeeze the pecs for a second at full closure.',
      'Open back slowly without letting the stack touch down.',
    ],
    technique: ['Keep the shoulder blades pinned back into the pad and avoid rolling the shoulders forward.', 'Maintain the same elbow angle throughout.', 'Do not push the arms behind the body line on the stretch.'],
    breathing: 'Breathe out as you close, in as you open.',
    mistakes: ['Seat too low so the arms work above shoulder height.', 'Using momentum to swing the handles in.', 'Overstretching behind the torso.'],
    safety: ['Set the range-limit arm if the machine has one.', 'Lighten the load if the front of the shoulder aches at the stretch.'],
    sets: 3, reps: '10-15', rest: 60,
    related: ['mid-cable-fly', 'dumbbell-fly', 'cable-crossover', 'machine-chest-press'],
    views: renderViews([
      mk('Handles Together', 'Setup', (s) => [s * 6, 108, 50], (s) => [s * 1, 0, -0.6]),
      mk('Open Stretch', 'Eccentric', (s) => [s * 56, 108, 14], (s) => [s * 1, 0, -0.6]),
    ], { frontTilt: 0, sideShift: 12 }),
  });
})();

// ---------------------------------------------------------------- bench flies
function flyViews(b: Bench, o: { topX?: number; botX?: number; botDy: number; botDz?: number; labels: [string, string]; extra?: SceneSeg[]; legs?: { legL: LegSpec; legR: LegSpec } }) {
  const sh = b.pt(58);
  const base = { hip: b.hip, pitch: b.pitch, prop: 'dumbbell' as const, scene: [...b.scene, ...(o.extra ?? [])], ...(o.legs ?? flatFeet) };
  const top: Frame = { ...base, label: o.labels[0], phase: 'Setup', ...armsOf((s) => [s * (o.topX ?? 10), sh[0] + 55, sh[1] + 2], (s) => [s * 1, 0, 0]) };
  const bot: Frame = { ...base, label: o.labels[1], phase: 'Eccentric', ...armsOf((s) => [s * (o.botX ?? 72), sh[0] + o.botDy, sh[1] + (o.botDz ?? 0)], (s) => [s * 0.4, -1, 0]) };
  return renderViews([top, bot], { frontTilt: 0.45, sideShift: 22 });
}

push({
  id: 'dumbbell-fly', name: 'Dumbbell Fly',
  group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Dumbbell & Flat Bench',
  difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Flat Dumbbell Fly', 'Dumbbell Chest Fly'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'biceps'] },
  start: 'Lie on a flat bench with a dumbbell in each hand, arms extended over your chest with palms facing each other and elbows softly bent. Feet planted and shoulder blades tucked.',
  steps: [
    'Keeping the elbow bend fixed, open your arms in a wide arc until the dumbbells are about level with your chest.',
    'Feel the stretch across the pecs, but do not let the elbows sink far below the bench.',
    'Reverse the movement by hugging the arms back up until the dumbbells almost touch.',
    'Pause and squeeze at the top before the next rep.',
  ],
  technique: ['Imagine wrapping your arms around a large barrel.', 'Use lighter dumbbells than for pressing; the long lever arm is hard on the shoulder.', 'Keep your upper back tight to the bench.'],
  breathing: 'Inhale as the arms open, exhale as they close.',
  mistakes: ['Straightening the arms fully or bending them into a press.', 'Dropping the weights too far below the chest line.', 'Letting the hips rise off the bench.'],
  safety: ['Select a weight you can control at the bottom of the arc.', 'If the front of the shoulder feels strained, shorten the range slightly.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['incline-dumbbell-fly', 'pec-deck-fly', 'mid-cable-fly', 'flat-dumbbell-press'],
  views: flyViews(mkBench(0, 50), { botDy: -10, botDz: -2, labels: ['Arms Together Overhead', 'Deep Chest Stretch'] }),
});

push({
  id: 'incline-dumbbell-fly', name: 'Incline Dumbbell Fly',
  group: 'Chest', secondaryGroups: ['Shoulders'], equipment: 'Dumbbell & Incline Bench',
  difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Fly',
  aliases: ['Incline Fly'],
  muscles: { primary: ['chest', 'shoulders'], secondary: ['biceps'] },
  start: 'Set a bench to about 30°. Lie back with a dumbbell in each hand, arms extended above the upper chest with palms facing in and elbows slightly bent, shoulder blades pulled together.',
  steps: [
    'Open the arms in a wide arc, keeping the elbow bend fixed.',
    'Lower until your upper arms are roughly parallel to the floor and the upper chest is stretched.',
    'Squeeze your arms back up along the same arc until the dumbbells meet above your upper chest.',
    'Pause and repeat without letting the weights drift behind your head.',
  ],
  technique: ['Use a modest incline (about 30°) to keep the work on the upper chest.', 'Think hugging a tree rather than pressing.', 'Slow down at the stretch where the shoulder is most vulnerable.'],
  breathing: 'Inhale as you open, exhale as you squeeze.',
  mistakes: ['Using too steep an incline so the fly becomes a front-delt raise.', 'Heavy weights that turn the movement into a press.', 'Dropping the elbows far below shoulder line.'],
  safety: ['Choose light dumbbells and an easy way to set them down (resting on the thighs).', 'Do not force depth at the bottom.'],
  sets: 3, reps: '10-15', rest: 60,
  related: ['dumbbell-fly', 'low-to-high-cable-fly', 'incline-dumbbell-press', 'incline-barbell-bench-press'],
  views: flyViews(mkBench(30, 50), { botDy: -14, botDz: -2, labels: ['Arms Together', 'Upper Chest Stretch'] }),
});

// ---------------------------------------------------------------- pullovers (across bench)
function pullover(prop: 'dumbbell' | 'barbell', gx: number) {
  const scene = [seg([-26, 31, -57], [26, 31, -57], 22), seg([-20, 0, -57], [-20, 22, -57], 5), seg([20, 0, -57], [20, 22, -57], 5)];
  const base = { hip: [0, 40, 0] as V3, pitch: -80, prop, scene, ...legsOf((s) => [s * 20, ANKLE_H, 36], (s) => [s * 0.3, 0.6, 1]) };
  const top: Frame = { ...base, label: 'Arms Over Chest', phase: 'Setup', ...armsOf((s) => [s * gx, 108, -57], (s) => [s * 1, 0, 0]) };
  const bot: Frame = { ...base, label: 'Deep Overhead Stretch', phase: 'Eccentric', ...armsOf((s) => [s * gx, 30, -108], (s) => [s * 1, 0.2, 0]) };
  return renderViews([top, bot], { frontTilt: 0.45, sideShift: 45 });
}

push({
  id: 'dumbbell-pullover', name: 'Dumbbell Pullover',
  group: 'Chest', secondaryGroups: ['Back', 'Triceps'], equipment: 'Dumbbell & Flat Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Pullover',
  aliases: ['Bench Pullover', 'DB Pullover'],
  muscles: { primary: ['chest', 'lats'], secondary: ['triceps', 'abs'] },
  start: 'Lie across a flat bench with only your upper back supported, feet flat and hips slightly lower than the bench. Hold one dumbbell with both hands under the top plate and press it over your chest with elbows softly bent.',
  steps: [
    'Brace your core and keep the elbows slightly bent throughout.',
    'Lower the dumbbell in an arc behind your head until your upper arms are about in line with your torso and you feel your chest and lats stretch.',
    'Pull the dumbbell back along the same arc until it is over your chest again.',
    'Keep the ribs down and hips stable on each rep.',
  ],
  technique: ['Let your hips sink and your ribcage open only within a comfortable stretch.', 'Initiate the pull with the lats and chest rather than the triceps.', 'Keep the dumbbell close to your head on the way back.'],
  breathing: 'Take a deep breath in as the dumbbell goes back, exhale as you pull over.',
  mistakes: ['Bending the elbows into a triceps extension.', 'Arching the lower back to get more range.', 'Using a weight that cannot be held securely overhead.'],
  safety: ['Hold the dumbbell firmly with both hands under the upper plate.', 'Choose a modest weight; the dumbbell passes right above your face.'],
  sets: 3, reps: '10-12', rest: 75,
  related: ['barbell-pullover', 'dumbbell-fly', 'flat-dumbbell-press', 'pull-up'],
  views: pullover('dumbbell', 5),
});

push({
  id: 'barbell-pullover', name: 'Barbell Pullover',
  group: 'Chest', secondaryGroups: ['Back', 'Triceps'], equipment: 'Barbell & Flat Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Pullover',
  aliases: ['Straight-Bar Pullover'],
  muscles: { primary: ['chest', 'lats'], secondary: ['triceps', 'abs'] },
  start: 'Lie along a flat bench, or across it with the upper back supported, feet planted. Hold a light barbell with a shoulder-width overhand grip and press it over your chest with arms nearly straight.',
  steps: [
    'Take a deep breath and brace your trunk.',
    'Lower the bar in an arc over and behind your head, keeping a slight bend in the elbows.',
    'Stop when you feel a deep stretch through the chest and lats.',
    'Pull the bar back over your chest in the same arc.',
  ],
  technique: ['A shoulder-width grip keeps the bar path clear of the head.', 'Keep the lower ribs tucked down so the work stays in the upper body.', 'Move slowly through the stretch.'],
  breathing: 'Inhale as the bar goes back, exhale as you pull it over the chest.',
  mistakes: ['Gripping too narrow, which can strain the wrists.', 'Letting the bar drift forward over the face.', 'Overloading the bar and bending the elbows to muscle it up.'],
  safety: ['Use a spotter or a rack hand-off for heavier weights.', 'Keep collars on and start with a very light bar.'],
  sets: 3, reps: '10-12', rest: 90,
  related: ['dumbbell-pullover', 'barbell-bench-press', 'dumbbell-fly', 'bent-over-barbell-row'],
  views: pullover('barbell', 16),
});

// ---------------------------------------------------------------- chest dip
(() => {
  const bars = [seg([-22, 105, -22], [-22, 105, 28], 6), seg([22, 105, -22], [22, 105, 28], 6), seg([-22, 0, -22], [-22, 105, -22], 5), seg([22, 0, -22], [22, 105, -22], 5), seg([-22, 0, 28], [-22, 105, 28], 5), seg([22, 0, 28], [22, 105, 28], 5)];
  const frame = (label: string, phase: Frame['phase'], pitch: number, shY: number, shZ: number, pole: (s: Sd) => V3): Frame => {
    const up: [number, number] = [cs(pitch), sn(pitch)];
    const neck: [number, number] = [shY + 8 * up[0], shZ + 8 * up[1]];
    return {
      hip: [0, neck[0] - 66 * up[0], neck[1] - 66 * up[1]], pitch, label, phase, scene: bars,
      ...armsOf((s) => [s * 22, 105, 0], pole),
      legL: { flex: -8, abd: 4, knee: 80 }, legR: { flex: -8, abd: 4, knee: 80 },
    };
  };
  push({
    id: 'chest-dip', name: 'Chest Dip',
    group: 'Chest', secondaryGroups: ['Triceps', 'Shoulders'], equipment: 'Bodyweight & Parallel Bars',
    difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Dip',
    aliases: ['Parallel Bar Dip', 'Forward-Lean Dip'],
    muscles: { primary: ['chest', 'triceps'], secondary: ['shoulders'] },
    start: 'Grip the parallel bars and jump or step up to straight-arm support. Lean your torso forward about 25–30°, cross your ankles behind you with knees bent, and keep the chest proud with shoulders away from the ears.',
    steps: [
      'Keep the forward lean and let your elbows flare slightly as you lower.',
      'Descend until your upper arms are about parallel to the floor or you feel a deep chest stretch.',
      'Press through the palms and push the bars down and slightly back to return to lockout.',
      'Keep the same torso angle throughout the set.',
    ],
    technique: ['The forward lean and slightly flared elbows shift the load from triceps toward the lower chest.', 'Stay controlled in the bottom; do not drop into the shoulders.', 'Keep your head neutral, looking slightly forward.'],
    breathing: 'Inhale as you lower, exhale as you press up.',
    mistakes: ['Staying upright, which turns it into a triceps dip.', 'Dropping too deep with shoulders rolling forward.', 'Swinging the legs to gain momentum.'],
    safety: ['Build up with assisted dips if you cannot lower under control.', 'Stop if you feel sharp pain at the front of the shoulder.'],
    sets: 3, reps: '6-12', rest: 90,
    related: ['tricep-dips', 'tricep-bench-dip', 'push-up', 'decline-barbell-bench-press'],
    views: renderViews([
      frame('Arms Locked Out', 'Setup', 22, 163, -2, (s) => [s * 0.5, 0, -1]),
      frame('Chest Stretch', 'Eccentric', 35, 140, 8, (s) => [s * 0.5, 0, -1]),
    ], { frontTilt: 0, sideShift: 8 }),
  });
})();

// ---------------------------------------------------------------- push-up family
const acosD = (x: number) => Math.acos(Math.max(-1, Math.min(1, x))) / D;
interface Pushup {
  ay: number;            // ankle (or knee) height
  wy?: number;           // wrist height (floor 4)
  shTop: number; shBot: number;
  hx?: number;           // half hand spacing
  pole?: (s: Sd, bottom: boolean) => V3;
  kneel?: boolean;
  scene?: (az: number) => SceneSeg[];
  labels?: [string, string];
  shiftBot?: number;
  handsL?: V3; handsR?: V3;
  sideShift?: number;
}
function pushupViews(o: Pushup) {
  const wy = o.wy ?? 4;
  const L = o.kneel ? 100 : 142;       // ankle/knee -> shoulder-mid distance along the body line
  const pTop = acosD((o.shTop - o.ay) / L);
  const pBot = acosD((o.shBot - o.ay) / L);
  const az = -L * sn(pTop);
  const hx = o.hx ?? 24;
  const mk = (label: string, phase: Frame['phase'], p: number, bottom: boolean): Frame => {
    const u: [number, number] = [cs(p), sn(p)];
    const sx = bottom ? o.shiftBot ?? 0 : 0;
    const legLen = o.kneel ? 42 : 84;
    const hip: V3 = [sx, o.ay + legLen * u[0], az + legLen * u[1]];
    const w = (s: Sd): V3 => (s < 0 ? o.handsL : o.handsR) ?? [s * hx, wy, 0];
    const pole = o.pole ?? ((s: Sd) => [s * 0.6, 0.4, -0.6] as V3);
    const legs: { legL: LegSpec; legR: LegSpec } = o.kneel
      ? { legL: { flex: -p, abd: 4, knee: 70, kneeHint: [0, 1, 0] }, legR: { flex: -p, abd: 4, knee: 70, kneeHint: [0, 1, 0] } }
      : { legL: { ankle: [-8, o.ay, az] }, legR: { ankle: [8, o.ay, az] } };
    return { hip, pitch: p, label, phase, ...legs, scene: o.scene?.(az) ?? [], ...armsOf(w, (s) => pole(s, bottom)) };
  };
  const [a, b] = o.labels ?? ['Arms Locked Out', 'Chest Near Floor'];
  return renderViews([mk(a, 'Setup', pTop, false), mk(b, 'Eccentric', pBot, true)], { frontTilt: 0.6, sideShift: o.sideShift ?? 52 });
}

push({
  id: 'incline-push-up', name: 'Incline Push-Up',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps', 'Abs & Core'], equipment: 'Bodyweight & Bench',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Push-up',
  aliases: ['Elevated Push-Up', 'Hands-Elevated Push-Up'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders', 'abs'] },
  start: 'Place your hands on a stable bench, step or counter slightly wider than shoulder width. Walk your feet back until your body forms a straight line from head to heels, core braced and glutes tight.',
  steps: [
    'Lower your chest toward the edge of the bench with elbows about 45° from your torso.',
    'Stop when your chest is a hand width or less from the surface.',
    'Press the bench away until your arms are fully straight.',
    'Keep the body in a rigid plank line the whole time.',
  ],
  technique: ['The higher the hands, the easier the lift; lower the surface to progress.', 'Do not let the hips sag or pike.', 'Keep your neck in line with the spine.'],
  breathing: 'Inhale as you lower, exhale as you push up.',
  mistakes: ['Hips sagging toward the bench.', 'Flaring the elbows to 90°.', 'Using a bench that can slide or tip.'],
  safety: ['Brace the bench against a wall or use a heavy stable surface.', 'Stop if wrists hurt; try fists or push-up handles.'],
  sets: 3, reps: '10-20', rest: 60,
  related: ['push-up', 'decline-push-up', 'knee-push-up', 'wide-grip-push-up'],
  views: pushupViews({
    ay: 4, wy: 46, shTop: 104, shBot: 76,
    scene: () => [seg([-34, 32, 0], [34, 32, 0], 20), seg([-30, 0, 0], [-30, 24, 0], 5), seg([30, 0, 0], [30, 24, 0], 5)],
    labels: ['Arms Locked Out', 'Chest To Bench'], sideShift: 40,
  }),
});

push({
  id: 'decline-push-up', name: 'Decline Push-Up',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps', 'Abs & Core'], equipment: 'Bodyweight & Bench',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Push-up',
  aliases: ['Feet-Elevated Push-Up'],
  muscles: { primary: ['chest', 'shoulders'], secondary: ['triceps', 'abs'] },
  start: 'Place your feet on a bench or sturdy box and hands on the floor just wider than shoulders, wrists under shoulders. Form a straight line from head to heels, abs braced and glutes squeezed.',
  steps: [
    'Lower your chest toward the floor with elbows about 45° from the torso.',
    'Bring the chest to a fist-width from the floor with your head in line with your spine.',
    'Press up powerfully back to straight arms.',
    'Keep the body line straight as the head dips lower than the feet.',
  ],
  technique: ['Raising the feet shifts load to the upper chest and front shoulders.', 'Keep the glutes tight so the hips do not drop.', 'Look slightly ahead of your hands, not at your feet.'],
  breathing: 'Breathe in as you lower; breathe out on the way up.',
  mistakes: ['Pike hips high into the air.', 'Elbows flaring out wide.', 'Going too high on the platform for your strength.'],
  safety: ['Choose a bench that cannot slide away from your feet.', 'Keep the platform low if you feel pressure in the shoulders or wrists.'],
  sets: 3, reps: '8-15', rest: 75,
  related: ['push-up', 'incline-push-up', 'archer-push-up', 'wide-grip-push-up'],
  views: pushupViews({
    ay: 46, shTop: 62, shBot: 30,
    scene: (az) => [seg([-30, 32, az], [30, 32, az], 20), seg([-26, 0, az], [-26, 24, az], 5), seg([26, 0, az], [26, 24, az], 5)],
    sideShift: 52,
  }),
});

push({
  id: 'wide-grip-push-up', name: 'Wide-Grip Push-Up',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps'], equipment: 'Bodyweight',
  difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Push-up',
  aliases: ['Wide Push-Up'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'triceps', 'abs'] },
  start: 'Get into a high plank with hands about 1.5 times shoulder width apart and fingers turned slightly out. Feet hip width, body in a straight line, abs braced.',
  steps: [
    'Lower in a controlled motion, letting the elbows travel out and back at about 60–70°.',
    'Go down until the chest is just above the floor.',
    'Push the floor apart and up until the arms are straight.',
    'Keep the whole body moving as one rigid plank.',
  ],
  technique: ['The wide hand placement shortens the triceps contribution and emphasises the outer chest.', 'Stack wrists below or just outside elbows.', 'Do not go wider than you can control at the shoulders.'],
  breathing: 'Inhale on the way down, exhale during the push.',
  mistakes: ['Hands so wide that the chest cannot travel through the full range.', 'Head poking forward.', 'Sagging lower back.'],
  safety: ['Stay within a comfortable shoulder range; widen gradually.', 'Drop to your knees if form breaks down.'],
  sets: 3, reps: '8-15', rest: 60,
  related: ['push-up', 'archer-push-up', 'diamond-push-up', 'knee-push-up'],
  views: pushupViews({ ay: 4, shTop: 62, shBot: 30, hx: 44, pole: (s) => [s * 0.9, 0.2, -0.2] }),
});

push({
  id: 'knee-push-up', name: 'Knee Push-Up',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps'], equipment: 'Bodyweight',
  difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Push-up',
  aliases: ['Modified Push-Up', 'Kneeling Push-Up'],
  muscles: { primary: ['chest'], secondary: ['triceps', 'shoulders', 'abs'] },
  start: 'Kneel on a mat with your hands on the floor just wider than shoulders. Walk the hands forward until your body forms a straight line from knees to head, ankles raised and crossed behind you.',
  steps: [
    'Brace your abs and squeeze the glutes.',
    'Lower your chest to the floor with elbows at roughly 45° from your sides.',
    'Press back up to straight arms while keeping the hips in line.',
    'Repeat without letting the hips fold.',
  ],
  technique: ['Straight line from knee to shoulder; do not sit back toward the heels.', 'Keep your neck neutral.', 'Progress to full push-ups when you can do about 15 clean reps.'],
  breathing: 'Inhale on the way down and exhale as you push up.',
  mistakes: ['Hips piking up or sagging.', 'Elbows flared out.', 'Partial reps.'],
  safety: ['Use a mat to protect the knees.', 'Keep wrists comfortable; use handles or fists if needed.'],
  sets: 3, reps: '8-15', rest: 60,
  related: ['push-up', 'incline-push-up', 'wide-grip-push-up', 'decline-push-up'],
  views: pushupViews({ ay: 4, shTop: 62, shBot: 30, kneel: true, sideShift: 40 }),
});

push({
  id: 'archer-push-up', name: 'Archer Push-Up',
  group: 'Chest', secondaryGroups: ['Shoulders', 'Triceps', 'Abs & Core'], equipment: 'Bodyweight',
  difficulty: 'Advanced', type: 'Compound', location: 'Both', category: 'Push-up',
  aliases: ['Side-to-Side Push-Up'],
  muscles: { primary: ['chest'], secondary: ['shoulders', 'triceps', 'abs'] },
  start: 'Start in a wide push-up position, hands about twice shoulder width, fingers pointing forward or slightly out. Brace the body into a straight plank.',
  steps: [
    'Shift your weight toward one hand while bending that elbow.',
    'Lower until your chest is beside that hand while the opposite arm stays straight out to the side.',
    'Push through the bent arm to return to the centre.',
    'Repeat to the other side, alternating each rep or doing all reps on one side first.',
  ],
  technique: ['The straight arm acts as a kickstand; push mostly with the working arm.', 'Keep the hips level and avoid twisting the torso.', 'Control the lowering; do not collapse onto the working side.'],
  breathing: 'Inhale as you lower toward a side, exhale on the push back to centre.',
  mistakes: ['Bending both arms equally.', 'Shifting only the hips, not the shoulders.', 'Hands too wide to push back from.'],
  safety: ['Work up from wide push-ups and decline variations first.', 'Stop if the elbow or shoulder of the straight arm hurts.'],
  sets: 3, reps: '6-10 per side', rest: 90,
  related: ['wide-grip-push-up', 'push-up', 'decline-push-up', 'diamond-push-up'],
  views: pushupViews({
    ay: 4, shTop: 48, shBot: 30, shiftBot: 16, handsL: [-52, 4, 0], handsR: [52, 4, 0],
    pole: (s, bottom) => (bottom ? (s > 0 ? [0.8, 0.3, -0.7] : [-1, 0.2, 0]) : [s * 1, 0.2, -0.2]),
    labels: ['Wide Start', 'Lowered To Right'],
  }),
});

export default LIB;
