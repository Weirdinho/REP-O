/**
 * Gap-filling region (library audit, Dec 2026): forearm and grip work, hamstring/calf variations, kettlebell, resistance-band
 * and full-body options. Standing / hanging movements only, so the generated stick figures stay accurate.
 * Written by hand from standard exercise practice; no media is attached (see ExerciseMedia in types).
 */
import { renderViews, seg, STAND_HIP_Y, ANKLE_H, type Frame, type V3, type SceneSeg } from '../rig/rig.ts';
import type { LibraryExercise } from './builder.ts';

const LIB: LibraryExercise[] = [];
export default LIB;

type Ph = Frame['phase'];
const BAND = '#B7F36B';
const feetW = (w = 14) => ({ legL: { ankle: [-w, ANKLE_H, 0] as V3, pole: [-0.2, 0, 1] as V3 }, legR: { ankle: [w, ANKLE_H, 0] as V3, pole: [0.2, 0, 1] as V3 } });
const stand = (label: string, phase: Ph, extra: Partial<Frame> = {}): Frame => ({ label, phase, hip: [0, STAND_HIP_Y, 0], pitch: 0, neck: 0, ...feetW(), ...extra });
const wr = (x: number, y: number, z: number): { armL: { wrist: V3 }; armR: { wrist: V3 } } => ({ armL: { wrist: [-x, y, z] }, armR: { wrist: [x, y, z] } });
const hang = (flex = 0, abd = 6) => ({ armL: { flex, abd }, armR: { flex, abd } });

/** Hinge with the torso tipped forward; hip pushed back so the knees stay softly bent. */
const hinge = (label: string, phase: Ph, pitch: number, extra: (sh: V3) => Partial<Frame>): Frame => {
  const rad = (pitch * Math.PI) / 180;
  const hip: V3 = [0, 80, -20];
  const sh: V3 = [0, hip[1] + 58 * Math.cos(rad), hip[2] + 58 * Math.sin(rad)];
  return { label, phase, hip, pitch, neck: 0, ...feetW(), ...extra(sh) };
};
const squat = (label: string, phase: Ph, extra: (sh: V3) => Partial<Frame>, width = 18): Frame => {
  const hip: V3 = [0, 48, -14];
  const rad = (25 * Math.PI) / 180;
  const sh: V3 = [0, hip[1] + 58 * Math.cos(rad), hip[2] + 58 * Math.sin(rad)];
  return { label, phase, hip, pitch: 25, neck: 0, ...feetW(width), ...extra(sh) };
};
const bandTo = (a: V3, b: V3): SceneSeg => seg(a, b, 1.6, BAND);

// ================================================================ FOREARMS / GRIP
LIB.push(
  {
    id: 'farmers-hold', name: "Farmer's Hold", group: 'Forearms', secondaryGroups: ['Back', 'Abs & Core'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Hold', aliases: ['Dumbbell Farmer Hold', 'Static Grip Hold'],
    muscles: { primary: ['forearms'], secondary: ['traps', 'abs', 'upper_back'] },
    start: 'Stand tall with a heavy dumbbell in each hand at your sides, palms facing your thighs, feet hip-width apart, shoulders pulled down and back.',
    steps: ['Lift both dumbbells from the floor with a flat back and stand up fully.', 'Hold them at your sides, squeezing the handles as hard as you can while standing tall.', 'Hold for the planned time, then set the weights down under control by hinging at the hips.'],
    technique: ['Keep shoulders down and ribs stacked over the hips; do not let the weights pull you forward.', 'Wrap your whole hand around the handle with the thumb over the fingers.', 'Breathe steadily throughout; do not hold your breath.'],
    breathing: 'Breathe slowly and steadily through the whole hold.',
    mistakes: ['Shrugging the shoulders up toward the ears.', 'Leaning back to rest the weight against the body.', 'Choosing a weight so heavy the form falls apart in seconds.'],
    safety: ['Pick the weights up and put them down with a straight back and bent knees.', 'Clear the floor around your feet before you start.'],
    sets: 3, reps: '20-45 sec', rest: 60, related: ['hammer-wrist-curl', 'barbell-wrist-curl', 'dead-hang'],
    views: renderViews([stand('Stand Tall', 'Setup', { ...hang(0, 6), prop: 'dumbbell' }), stand('Squeeze And Hold', 'Pause', { ...hang(0, 4), prop: 'dumbbell' })]),
  },
  {
    id: 'dead-hang', name: 'Dead Hang', group: 'Forearms', secondaryGroups: ['Back', 'Shoulders'], equipment: 'Bodyweight & Pull-Up Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Hold', aliases: ['Bar Hang', 'Passive Hang'],
    muscles: { primary: ['forearms'], secondary: ['lats', 'shoulders', 'upper_back'] },
    start: 'Reach up to a sturdy pull-up bar with an overhand grip slightly wider than shoulder width, step or jump up, and let your body hang with arms straight.',
    steps: ['Grip the bar firmly and let your feet leave the floor.', 'Hang with straight arms, ribs down and legs together, keeping your shoulders gently set rather than shrugged to your ears.', 'Hold for the planned time, then step down or lower your feet to the floor under control.'],
    technique: ['Keep a full grip with thumbs wrapped around the bar.', 'Stay still; do not swing.', 'If your shoulders feel pinchy, bend your knees to take some weight or stand on a box and hold a lighter version.'],
    breathing: 'Breathe slowly and evenly; avoid holding your breath.',
    mistakes: ['Swinging or kipping while hanging.', 'Letting go suddenly and landing hard.', 'Hanging with shoulders shrugged tight to the ears the whole time.'],
    safety: ['Use a bar that is firmly mounted and rated for your weight.', 'Skip it or ask a clinician first if you have a current shoulder injury.', 'Step down rather than dropping from height.'],
    sets: 3, reps: '15-40 sec', rest: 60, related: ['pull-up', 'farmers-hold', 'hanging-knee-raise'],
    views: renderViews([
      { label: 'Hang', phase: 'Setup', hip: [0, 92, 0], pitch: 0, neck: 0, ...wr(18, 208, 0), legL: { flex: 4 }, legR: { flex: 4 }, prop: 'pullup_bar', scene: [seg([-26, 208, 0], [26, 208, 0], 5)] },
      { label: 'Active Hang', phase: 'Pause', hip: [0, 94, 0], pitch: 0, neck: 0, ...wr(18, 208, 0), legL: { flex: 4 }, legR: { flex: 4 }, prop: 'pullup_bar', scene: [seg([-26, 208, 0], [26, 208, 0], 5)] },
    ]),
  },
  {
    id: 'plate-pinch-hold', name: 'Plate Pinch Hold', group: 'Forearms', secondaryGroups: [], equipment: 'Bodyweight & Weight Plate',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Hold', aliases: ['Plate Pinch', 'Pinch Grip Hold'],
    muscles: { primary: ['forearms'], secondary: ['traps'] },
    start: 'Stand tall holding a smooth weight plate in each hand, pinched between the fingers on one side and the thumb on the other, arms hanging at your sides.',
    steps: ['Stack two smooth plates (or use one) so they are held flat-faced together, and pinch their edges with your fingertips and thumb.', 'Stand tall and hold, keeping the plates from slipping.', 'Hold for the planned time, then lower the plates carefully to the floor.'],
    technique: ['Pinch with the whole thumb pad against the fingers, not just the fingertips.', 'Keep shoulders down and relaxed.', 'Start with light plates; pinch grip tires quickly.'],
    breathing: 'Breathe normally and evenly while you hold.',
    mistakes: ['Choosing plates too heavy to hold safely.', 'Letting plates slip and dropping them on your feet.', 'Hunching the shoulders.'],
    safety: ['Wear closed shoes and keep your feet clear of the plates.', 'Lower the plates to the floor deliberately; never throw them.'],
    sets: 3, reps: '15-30 sec', rest: 60, related: ['farmers-hold', 'dead-hang', 'barbell-wrist-curl'],
    views: renderViews([
      stand('Pinch And Stand', 'Setup', { ...wr(22, 84, 0), scene: [seg([-22, 74, 0], [-22, 94, 0], 9), seg([22, 74, 0], [22, 94, 0], 9)] }),
      stand('Hold', 'Pause', { ...wr(22, 84, 0), scene: [seg([-22, 74, 0], [-22, 94, 0], 9), seg([22, 74, 0], [22, 94, 0], 9)] }),
    ]),
  },
  {
    id: 'dumbbell-reverse-curl', name: 'Dumbbell Reverse Curl', group: 'Forearms', secondaryGroups: ['Biceps'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Overhand Dumbbell Curl', 'Pronated Dumbbell Curl'],
    muscles: { primary: ['forearms'], secondary: ['biceps'] },
    start: 'Stand tall holding a dumbbell in each hand with an overhand grip (palms facing your thighs), elbows tucked in at your sides.',
    steps: ['Keeping your upper arms still, curl the dumbbells up toward your shoulders with palms facing down.', 'Stop when your forearms are close to vertical and squeeze the top of the forearms.', 'Lower slowly until your arms are straight.'],
    technique: ['Keep wrists straight and in line with the forearms.', 'Use a lighter weight than you would for a regular curl.', 'Do not swing the torso.'],
    breathing: 'Exhale as you curl up, inhale as you lower.',
    mistakes: ['Letting the wrists bend back.', 'Using momentum from the hips.', 'Moving the elbows forward.'],
    safety: ['Start light; the forearm extensors are small and tire fast.', 'Stop if you feel sharp pain at the elbow or wrist.'],
    sets: 3, reps: '10-15', rest: 60, related: ['barbell-reverse-curl', 'reverse-wrist-curl', 'hammer-curl'],
    views: renderViews([
      stand('Arms Extended', 'Setup', { ...hang(0, 6), prop: 'dumbbell' }),
      stand('Top Of Curl', 'Concentric', { armL: { flex: 8, abd: 6, elbow: 125, bend: 'fwd' }, armR: { flex: 8, abd: 6, elbow: 125, bend: 'fwd' }, prop: 'dumbbell' }),
    ]),
  },
  {
    id: 'barbell-reverse-curl', name: 'Barbell Reverse Curl', group: 'Forearms', secondaryGroups: ['Biceps'], equipment: 'Barbell',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Reverse Grip Barbell Curl', 'Overhand Barbell Curl'],
    muscles: { primary: ['forearms'], secondary: ['biceps'] },
    start: 'Stand tall holding a barbell with an overhand grip (palms facing down) about shoulder-width apart, bar resting at the top of your thighs, elbows at your sides.',
    steps: ['Curl the bar up by bending the elbows only, keeping the upper arms still.', 'Stop when your forearms are close to vertical and your forearms are working hard.', 'Lower the bar slowly to straight arms.'],
    technique: ['Keep wrists neutral; do not let them curl back.', 'Use a lighter load than a standard barbell curl.', 'Keep your ribs down and glutes lightly braced so the torso stays still.'],
    breathing: 'Exhale on the way up, inhale on the way down.',
    mistakes: ['Leaning back to heave the bar up.', 'Letting the wrists collapse.', 'Rushing the lowering phase.'],
    safety: ['A straight bar can irritate the wrists; use an EZ bar or dumbbells if it does.', 'Start with an empty or light bar to learn the grip.'],
    sets: 3, reps: '8-12', rest: 75, related: ['dumbbell-reverse-curl', 'reverse-wrist-curl', 'standing-barbell-curl'],
    views: renderViews([
      stand('Arms Extended', 'Setup', { ...hang(0, 4), prop: 'barbell' }),
      stand('Top Of Curl', 'Concentric', { armL: { flex: 8, abd: 4, elbow: 125, bend: 'fwd' }, armR: { flex: 8, abd: 4, elbow: 125, bend: 'fwd' }, prop: 'barbell' }),
    ]),
  },
);

// ================================================================ HAMSTRINGS
LIB.push(
  {
    id: 'kettlebell-romanian-deadlift', name: 'Kettlebell Romanian Deadlift', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'], equipment: 'Kettlebell',
    difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Hinge', aliases: ['KB RDL', 'Kettlebell RDL'],
    muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms'] },
    start: 'Stand tall holding a kettlebell by the handle in both hands in front of your thighs, feet hip-width apart, knees slightly bent and shoulders back.',
    steps: ['Push your hips straight back, letting the kettlebell slide down close to your legs.', 'Lower until you feel a strong stretch in the back of your thighs, keeping your back flat.', 'Squeeze your glutes and drive your hips forward to stand tall again.'],
    technique: ['Keep the kettlebell close to your legs the whole way.', 'Keep a soft, steady knee bend; this is a hip hinge, not a squat.', 'Keep your neck in line with your spine.'],
    breathing: 'Breathe in as you hinge back, breathe out as you stand.',
    mistakes: ['Rounding the lower back to reach lower.', 'Bending the knees and turning it into a squat.', 'Letting the kettlebell drift away from the legs.'],
    safety: ['Stop the descent as soon as your back wants to round.', 'Start light until the hinge pattern feels natural.'],
    sets: 3, reps: '8-12', rest: 90, related: ['romanian-deadlift', 'dumbbell-romanian-deadlift', 'kettlebell-deadlift', 'good-morning'],
    views: renderViews([
      stand('Stand Tall', 'Setup', { ...wr(8, 84, 6), prop: 'kettlebell', propA: [0, 80, 8], propB: [0, 80, 8] }),
      hinge('Hips Back', 'Eccentric', 65, () => ({ ...wr(8, 45, 33), prop: 'kettlebell', propA: [0, 42, 33], propB: [0, 42, 33] })),
    ], { sideShift: 0 }),
  },
  {
    id: 'band-good-morning', name: 'Resistance Band Good Morning', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'], equipment: 'Resistance Band',
    difficulty: 'Beginner', type: 'Compound', location: 'Home', category: 'Hinge', aliases: ['Banded Good Morning'],
    muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back'] },
    start: 'Stand on the middle of a resistance band with feet hip-width apart, loop the other end across your upper back behind your neck, and hold it in place with both hands.',
    steps: ['Soften your knees and push your hips straight back, tipping your chest forward with a flat back.', 'Lower until you feel a stretch in your hamstrings; your torso will be about halfway to parallel.', 'Drive your hips forward and stand tall against the band.'],
    technique: ['Keep the band resting on your upper back, not your neck bones.', 'Keep your spine long and your gaze a little ahead of your feet.', 'Move only at the hips.'],
    breathing: 'Breathe in on the way down, out as you stand.',
    mistakes: ['Rounding the back.', 'Squatting instead of hinging.', 'Using a band too thin or worn; check it for nicks first.'],
    safety: ['Inspect the band for cracks and anchor it firmly under both feet.', 'Hold the band on your shoulders so it cannot snap up toward your face.'],
    sets: 3, reps: '12-15', rest: 60, related: ['good-morning', 'kettlebell-romanian-deadlift', 'romanian-deadlift'],
    views: renderViews([
      stand('Stand Tall', 'Setup', { ...wr(14, 146, 6), scene: [bandTo([-10, 2, 0], [-12, 146, 6]), bandTo([10, 2, 0], [12, 146, 6])] }),
      hinge('Hips Back', 'Eccentric', 60, (sh) => ({ ...wr(14, sh[1] + 2, sh[2] + 2), scene: [bandTo([-10, 2, 0], [-12, sh[1] + 2, sh[2] + 2]), bandTo([10, 2, 0], [12, sh[1] + 2, sh[2] + 2])] })),
    ], { sideShift: 0 }),
  },
);

// ================================================================ CALVES
const rise = (label: string, phase: Ph, up: number, extra: Partial<Frame>): Frame => ({
  label, phase, hip: [0, STAND_HIP_Y + up, 0], pitch: 0, neck: 0,
  legL: { ankle: [-14, ANKLE_H + up, 0], pole: [-0.1, 0, 1] }, legR: { ankle: [14, ANKLE_H + up, 0], pole: [0.1, 0, 1] },
  ...extra,
});
LIB.push(
  {
    id: 'bodyweight-calf-raise', name: 'Bodyweight Calf Raise', group: 'Calves', secondaryGroups: [], equipment: 'Bodyweight',
    difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Calf Raise', aliases: ['Standing Calf Raise (Bodyweight)', 'Heel Raise'],
    muscles: { primary: ['calves'], secondary: [] },
    start: 'Stand tall with feet hip-width apart, toes pointing forward, and your hands on your hips or lightly on a wall for balance.',
    steps: ['Press through the balls of both feet and rise as high as you can onto your toes.', 'Pause and squeeze your calves at the top for a second.', 'Lower your heels slowly back to the floor.'],
    technique: ['Press through the big toe, not the outer edge of the foot.', 'Keep your knees straight but not locked.', 'Move slowly without bouncing.'],
    breathing: 'Exhale as you rise, inhale as you lower.',
    mistakes: ['Bouncing out of the bottom.', 'Rolling onto the outside of the feet.', 'Cutting the range short at the top.'],
    safety: ['Hold a wall or chair if your balance is unsteady.', 'Build reps gradually; calves and Achilles adapt slowly.'],
    sets: 3, reps: '15-25', rest: 45, related: ['single-leg-calf-raise', 'standing-calf-raise', 'seated-calf-raise'],
    views: renderViews([rise('Heels Down', 'Setup', 0, { ...hang(0, 6) }), rise('Full Rise', 'Pause', 12, { ...hang(0, 6) })]),
  },
  {
    id: 'barbell-standing-calf-raise', name: 'Barbell Standing Calf Raise', group: 'Calves', secondaryGroups: [], equipment: 'Barbell & Squat Rack',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Calf Raise', aliases: ['Barbell Calf Raise'],
    muscles: { primary: ['calves'], secondary: ['traps', 'abs'] },
    start: 'Set a barbell on a rack at upper-chest height, step under it, rest it across your upper back as in a squat, unrack it and stand with feet hip-width apart.',
    steps: ['Lower your heels slightly if standing on a block, or begin flat-footed.', 'Rise onto the balls of your feet as high as possible and pause.', 'Lower slowly to a full stretch.'],
    technique: ['Brace your core and keep your torso upright.', 'Use a full range of motion with no bouncing.', 'Keep your knees straight but soft.'],
    breathing: 'Exhale as you rise and inhale as you lower, bracing between reps.',
    mistakes: ['Bending the knees to heave the weight up.', 'Using a load that shortens the range.', 'Letting the bar roll on your neck.'],
    safety: ['Set the rack safety pins just below the unrack height.', 'Use a load you can control without leaning forward.'],
    sets: 4, reps: '10-15', rest: 60, related: ['standing-calf-raise', 'smith-machine-calf-raise', 'seated-calf-raise'],
    views: renderViews([
      rise('Heels Down', 'Setup', 0, { ...wr(24, 146, -8), prop: 'barbell' }),
      rise('Full Rise', 'Pause', 12, { ...wr(24, 158, -8), prop: 'barbell' }),
    ]),
  },
  {
    id: 'kettlebell-calf-raise', name: 'Goblet Kettlebell Calf Raise', group: 'Calves', secondaryGroups: ['Abs & Core'], equipment: 'Kettlebell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Calf Raise', aliases: ['Weighted Calf Raise'],
    muscles: { primary: ['calves'], secondary: ['abs', 'forearms'] },
    start: 'Stand tall holding a kettlebell by the horns against your chest with both hands, elbows tucked, feet hip-width apart.',
    steps: ['Rise onto the balls of your feet as high as you can.', 'Pause and squeeze your calves.', 'Lower your heels slowly to the floor.'],
    technique: ['Keep your chest tall and ribs down.', 'Press evenly through both big toes.', 'Keep a slow, controlled tempo.'],
    breathing: 'Breathe out on the rise, in on the way down.',
    mistakes: ['Leaning back to balance the weight.', 'Bouncing in the bottom position.', 'Rolling the ankles outward.'],
    safety: ['Hold a wall with one hand if balance is a concern.', 'Choose a weight you can hold without straining your wrists.'],
    sets: 3, reps: '12-20', rest: 45, related: ['standing-calf-raise', 'bodyweight-calf-raise', 'goblet-squat'],
    views: renderViews([
      rise('Heels Down', 'Setup', 0, { ...wr(6, 122, 14), prop: 'kettlebell', propA: [0, 118, 16], propB: [0, 118, 16] }),
      rise('Full Rise', 'Pause', 12, { ...wr(6, 134, 14), prop: 'kettlebell', propA: [0, 130, 16], propB: [0, 130, 16] }),
    ]),
  },
);

// ================================================================ FULL BODY / SHOULDERS / TRICEPS / QUADS (kettlebell, dumbbell, band)
LIB.push(
  {
    id: 'dumbbell-thruster', name: 'Dumbbell Thruster', group: 'Full Body', secondaryGroups: ['Quadriceps', 'Shoulders', 'Glutes'], equipment: 'Dumbbell',
    difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Squat', aliases: ['Squat To Press', 'Dumbbell Squat Press'],
    muscles: { primary: ['quads', 'glutes', 'shoulders'], secondary: ['triceps', 'abs', 'hamstrings'] },
    start: 'Stand with feet shoulder-width apart holding a dumbbell at each shoulder, palms facing each other, elbows pointing slightly forward.',
    steps: ['Sit your hips back and down into a squat while keeping the dumbbells at your shoulders.', 'Drive through your whole foot and stand up, using that momentum to press the dumbbells overhead.', 'Lower the dumbbells back to your shoulders as you sink into the next squat.'],
    technique: ['Keep your chest up and knees tracking over your toes.', 'Finish the press with biceps near your ears and ribs down.', 'Flow the squat and press into one smooth movement.'],
    breathing: 'Breathe in at the bottom of the squat, exhale as you drive up and press.',
    mistakes: ['Pressing before the legs have finished driving.', 'Arching the lower back at lockout.', 'Letting the knees cave inward.'],
    safety: ['Start with light dumbbells to learn the timing.', 'Keep clear space overhead and around you.'],
    sets: 3, reps: '8-12', rest: 90, related: ['goblet-squat', 'kettlebell-swing', 'kettlebell-overhead-press'],
    views: renderViews([
      stand('Rack Position', 'Setup', { ...wr(20, 140, 10), prop: 'dumbbell' }),
      squat('Squat Bottom', 'Eccentric', (sh) => ({ ...wr(20, sh[1] - 2, sh[2] + 6), prop: 'dumbbell' })),
      stand('Press Overhead', 'Concentric', { ...wr(16, 198, 4), prop: 'dumbbell' }),
    ]),
  },
  {
    id: 'kettlebell-overhead-press', name: 'Single-Arm Kettlebell Overhead Press', group: 'Shoulders', secondaryGroups: ['Triceps', 'Abs & Core'], equipment: 'Kettlebell',
    difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Press', aliases: ['Kettlebell Shoulder Press', 'KB Press'],
    muscles: { primary: ['shoulders'], secondary: ['triceps', 'abs', 'upper_back'] },
    start: 'Stand tall with a kettlebell held in the rack position in one hand: handle in your fist, bell resting against your forearm and shoulder, elbow tucked near your ribs.',
    steps: ['Brace your core and squeeze your glutes.', 'Press the kettlebell straight up until your arm is locked out beside your ear.', 'Lower it under control back to the rack position, then finish your reps and switch sides.'],
    technique: ['Keep your wrist straight and stacked over the elbow.', 'Keep your ribs down and avoid leaning sideways.', 'Press in a straight line close to your head.'],
    breathing: 'Exhale as you press, inhale on the way down.',
    mistakes: ['Leaning back to push the weight up.', 'Letting the wrist bend and the bell flop backward.', 'Pressing out in front rather than straight up.'],
    safety: ['Start with a light bell; the offset load is harder than it looks.', 'Make sure the area overhead is clear.'],
    sets: 3, reps: '6-10 per side', rest: 75, related: ['smith-machine-shoulder-press', 'dumbbell-thruster', 'landmine-press'],
    views: renderViews([
      stand('Rack Position', 'Setup', { armR: { wrist: [12, 138, 12] }, armL: { flex: 0, abd: 6 }, prop: 'kettlebell', propA: [12, 134, 14], propB: [12, 134, 14] }),
      stand('Lockout', 'Concentric', { armR: { wrist: [10, 198, 4] }, armL: { flex: 0, abd: 6 }, prop: 'kettlebell', propA: [10, 194, 4], propB: [10, 194, 4] }),
    ]),
  },
  {
    id: 'band-overhead-press', name: 'Resistance Band Overhead Press', group: 'Shoulders', secondaryGroups: ['Triceps'], equipment: 'Resistance Band',
    difficulty: 'Beginner', type: 'Compound', location: 'Home', category: 'Press', aliases: ['Banded Shoulder Press'],
    muscles: { primary: ['shoulders'], secondary: ['triceps', 'upper_back'] },
    start: 'Stand on the middle of a resistance band with feet shoulder-width apart, holding the ends at shoulder height with palms facing forward and elbows slightly in front of you.',
    steps: ['Brace your core and press both hands straight up overhead.', 'Lock out your arms close to your ears without arching your back.', 'Lower under control back to shoulder height.'],
    technique: ['Keep your ribs down and glutes lightly tight.', 'Keep your wrists straight over your elbows.', 'Control the band on the way down.'],
    breathing: 'Exhale as you press, inhale as you lower.',
    mistakes: ['Arching the lower back.', 'Letting the band pull your elbows far behind you.', 'Shrugging the shoulders to the ears.'],
    safety: ['Check the band for tears and stand firmly on it.', 'Do not release the band suddenly while it is stretched.'],
    sets: 3, reps: '10-15', rest: 60, related: ['smith-machine-shoulder-press', 'band-pull-apart', 'kettlebell-overhead-press'],
    views: renderViews([
      stand('Shoulder Height', 'Setup', { ...wr(20, 142, 10), scene: [bandTo([-14, 2, 0], [-20, 142, 10]), bandTo([14, 2, 0], [20, 142, 10])] }),
      stand('Lockout', 'Concentric', { ...wr(16, 198, 4), scene: [bandTo([-14, 2, 0], [-16, 198, 4]), bandTo([14, 2, 0], [16, 198, 4])] }),
    ]),
  },
  {
    id: 'band-triceps-pushdown', name: 'Resistance Band Triceps Pushdown', group: 'Triceps', secondaryGroups: [], equipment: 'Resistance Band',
    difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Extension', aliases: ['Banded Pushdown', 'Band Pressdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms'] },
    start: 'Anchor a resistance band securely above head height (over a pull-up bar or a closed door anchor). Stand facing it holding the ends with your elbows bent at 90 degrees and tucked at your sides.',
    steps: ['Keeping your elbows pinned at your sides, push your hands down until your arms are straight.', 'Squeeze your triceps at the bottom for a second.', 'Let your hands rise slowly back to elbow height.'],
    technique: ['Keep your elbows still and close to your ribs.', 'Stand tall and avoid leaning into the band.', 'Control the return instead of letting the band snap you up.'],
    breathing: 'Exhale as you push down, inhale as you return.',
    mistakes: ['Letting the elbows drift forward and flare out.', 'Leaning your whole body over the band.', 'Letting the band snap back quickly.'],
    safety: ['Make sure the anchor is secure before you load it.', 'Check the band for damage before each use.'],
    sets: 3, reps: '12-20', rest: 45, related: ['rope-pushdown', 'resistance-band-curl', 'triceps-kickback'],
    views: renderViews([
      stand('Elbows At 90', 'Setup', { armL: { wrist: [-8, 116, 28] }, armR: { wrist: [8, 116, 28] }, scene: [bandTo([-6, 215, 14], [-8, 116, 28]), bandTo([6, 215, 14], [8, 116, 28])] }),
      stand('Arms Straight', 'Concentric', { armL: { wrist: [-9, 86, 12] }, armR: { wrist: [9, 86, 12] }, scene: [bandTo([-6, 215, 14], [-9, 86, 12]), bandTo([6, 215, 14], [9, 86, 12])] }),
    ]),
  },
  {
    id: 'band-squat', name: 'Resistance Band Squat', group: 'Quadriceps', secondaryGroups: ['Glutes', 'Hamstrings'], equipment: 'Resistance Band',
    difficulty: 'Beginner', type: 'Compound', location: 'Home', category: 'Squat', aliases: ['Banded Squat', 'Band Resisted Squat'],
    muscles: { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'abs'] },
    start: 'Stand on the middle of a resistance band with feet shoulder-width apart, holding the ends at your shoulders with elbows pointing forward.',
    steps: ['Sit your hips back and down, keeping your chest up.', 'Lower until your thighs are about parallel to the floor or as deep as you can control.', 'Press through your whole foot and stand tall against the band.'],
    technique: ['Keep your knees tracking over your toes.', 'Keep the band tight against your shoulders throughout.', 'Keep your heels on the floor.'],
    breathing: 'Breathe in as you lower, out as you stand.',
    mistakes: ['Letting the knees cave inward.', 'Rounding the lower back at the bottom.', 'Rising onto the toes.'],
    safety: ['Check the band for damage and stand on it firmly.', 'Use a lighter band until the movement feels controlled.'],
    sets: 3, reps: '12-20', rest: 60, related: ['bodyweight-squat', 'goblet-squat', 'dumbbell-thruster'],
    views: renderViews([
      stand('Stand Tall', 'Setup', { ...wr(18, 140, 10), scene: [bandTo([-14, 2, 0], [-18, 140, 10]), bandTo([14, 2, 0], [18, 140, 10])] }),
      squat('Squat Bottom', 'Eccentric', (sh) => ({ ...wr(18, sh[1] - 2, sh[2] + 6), scene: [bandTo([-18, 2, 0], [-18, sh[1] - 2, sh[2] + 6]), bandTo([18, 2, 0], [18, sh[1] - 2, sh[2] + 6])] })),
    ]),
  },
);
