import type { LibraryExercise } from './builder.ts';
import { renderViews, seg, cable, ANKLE_H, type Frame, type V3, type SceneSeg, type LegSpec } from '../rig/rig.ts';

type Ph = Frame['phase'];
const D = Math.PI / 180;
const S = (a: number) => Math.sin(a * D);
const C = (a: number) => Math.cos(a * D);
const v3 = (x: number, y: number, z: number): V3 => [x, y, z];

/**
 * Planar leg: thigh and shin directions as angles in the sagittal (z-y) plane
 * (0 = forward, 90 = up, 180 = back, -90 = down). Returns exact knee/ankle so scenery can be aligned
 * to the joints, plus an IK spec that reproduces the same knee side.
 */
function pleg(hip: V3, side: -1 | 1, a1: number, a2: number, ax?: number, out = 0.2) {
  const hx = hip[0] + side * 12;
  const ankleX = ax ?? hx;
  const kx = (hx + ankleX) / 2;
  const knee: V3 = [kx, hip[1] + 42 * S(a1), hip[2] + 42 * C(a1)];
  const ankle: V3 = [ankleX, knee[1] + 42 * S(a2), knee[2] + 42 * C(a2)];
  const my = (hip[1] + ankle[1]) / 2;
  const mz = (hip[2] + ankle[2]) / 2;
  const pole: V3 = [side * out * 8, knee[1] - my + 0.01, knee[2] - mz];
  const spec: LegSpec = { ankle, pole };
  return { knee, ankle, spec };
}

/** Planar arm hanging etc. is done with explicit wrist targets. */
const feetAt = (st = 16, z = 0, po = 0.25): { legL: LegSpec; legR: LegSpec } => ({
  legL: { ankle: [-st, ANKLE_H, z], pole: [-po, 0, 1] },
  legR: { ankle: [st, ANKLE_H, z], pole: [po, 0, 1] },
});

/** Cross-bar visible from the front (x-extent) and as a dot from the side. */
const xbar = (y: number, z: number, half: number, w: number, color?: string): SceneSeg => seg([-half, y, z], [half, y, z], w, color);
/** Bar visible from the side (z-extent) and as a dot from the front. */
const zbar = (y: number, z0: number, z1: number, w: number, x = 0, color?: string): SceneSeg => seg([x, y, z0], [x, y, z1], w, color);

// ---------------------------------------------------------------- standing hinge family
interface HO {
  label: string; phase: Ph; pitch: number;
  lag?: number; barZ?: number; hipZ?: number; barY?: number; hipY?: number;
  stance?: number; grip?: number; kneeOut?: number; neck?: number;
  tool: 'barbell' | 'dumbbell' | 'trap' | 'kb' | 'none';
  scene?: (w: { y: number; z: number; hipY: number; hipZ: number }) => SceneSeg[];
}
const warn: string[] = [];
function hinge(o: HO): Frame {
  const p = o.pitch;
  const sp = S(p), cp = C(p);
  const lag = o.lag ?? 0;
  const gx = o.grip ?? 22;
  const dx = gx - 18;
  const dy = Math.sqrt(Math.max(59.4 ** 2 - lag ** 2 - dx ** 2, 100));
  const hy = o.hipY ?? (o.barY! + dy - 58 * cp);
  const hz = o.hipZ ?? (o.barZ! + lag - 58 * sp);
  const shy = hy + 58 * cp;
  const shz = hz + 58 * sp;
  const wy = shy - dy;
  const wz = shz - lag;
  const st = o.stance ?? 16;
  const dist = Math.hypot(hz, hy - ANKLE_H, st - 12);
  if (dist > 83.6) warn.push(`${o.label}: leg reach ${dist.toFixed(1)}`);
  const f: Frame = {
    label: o.label, phase: o.phase, hip: [0, hy, hz], pitch: p, neck: o.neck,
    ...feetAt(st, 0, o.kneeOut ?? 0.25),
    armL: { wrist: [-gx, wy, wz] }, armR: { wrist: [gx, wy, wz] },
  };
  if (o.tool === 'barbell') f.prop = 'barbell';
  if (o.tool === 'dumbbell') f.prop = 'dumbbell';
  if (o.tool === 'kb') { f.prop = 'kettlebell'; f.propA = [0, wy, wz]; f.propB = [0, wy, wz]; }
  if (o.tool === 'trap') { f.prop = 'barbell'; f.propA = [-26, wy, 0]; f.propB = [26, wy, 0]; }
  if (o.scene) f.scene = o.scene({ y: wy, z: wz, hipY: hy, hipZ: hz });
  return f;
}
const trapHex = (w: { y: number }): SceneSeg[] => [
  zbar(w.y, -13, 13, 3.5, -17), zbar(w.y, -13, 13, 3.5, 17),
  xbar(w.y, -13, 17, 3), xbar(w.y, 13, 17, 3),
];
const smithRails = (z: number): SceneSeg[] => [seg([-58, 0, z], [-58, 160, z], 5), seg([58, 0, z], [58, 160, z], 5), seg([-58, 3, z], [58, 3, z], 2)];

const LIB: LibraryExercise[] = [];

// ================================================================ HINGES & DEADLIFTS
LIB.push({
  id: 'stiff-leg-deadlift', name: 'Stiff-Leg Deadlift', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'],
  equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Deadlift',
  aliases: ['SLDL', 'Straight-Leg Deadlift'],
  muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'traps', 'forearms'] },
  start: 'Stand with feet hip-width, the bar held in an overhand grip against your thighs, knees only slightly unlocked and chest tall.',
  steps: [
    'Keep the knees nearly straight and push the hips straight back so the torso tips forward as one flat unit.',
    'Slide the bar down your thighs and shins, keeping it within a hand-width of the legs.',
    'Lower until you feel a strong hamstring stretch and the bar is around mid-shin, or just before your lower back would round.',
    'Drive the hips forward and squeeze the glutes to stand tall, dragging the bar back up the legs.',
  ],
  technique: [
    'Knees stay almost fixed; the movement is a hip hinge, not a squat, so the hamstrings are stretched far more than in a Romanian deadlift.',
    'Keep the spine neutral and the neck in line with it, eyes on the floor a few metres ahead.',
    'Pull the shoulder blades down and back so the lats keep the bar close.',
    'Stop the descent where hip motion ends; chasing depth by rounding the back is not the goal.',
  ],
  breathing: 'Inhale and brace before you start the hinge, hold through the descent and drive up, then exhale at the top.',
  mistakes: [
    'Rounding the lower back to reach the shins instead of stopping when the hamstrings run out of length.',
    'Bending the knees mid-rep until it turns into a conventional deadlift.',
    'Letting the bar drift away from the legs, which loads the lower back.',
    'Hyperextending at the top by leaning back past vertical.',
  ],
  safety: ['Use a load you can hinge with a flat back; hamstring flexibility sets the depth, so go lighter than your RDL until it feels natural.', 'Use collars and a firm grip; straps are fine for heavy sets.'],
  sets: 3, reps: '6-10', rest: 120,
  related: ['romanian-deadlift', 'dumbbell-romanian-deadlift', 'conventional-deadlift', 'good-morning'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 2, hipY: 83.5, hipZ: 0, tool: 'barbell' }),
    hinge({ label: 'Hips Back', phase: 'Eccentric', pitch: 45, hipY: 81, hipZ: -22, lag: 8, tool: 'barbell', neck: 12 }),
    hinge({ label: 'Bar At Mid-Shin', phase: 'Pause', pitch: 79, hipY: 76.5, barZ: 6, lag: 14, tool: 'barbell', neck: 24 }),
  ], { frontTilt: 0.2, sideShift: -4 }),
});

LIB.push({
  id: 'dumbbell-romanian-deadlift', name: 'Dumbbell Romanian Deadlift', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'],
  equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Hinge',
  aliases: ['DB RDL'],
  muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms', 'traps'] },
  start: 'Stand tall holding a dumbbell in each hand in front of your thighs, palms facing you, feet hip-width with a soft bend in the knees.',
  steps: [
    'Push your hips straight back as if closing a car door with them, letting the dumbbells slide down the front of your thighs.',
    'Keep your knees at a fixed, slight bend and your back flat as the torso tips forward.',
    'Lower the weights to just below the knees or mid-shin, until your hamstrings are stretched.',
    'Squeeze the glutes and push the hips forward to return to standing.',
  ],
  technique: [
    'Think "hips back", not "bend over"; the shins stay close to vertical.',
    'Keep the dumbbells brushing your legs and your shoulders pulled slightly back.',
    'Maintain a long neck, looking at the floor about two metres ahead.',
  ],
  breathing: 'Inhale and brace on the way down, exhale as you drive the hips forward to stand.',
  mistakes: [
    'Squatting the weight down by bending the knees too much.',
    'Rounding the upper or lower back when the dumbbells go past the knees.',
    'Letting the dumbbells swing out in front of the body.',
  ],
  safety: ['Stop the descent as soon as your back would lose its flat position.', 'Choose dumbbells light enough that you can control the return to the top without jerking.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['romanian-deadlift', 'stiff-leg-deadlift', 'single-leg-romanian-deadlift', 'smith-machine-romanian-deadlift'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 2, hipY: 83, hipZ: 0, grip: 22, lag: -4, tool: 'dumbbell' }),
    hinge({ label: 'Hips Back', phase: 'Eccentric', pitch: 40, hipY: 79, hipZ: -18, grip: 22, lag: 6, tool: 'dumbbell', neck: 12 }),
    hinge({ label: 'Dumbbells Mid-Shin', phase: 'Pause', pitch: 68, barY: 38, barZ: 8, lag: 14, grip: 22, tool: 'dumbbell', neck: 22 }),
  ], { frontTilt: 0.2, sideShift: -2 }),
});

LIB.push({
  id: 'smith-machine-romanian-deadlift', name: 'Smith Machine Romanian Deadlift', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'],
  equipment: 'Smith Machine', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Hinge',
  muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'forearms'] },
  start: 'Set the Smith bar at hip height. Stand with feet hip-width, slightly behind the bar line, hold the bar overhand and unrack it with soft knees.',
  steps: [
    'Push your hips back so the bar travels straight down along your thighs and shins on its fixed rails.',
    'Keep your chest proud and your back flat while the torso tips forward.',
    'Lower until you feel a deep hamstring stretch, around mid-shin.',
    'Drive your hips forward and stand tall, guiding the bar straight back up.',
  ],
  technique: [
    'The rails fix the bar path, so place your feet where the bar skims your shins at the bottom without pushing the knees forward.',
    'Keep the knee bend constant; the hips do the moving.',
    'Squeeze the glutes at lockout without leaning back.',
  ],
  breathing: 'Inhale and brace as you hinge, exhale as you stand.',
  mistakes: [
    'Standing too far forward of the bar, which forces the knees to bend to clear it.',
    'Dropping the bar fast and bouncing out of the stretch.',
    'Rounding the back to chase more range.',
  ],
  safety: ['Learn how to rotate the bar hooks to rack it at any point in the range before loading heavily.', 'Rack the bar immediately if your back loses its neutral position.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['romanian-deadlift', 'dumbbell-romanian-deadlift', 'stiff-leg-deadlift', 'barbell-hip-thrust'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 2, hipY: 83.5, hipZ: 3, tool: 'barbell', scene: () => smithRails(4) }),
    hinge({ label: 'Bar Passes Knees', phase: 'Eccentric', pitch: 40, hipY: 79, barZ: 4, lag: 8, tool: 'barbell', neck: 12, scene: () => smithRails(4) }),
    hinge({ label: 'Bar At Mid-Shin', phase: 'Pause', pitch: 68, barY: 36, barZ: 4, lag: 14, tool: 'barbell', neck: 22, scene: () => smithRails(4) }),
  ], { frontTilt: 0.2, sideShift: -2 }),
});

function gmFrame(label: string, phase: Ph, p: number, hipY: number, hipZ: number, neck: number): Frame {
  const up: V3 = [0, C(p), S(p)];
  const fwd: V3 = [0, -S(p), C(p)];
  const bar: V3 = [0, hipY + 60 * up[1] - 8 * fwd[1], hipZ + 60 * up[2] - 8 * fwd[2]];
  return {
    label, phase, hip: [0, hipY, hipZ], pitch: p, neck, ...feetAt(16, 0, 0.25),
    armL: { wrist: [-26, bar[1], bar[2]], pole: [-0.3, -1, -0.3] }, armR: { wrist: [26, bar[1], bar[2]], pole: [0.3, -1, -0.3] },
    prop: 'barbell',
  };
}
LIB.push({
  id: 'good-morning', name: 'Good Morning', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'],
  equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Hinge',
  aliases: ['Barbell Good Morning'],
  muscles: { primary: ['hamstrings', 'glutes', 'lower_back'], secondary: ['upper_back', 'abs'] },
  start: 'Set the bar on your upper traps as for a back squat, grip it wide, pinch the shoulder blades and stand with feet shoulder-width and knees soft.',
  steps: [
    'Brace your trunk and push your hips straight back, letting the torso tip forward with a flat back.',
    'Keep the knees at a constant slight bend while the chest lowers toward parallel with the floor.',
    'Stop when you feel a firm hamstring stretch, with the torso roughly parallel or a bit higher.',
    'Squeeze the glutes and drive the hips forward to bring the torso back upright.',
  ],
  technique: [
    'The bar rides on your back, so the longer your torso levers forward the harder the lower back and hamstrings work; start light.',
    'Keep your elbows down and back and your upper back tight under the bar.',
    'Keep your neck neutral, looking at the floor ahead.',
  ],
  breathing: 'Take a big breath and brace before descending, hold it until you pass the hardest point on the way up, then exhale.',
  mistakes: [
    'Rounding the lower back at the bottom to go deeper.',
    'Turning it into a squat by letting the knees travel forward.',
    'Loading too heavy too soon; the lever arm is long.',
  ],
  safety: ['Perform inside a power rack with safeties set below the bottom of the rep.', 'Use far less weight than you squat until the pattern is dialled in.'],
  sets: 3, reps: '8-10', rest: 120,
  related: ['stiff-leg-deadlift', 'romanian-deadlift', 'barbell-back-squat', 'reverse-hyperextension'],
  views: renderViews([
    gmFrame('Standing Tall', 'Setup', 0, 83.5, 0, 0),
    gmFrame('Hips Back', 'Eccentric', 40, 80, -18, 8),
    gmFrame('Torso Near Parallel', 'Pause', 76, 70, -34, 30),
  ], { frontTilt: 0.2, sideShift: -6 }),
});

LIB.push({
  id: 'sumo-deadlift', name: 'Sumo Deadlift', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Quadriceps', 'Back'],
  equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Deadlift',
  muscles: { primary: ['glutes', 'quads', 'hamstrings'], secondary: ['lower_back', 'upper_back', 'traps', 'forearms'] },
  start: 'Stand with a wide stance, toes turned out 30-45 degrees, shins close to the bar. Grip it with hands inside the knees, arms straight, chest up and hips low.',
  steps: [
    'Take a big breath, pull the slack out of the bar and screw your feet into the floor, pushing the knees out over the toes.',
    'Drive the floor away with your legs while keeping the chest up, so the bar rises straight up the shins.',
    'As the bar passes the knees, thrust the hips forward and squeeze the glutes to lock out.',
    'Return the bar to the floor under control by pushing the hips back and bending the knees once it clears them.',
  ],
  technique: [
    'The wide stance and upright torso shift the work to the glutes, adductors and quads compared with a conventional pull.',
    'Keep the knees tracking out in line with the toes throughout.',
    'Keep the bar against the legs and the lats tight so the arms act as hooks.',
  ],
  breathing: 'Inhale and brace before the pull, hold through lockout, exhale at the top and reset every rep.',
  mistakes: [
    'Letting the hips shoot up first, which turns the lift into a stiff-leg pull.',
    'Knees caving in as the bar leaves the floor.',
    'Jerking the bar off the floor without taking the slack out.',
  ],
  safety: ['Warm up the hips with light sets first; the wide stance stresses the adductors.', 'Use collars and drop the weight only on a platform or bumper plates.'],
  sets: 3, reps: '3-6', rest: 150,
  related: ['conventional-deadlift', 'trap-bar-deadlift', 'kettlebell-deadlift', 'romanian-deadlift'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 3, hipY: 81, hipZ: 0, stance: 34, grip: 11, kneeOut: 0.9, tool: 'barbell' }),
    hinge({ label: 'Bar At Knees', phase: 'Eccentric', pitch: 38, hipY: 60, hipZ: -16, lag: 6, stance: 34, grip: 11, kneeOut: 0.9, tool: 'barbell', neck: 10 }),
    hinge({ label: 'Bar On Floor', phase: 'Pause', pitch: 55, barY: 13, barZ: 8, lag: 11, stance: 34, grip: 11, kneeOut: 0.9, tool: 'barbell', neck: 22 }),
  ], { frontTilt: 0.25, sideShift: -6 }),
});

LIB.push({
  id: 'trap-bar-deadlift', name: 'Trap-Bar Deadlift', group: 'Glutes', secondaryGroups: ['Quadriceps', 'Hamstrings', 'Back'],
  equipment: 'Barbell', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Deadlift',
  aliases: ['Hex Bar Deadlift'],
  muscles: { primary: ['glutes', 'quads', 'hamstrings'], secondary: ['lower_back', 'traps', 'forearms'] },
  start: 'Step inside the hexagonal bar with feet hip-width, hold the neutral-grip handles at your sides, hips lowered, chest up and arms straight.',
  steps: [
    'Brace the trunk and push through the whole foot, standing up with the bar as the hips and knees extend together.',
    'Keep the bar at your sides and the torso fairly upright as it passes the knees.',
    'Squeeze the glutes and stand fully tall at the top.',
    'Lower by pushing the hips back and bending the knees, setting the plates down with control.',
  ],
  technique: [
    'Because the load sits beside you, the torso stays more upright and the knees travel further than in a straight-bar deadlift, so the quads work harder.',
    'Keep the shoulders over or just ahead of the handles and the neck neutral.',
    'Push the floor away rather than yanking the handles up.',
  ],
  breathing: 'Inhale and brace before the lift, exhale once you lock out, and reset the breath at the bottom.',
  mistakes: [
    'Shrugging the shoulders up to the ears before pulling.',
    'Squatting the weight so low that the hips start below the knees.',
    'Leaning back at lockout.',
  ],
  safety: ['Use the handle height that lets you keep a flat back; flip the bar to the high handles if you lack range.', 'Do not jump or bounce the bar off the floor.'],
  sets: 3, reps: '5-8', rest: 120,
  related: ['conventional-deadlift', 'sumo-deadlift', 'kettlebell-deadlift', 'barbell-back-squat'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 3, hipY: 83, hipZ: 0, stance: 18, grip: 17, tool: 'trap', scene: trapHex }),
    hinge({ label: 'Bar At Knees', phase: 'Eccentric', pitch: 38, hipY: 63, hipZ: -22, lag: 8, stance: 18, grip: 17, tool: 'trap', neck: 10, scene: trapHex }),
    hinge({ label: 'Bar On Floor', phase: 'Pause', pitch: 58, barY: 14, barZ: 0, lag: 10, stance: 18, grip: 17, tool: 'trap', neck: 22, scene: trapHex }),
  ], { frontTilt: 0.25, sideShift: -4 }),
});

LIB.push({
  id: 'kettlebell-deadlift', name: 'Kettlebell Deadlift', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Quadriceps'],
  equipment: 'Kettlebell', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Deadlift',
  aliases: ['KB Deadlift'],
  muscles: { primary: ['glutes', 'hamstrings'], secondary: ['quads', 'lower_back', 'forearms'] },
  start: 'Place a kettlebell on the floor between your feet, stand slightly wider than hip-width, hinge down and grip the handle with both hands, back flat.',
  steps: [
    'Take a breath, pull your shoulders down and push the floor away to lift the kettlebell.',
    'Stand fully by driving the hips forward, keeping the arms straight like ropes.',
    'Squeeze the glutes at the top, then push the hips back and let the bell travel down between the legs.',
    'Touch the bell lightly to the floor and repeat without losing your flat back.',
  ],
  technique: [
    'Think of it as a hinge first and a squat second; the hips go back before the knees bend much.',
    'Keep the bell close, near the line of the ankles, with the weight over the mid-foot.',
    'Keep the chest up and the neck in line with the spine.',
  ],
  breathing: 'Inhale as you hinge down, exhale as you stand.',
  mistakes: [
    'Squatting down with an upright torso and pulling the bell with the arms.',
    'Rounding the back to reach the handle.',
    'Letting the bell drift forward of the toes.',
  ],
  safety: ['If you cannot reach the handle with a flat back, raise the bell on a low block.', 'Start with a modest weight to learn the hinge before progressing to swings.'],
  sets: 3, reps: '8-12', rest: 75,
  related: ['kettlebell-swing', 'goblet-squat', 'trap-bar-deadlift', 'conventional-deadlift'],
  views: renderViews([
    hinge({ label: 'Standing Tall', phase: 'Setup', pitch: 2, hipY: 83.5, hipZ: 0, lag: -6, grip: 5, stance: 20, tool: 'kb' }),
    hinge({ label: 'Hips Back', phase: 'Eccentric', pitch: 35, hipY: 62, hipZ: -22, lag: 6, grip: 5, stance: 20, tool: 'kb', neck: 10 }),
    hinge({ label: 'Bell On Floor', phase: 'Pause', pitch: 55, barY: 18, barZ: 3, lag: 8, grip: 5, stance: 20, tool: 'kb', neck: 22 }),
  ], { frontTilt: 0.25, sideShift: -4 }),
});

const ptCable = (w: { y: number; z: number }): SceneSeg[] => [
  seg([0, 0, -74], [0, 150, -74], 6), seg([0, 12, -74], [0, 12, -66], 9), cable([0, 12, -70], [0, w.y, w.z]),
];
LIB.push({
  id: 'cable-pull-through', name: 'Cable Pull-Through', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Back'],
  equipment: 'Cable & Rope', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Hinge',
  muscles: { primary: ['glutes', 'hamstrings'], secondary: ['lower_back', 'forearms'] },
  start: 'Attach a rope to a low pulley, face away from the stack and straddle the cable. Reach back between your legs, grip the rope and walk forward until there is tension, knees soft.',
  steps: [
    'Push your hips straight back, letting the rope travel between your legs and the torso tip forward with a flat back.',
    'Lower until the hamstrings are stretched, with arms hanging straight and the cable pulling the hands behind you.',
    'Drive the hips forward and squeeze the glutes hard, bringing the rope up to hip height.',
    'Stand tall without leaning back, then repeat.',
  ],
  technique: [
    'Arms are only hooks; all the movement comes from the hips.',
    'Keep the knees bent a constant amount and the cable close to the legs.',
    'Finish with a glute squeeze and a vertical torso rather than a lean back.',
  ],
  breathing: 'Inhale as the hips go back, exhale as you thrust forward.',
  mistakes: [
    'Pulling with the arms and lifting the hands to the chest.',
    'Squatting the weight rather than hinging.',
    'Standing too close to the stack so the cable cannot pull the hands behind you.',
  ],
  safety: ['Keep a flat back and only go as low as the hamstrings allow.', 'Check the rope is anchored securely before setting your stance.'],
  sets: 3, reps: '10-15', rest: 75,
  related: ['kettlebell-swing', 'romanian-deadlift', 'cable-glute-kickback', 'barbell-hip-thrust'],
  views: renderViews([
    hinge({ label: 'Hips Through', phase: 'Setup', pitch: 2, hipY: 83.5, hipZ: 0, lag: 0, grip: 5, tool: 'none', scene: ptCable }),
    hinge({ label: 'Hips Back', phase: 'Eccentric', pitch: 35, hipY: 79, hipZ: -22, lag: 8, grip: 5, tool: 'none', neck: 10, scene: ptCable }),
    hinge({ label: 'Hamstring Stretch', phase: 'Pause', pitch: 65, hipY: 72, hipZ: -34, lag: 14, grip: 5, tool: 'none', neck: 20, scene: ptCable }),
  ], { frontTilt: 0.2, sideShift: 12 }),
});

function slrFrame(label: string, phase: Ph, p: number, hy: number, hz: number, a1: number, a2: number, neck: number): Frame {
  const hipX = 8;
  const free = pleg([hipX, hy, hz], -1, a1, a2, hipX - 12, 0.1);
  const shy = hy + 58 * C(p);
  const shz = hz + 58 * S(p);
  return {
    label, phase, hip: [hipX, hy, hz], pitch: p, neck,
    legR: { ankle: [hipX, ANKLE_H, 0], pole: [0.1, 0, 1] }, legL: free.spec,
    armL: { wrist: [hipX - 20, shy - 58, shz - 4] }, armR: { wrist: [hipX + 20, shy - 58, shz - 4] },
    prop: 'dumbbell',
  };
}
LIB.push({
  id: 'single-leg-romanian-deadlift', name: 'Single-Leg Romanian Deadlift', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Abs & Core'],
  equipment: 'Dumbbell', difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Hinge',
  aliases: ['Single-Leg RDL', 'One-Leg RDL'],
  muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'obliques', 'abs', 'calves'] },
  start: 'Stand on one leg with a soft knee, dumbbells hanging in front of your thighs and the other foot just off the floor behind you.',
  steps: [
    'Hinge at the hip of the standing leg, sending the free leg straight back as the torso tips forward.',
    'Keep the hips square to the floor and the dumbbells hanging close to the standing leg.',
    'Lower until the torso and free leg form a line near parallel to the floor, or until the hamstring is fully stretched.',
    'Squeeze the glute of the standing leg to bring the torso back up and return the free foot beside the standing one.',
  ],
  technique: [
    'Think of a see-saw: as the torso goes down, the free leg goes up behind you in one straight line.',
    'Keep the standing knee slightly bent and fixed, and spread the foot against the floor for balance.',
    'Do not open the free hip toward the ceiling; keep both hip bones pointing at the floor.',
  ],
  breathing: 'Inhale as you hinge, exhale as you return to standing.',
  mistakes: [
    'Rotating the pelvis open so the free leg swings out to the side.',
    'Rounding the back to reach lower.',
    'Bending the standing knee more and more until it becomes a squat.',
  ],
  safety: ['Hold a wall or rack lightly for balance until you can control the movement.', 'Pick a small load; balance fails before strength does.'],
  sets: 3, reps: '8-10 per side', rest: 75,
  related: ['dumbbell-romanian-deadlift', 'romanian-deadlift', 'stiff-leg-deadlift', 'single-leg-glute-bridge'],
  views: renderViews([
    slrFrame('Standing On One Leg', 'Setup', 2, 83, 0, -95, -160, 0),
    slrFrame('Hinging', 'Eccentric', 45, 82, -4, -125, -150, 12),
    slrFrame('Torso Parallel', 'Pause', 82, 80, -6, -172, -172, 25),
  ], { frontTilt: 0.3, sideShift: 0 }),
});

// ================================================================ HAMSTRING CURL FAMILY
/** Pad point on the back of the shin: `frac` along knee->ankle, offset `off` toward the posterior side of the leg. */
function rollerPt(knee: V3, ankle: V3, a2: number, frac = 0.85, off = 7): V3 {
  return [0, knee[1] + (ankle[1] - knee[1]) * frac - off * C(a2), knee[2] + (ankle[2] - knee[2]) * frac + off * S(a2)];
}
/** Two lever arms from a fixed pivot to the roller, plus the roller cylinder. */
const leverScene = (P: V3, R: V3, half = 20): SceneSeg[] => [
  seg([-half, P[1], P[2]], [-half, R[1], R[2]], 5), seg([half, P[1], P[2]], [half, R[1], R[2]], 5), xbar(R[1], R[2], 15, 9),
];

function seatedCurl(label: string, phase: Ph, a2: number): Frame {
  const hip: V3 = [0, 46, 0];
  const p = -12;
  const L = pleg(hip, -1, 0, a2, -13, 0.2);
  const R = pleg(hip, 1, 0, a2, 13, 0.2);
  const up: V3 = [0, C(p), S(p)];
  const fwd: V3 = [0, -S(p), C(p)];
  const b0: V3 = [0, hip[1] + up[1] * -6 - fwd[1] * 13, hip[2] + up[2] * -6 - fwd[2] * 13];
  const b1: V3 = [0, hip[1] + up[1] * 115 - fwd[1] * 13, hip[2] + up[2] * 115 - fwd[2] * 13];
  const bm: V3 = [0, hip[1] + up[1] * 70 - fwd[1] * 13, hip[2] + up[2] * 70 - fwd[2] * 13];
  const roll = rollerPt(R.knee, R.ankle, a2);
  return {
    label, phase, hip, pitch: p, legL: L.spec, legR: R.spec,
    armL: { wrist: [-22, 52, 14] }, armR: { wrist: [22, 52, 14] },
    scene: [
      zbar(36, -16, 30, 10), xbar(36, 6, 16, 10), seg([0, 0, 6], [0, 31, 6], 6),
      seg(b0, b1, 13), xbar(bm[1], bm[2], 16, 10),
      xbar(56, 26, 15, 9), seg([0, 56, 26], [0, 96, 10], 6),
      ...leverScene([0, 38, 44], roll),
      zbar(50, 4, 18, 5, -26), zbar(50, 4, 18, 5, 26),
    ],
  };
}
LIB.push({
  id: 'seated-leg-curl', name: 'Seated Leg Curl', group: 'Hamstrings', secondaryGroups: ['Calves'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Leg Curl',
  aliases: ['Machine Seated Hamstring Curl'],
  muscles: { primary: ['hamstrings'], secondary: ['calves'] },
  start: 'Sit with your back against the pad, thigh pad lowered snugly over your thighs, the roller resting on the back of your lower legs just above the heels and knees in line with the machine pivot.',
  steps: [
    'Hold the handles and press your lower back into the seat to stay still.',
    'Curl your heels down and back toward the underside of the seat until your knees are bent past 90 degrees.',
    'Squeeze the hamstrings for a count at the bottom.',
    'Let the roller return slowly until your legs are almost straight, keeping tension on the stack.',
  ],
  technique: [
    'The hip is held flexed by the seat, which puts the hamstrings in a lengthened position and gives a strong stretch at the start.',
    'Keep your toes neutral or slightly pulled toward your shins so the calves do not take over.',
    'Take two to three seconds to return so the stack never rests between reps.',
  ],
  breathing: 'Exhale as you curl, inhale as you let the legs return.',
  mistakes: [
    'Rocking the torso or lifting the hips off the seat to move the weight.',
    'Letting the weight stack slam down at the start of each rep.',
    'Setting the thigh pad too loose so the legs slide up.',
  ],
  safety: ['Adjust the seat so that the knee axis lines up with the pivot; a misaligned machine stresses the knee joint.', 'Use a weight you can lower under control.'],
  sets: 3, reps: '10-15', rest: 75,
  related: ['lying-leg-curl', 'standing-leg-curl', 'single-leg-lying-leg-curl', 'nordic-hamstring-curl'],
  views: renderViews([
    seatedCurl('Legs Extended', 'Setup', 0),
    seatedCurl('Halfway', 'Concentric', -50),
    seatedCurl('Heels Under Seat', 'Pause', -100),
  ], { frontTilt: 0.45, sideShift: -30 }),
});

interface LyingOpts { label: string; phase: Ph; a2L: number; a2R: number }
function lyingCurl(o: LyingOpts, single: boolean): Frame {
  const hip: V3 = [0, 42, 0];
  const L = pleg(hip, -1, 180, o.a2L, -13, 0.1);
  const R = pleg(hip, 1, 180, o.a2R, 13, 0.1);
  void single;
  const roll = rollerPt(R.knee, R.ankle, o.a2R, 0.85, 7);
  return {
    label: o.label, phase: o.phase, hip, pitch: 90, neck: 20, legL: L.spec, legR: R.spec,
    armL: { wrist: [-20, 32, 74] }, armR: { wrist: [20, 32, 74] },
    scene: [
      zbar(28, -40, 62, 14), xbar(28, 10, 20, 14), seg([0, 0, -22], [0, 22, -22], 6), seg([0, 0, 52], [0, 22, 52], 6),
      ...leverScene([0, 28, -44], roll),
      zbar(31, 70, 78, 6, -20), zbar(31, 70, 78, 6, 20),
    ],
  };
}
LIB.push({
  id: 'lying-leg-curl', name: 'Lying Leg Curl', group: 'Hamstrings', secondaryGroups: ['Calves'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Leg Curl',
  aliases: ['Prone Leg Curl', 'Machine Hamstring Curl'],
  muscles: { primary: ['hamstrings'], secondary: ['calves', 'glutes'] },
  start: 'Lie face down on the pad with your knees just past the edge, the roller on the backs of your ankles, and your hands gripping the handles.',
  steps: [
    'Brace the abs and press your hips into the pad.',
    'Curl your heels toward your glutes until your knees reach roughly 90 degrees or a little more.',
    'Pause and squeeze the hamstrings at the top.',
    'Lower the roller slowly until your legs are almost straight, then repeat.',
  ],
  technique: [
    'Keep the hips pinned down; if they pike up, the weight is too heavy.',
    'Drive through the heels and keep the ankles relaxed or slightly flexed.',
    'Spend about twice as long lowering as you do lifting.',
  ],
  breathing: 'Exhale as you curl, inhale as the legs return.',
  mistakes: [
    'Lifting the hips off the pad and arching the lower back.',
    'Using momentum to swing the roller up.',
    'Stopping short of full extension at the bottom.',
  ],
  safety: ['Line your knee joints up with the machine pivot and adjust the roller to sit just above the heels.', 'Reduce the load if the lower back arches.'],
  sets: 3, reps: '8-12', rest: 75,
  related: ['seated-leg-curl', 'single-leg-lying-leg-curl', 'standing-leg-curl', 'glute-ham-raise'],
  views: renderViews([
    lyingCurl({ label: 'Legs Extended', phase: 'Setup', a2L: 180, a2R: 180 }, false),
    lyingCurl({ label: 'Halfway', phase: 'Concentric', a2L: 135, a2R: 135 }, false),
    lyingCurl({ label: 'Heels To Glutes', phase: 'Pause', a2L: 82, a2R: 82 }, false),
  ], { frontTilt: 0.35, sideShift: 0 }),
});

LIB.push({
  id: 'single-leg-lying-leg-curl', name: 'Single-Leg Lying Leg Curl', group: 'Hamstrings', secondaryGroups: ['Calves'],
  equipment: 'Machine', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Leg Curl',
  aliases: ['Unilateral Lying Leg Curl'],
  muscles: { primary: ['hamstrings'], secondary: ['calves', 'glutes'] },
  start: 'Lie face down on the leg curl pad with the roller against the back of one ankle and the other leg resting straight beside it. Hold the handles and keep your hips pressed flat.',
  steps: [
    'Curl the working heel toward the glute without letting the hips lift or twist.',
    'Squeeze at the top for a second, with the knee bent past 90 degrees.',
    'Lower for three seconds back to a nearly straight leg.',
    'Finish all reps on one leg, then switch.',
  ],
  technique: [
    'Using one leg at a time exposes strength differences and prevents the stronger side from taking over; start each set with the weaker leg.',
    'Keep the pelvis square to the pad and resist rotating toward the working side.',
    'Use about half the load you would use for the two-leg version.',
  ],
  breathing: 'Exhale as the heel curls up, inhale as it lowers.',
  mistakes: [
    'Twisting the hip off the pad to help the working leg.',
    'Rushing the lowering phase.',
    'Using so much weight that the other leg kicks in to help.',
  ],
  safety: ['Lower the weight slowly; do not let the stack drop at the end of a tired rep.', 'Stop the set when form breaks down rather than grinding through.'],
  sets: 3, reps: '8-12 per side', rest: 60,
  related: ['lying-leg-curl', 'seated-leg-curl', 'standing-leg-curl', 'nordic-hamstring-curl'],
  views: renderViews([
    lyingCurl({ label: 'Leg Extended', phase: 'Setup', a2L: 180, a2R: 180 }, true),
    lyingCurl({ label: 'Halfway', phase: 'Concentric', a2L: 180, a2R: 135 }, true),
    lyingCurl({ label: 'Heel To Glute', phase: 'Pause', a2L: 180, a2R: 82 }, true),
  ], { frontTilt: 0.35, sideShift: 0 }),
});

function standingCurl(label: string, phase: Ph, a2: number): Frame {
  const hip: V3 = [0, 84, 0];
  const p = 22;
  const W = pleg(hip, 1, -100, a2, 12, 0.1);
  const roll = rollerPt(W.knee, W.ankle, a2, 0.82, 7);
  return {
    label, phase, hip, pitch: p, neck: 12,
    legL: { ankle: [-12, ANKLE_H, -1], pole: [-0.1, 0, 1] }, legR: W.spec,
    armL: { wrist: [-12, 112, 34] }, armR: { wrist: [12, 112, 34] },
    scene: [
      zbar(88, 8, 20, 12), xbar(88, 14, 16, 12), seg([0, 2, 26], [0, 76, 16], 7),
      seg([0, 76, 16], [0, 112, 36], 5), zbar(112, 30, 40, 5, -12), zbar(112, 30, 40, 5, 12),
      ...leverScene([0, 43, -20], roll, 18),
    ],
  };
}
LIB.push({
  id: 'standing-leg-curl', name: 'Standing Leg Curl', group: 'Hamstrings', secondaryGroups: ['Calves', 'Glutes'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Leg Curl',
  aliases: ['Single-Leg Standing Hamstring Curl'],
  muscles: { primary: ['hamstrings'], secondary: ['calves', 'glutes'] },
  start: 'Stand facing the machine with your hips and thighs against the front pad, hands on the handles, one foot on the floor and the roller of the other lever on the back of your calf above the heel.',
  steps: [
    'Brace the trunk and keep the supporting leg slightly soft at the knee.',
    'Bend the working knee to curl the heel up toward your glute until it passes 90 degrees.',
    'Squeeze for a moment at the top without letting the hips push back.',
    'Lower the roller slowly to a nearly straight leg and repeat before switching sides.',
  ],
  technique: [
    'The hips stay pressed into the pad and the thigh stays vertical, so only the knee moves.',
    'Keep the working foot neutral rather than pointing the toes hard, which would hand the work to the calf.',
    'Match reps on both legs and start with the weaker leg.',
  ],
  breathing: 'Exhale while curling, inhale while lowering.',
  mistakes: [
    'Leaning back and swinging the thigh behind the body to raise the roller.',
    'Letting the knee drift out to the side.',
    'Locking the supporting knee hard.',
  ],
  safety: ['Adjust the pad so your knee lines up with the lever pivot.', 'Keep a firm grip on the handles so you do not wobble on one leg.'],
  sets: 3, reps: '10-12 per side', rest: 60,
  related: ['lying-leg-curl', 'seated-leg-curl', 'single-leg-lying-leg-curl', 'single-leg-romanian-deadlift'],
  views: renderViews([
    standingCurl('Leg Straight', 'Setup', -100),
    standingCurl('Halfway', 'Concentric', -150),
    standingCurl('Heel To Glute', 'Pause', -195),
  ], { frontTilt: 0.2, sideShift: 6 }),
});

function nordicFrame(label: string, phase: Ph, th: number, handsUp: boolean, neck: number): Frame {
  const kneeY = 8;
  const hip: V3 = [0, kneeY + 42 * C(th), 42 * S(th)];
  const L = pleg(hip, -1, -90 - th, 180, -10, 0.05);
  const R = pleg(hip, 1, -90 - th, 180, 10, 0.05);
  const shy = hip[1] + 58 * C(th);
  const shz = hip[2] + 58 * S(th);
  const w = handsUp
    ? { l: [-10, shy - 22, shz + 14] as V3, r: [10, shy - 22, shz + 14] as V3 }
    : { l: [-16, Math.max(4, shy - 52), shz + 36] as V3, r: [16, Math.max(4, shy - 52), shz + 36] as V3 };
  return {
    label, phase, hip, pitch: th, neck, legL: L.spec, legR: R.spec,
    armL: { wrist: w.l }, armR: { wrist: w.r },
    scene: [
      zbar(3, -10, 12, 6), xbar(3, 1, 18, 6),
      xbar(15, -42, 20, 8), seg([-20, 0, -42], [-20, 15, -42], 6), seg([20, 0, -42], [20, 15, -42], 6),
    ],
  };
}
LIB.push({
  id: 'nordic-hamstring-curl', name: 'Nordic Hamstring Curl', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Calves'],
  equipment: 'Bodyweight', difficulty: 'Advanced', type: 'Isolation', location: 'Both', category: 'Leg Curl',
  aliases: ['Nordic Curl', 'Natural Hamstring Curl'],
  muscles: { primary: ['hamstrings'], secondary: ['glutes', 'calves', 'lower_back', 'abs'] },
  start: 'Kneel on a pad with your ankles locked securely under a bar, partner or heavy sofa. Stand tall on your knees with the torso and thighs in one line and arms bent in front of your chest.',
  steps: [
    'Squeeze the glutes and keep the body in a straight line from the knees to the head.',
    'Lean forward slowly, using your hamstrings to resist the fall, with the hinge happening only at the knees.',
    'Lower as far as you can control, then catch yourself with your hands on the floor.',
    'Push gently off the floor to help yourself back up, or pull with the hamstrings as far as you can, and return to kneeling.',
  ],
  technique: [
    'The hips stay extended and do not fold; if the hips bend, the rep stops being a hamstring exercise.',
    'The descent is the training stimulus, so aim for at least three to five seconds on the way down.',
    'Keep the ankles pinned and the toes dug in for leverage.',
  ],
  breathing: 'Take a breath before lowering, exhale steadily as you fall under control and push back up.',
  mistakes: [
    'Bending at the hips and sticking the buttocks back.',
    'Dropping the last half of the movement like a falling plank.',
    'Using a hard surface under the knees without padding.',
  ],
  safety: ['Hamstrings can strain from this very high eccentric load; start with two low-volume sets and add reps gradually.', 'Use a thick pad under your knees and an anchor that cannot slip.'],
  sets: 3, reps: '4-8', rest: 120,
  related: ['glute-ham-raise', 'lying-leg-curl', 'seated-leg-curl', 'stiff-leg-deadlift'],
  views: renderViews([
    nordicFrame('Kneeling Tall', 'Setup', 0, true, 10),
    nordicFrame('Lowering', 'Eccentric', 38, false, 14),
    nordicFrame('Hands Catch Floor', 'Pause', 70, false, 20),
  ], { frontTilt: 0, sideShift: -45 }),
});

function ghrFrame(label: string, phase: Ph, p: number, hy: number, hz: number, neck: number): Frame {
  const up: V3 = [0, C(p), S(p)];
  const fwd: V3 = [0, -S(p), C(p)];
  const chest: V3 = [0, hy + up[1] * 50 + fwd[1] * 6, hz + up[2] * 50 + fwd[2] * 6];
  return {
    label, phase, hip: [0, hy, hz], pitch: p, neck,
    legL: { ankle: [-10, 30, -62], pole: [-0.1, 0.5, -1] }, legR: { ankle: [10, 30, -62], pole: [0.1, 0.5, -1] },
    armL: { wrist: [-7, chest[1], chest[2]], pole: [-0.2, -0.3, 1] }, armR: { wrist: [7, chest[1], chest[2]], pole: [0.2, -0.3, 1] },
    scene: [
      zbar(55, -16, 10, 10), xbar(55, -3, 16, 10), seg([0, 0, -3], [0, 52, -3], 7), seg([0, 2, -84], [0, 2, 6], 4),
      xbar(40, -52, 15, 8), seg([0, 12, -84], [0, 46, -84], 6), xbar(30, -84, 18, 6),
    ],
  };
}
LIB.push({
  id: 'glute-ham-raise', name: 'Glute-Ham Raise', group: 'Hamstrings', secondaryGroups: ['Glutes', 'Back'],
  equipment: 'Machine', difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Leg Curl',
  aliases: ['GHR', 'GHD Raise'],
  muscles: { primary: ['hamstrings', 'glutes'], secondary: ['lower_back', 'calves', 'abs'] },
  start: 'Set the footplate so your knees sit just behind the thigh pad. Lie face down with feet pressed against the plate, calves under the roller and thighs on the pad, arms crossed on your chest.',
  steps: [
    'Brace your trunk and let the torso hang down toward the floor in front of the pad.',
    'Drive your toes into the plate and pull with the hamstrings, flexing the knees while the glutes extend the hips.',
    'Raise your torso until it is in line with your legs, or upright if you have the strength.',
    'Lower back down with control and repeat.',
  ],
  technique: [
    'Keep the body in a straight line from head to knees; do not fold at the hips on the way up.',
    'Think "pull your heels toward your glutes" while driving your hips forward.',
    'Use the full range, with the torso hanging at the bottom.',
  ],
  breathing: 'Inhale as you lower, exhale as you rise.',
  mistakes: [
    'Hyperextending the lower back at the top.',
    'Using a kip from the hips rather than pulling with the hamstrings.',
    'Setting the pad too far forward so the hips cannot hinge.',
  ],
  safety: ['Start with the assisted version, holding your hands out in front of you or pushing from the floor.', 'Stop a set if you feel a pull in the back of the thigh; hamstrings take time to adapt to this movement.'],
  sets: 3, reps: '6-10', rest: 120,
  related: ['nordic-hamstring-curl', 'lying-leg-curl', 'reverse-hyperextension', 'good-morning'],
  views: renderViews([
    ghrFrame('Torso Hanging', 'Setup', 140, 70, 6, 8),
    ghrFrame('Rising', 'Concentric', 100, 71, 2, 4),
    ghrFrame('Body In Line', 'Pause', 62, 72, -2, -6),
  ], { frontTilt: 0.3, sideShift: 5 }),
});

// ================================================================ BRIDGES, THRUSTS, KICKS
interface BrO {
  label: string; phase: Ph; shy: number; p?: number; shz?: number; hipY?: number; hipZ?: number;
  ankleZ: number; feetX?: number; pole?: (s: -1 | 1) => V3; headAlpha: number;
  tool: 'none' | 'dumbbell' | 'barbell' | 'chest' | 'floor'; barZ?: number;
  free?: { side: -1 | 1; a: number }; scene: (c: { hip: V3; sh: V3; bar: V3 }) => SceneSeg[];
}
function bridge(o: BrO): Frame {
  let p = o.p ?? 0, hy: number, hz: number, shz: number;
  if (o.hipY !== undefined) {
    const c = (o.shy - o.hipY) / 58;
    const s = -Math.sqrt(Math.max(1 - c * c, 0));
    p = Math.atan2(s, c) / D;
    hy = o.hipY; hz = o.hipZ ?? 0; shz = hz + 58 * s;
  } else { hy = o.shy - 58 * C(p); shz = o.shz ?? 0; hz = shz - 58 * S(p); }
  const up: V3 = [0, C(p), S(p)];
  const fwd: V3 = [0, -S(p), C(p)];
  const hip: V3 = [0, hy, hz];
  const alphaUp = Math.atan2(C(p), S(p)) / D;
  const fx = o.feetX ?? 14;
  const pole = o.pole ?? ((s: -1 | 1): V3 => [s * 0.25, 0.6, 1]);
  const leg = (s: -1 | 1): LegSpec => {
    if (o.free && o.free.side === s) return pleg(hip, s, o.free.a, o.free.a, s * 12, 0.05).spec;
    return { ankle: [s * fx, ANKLE_H, o.ankleZ], pole: pole(s) };
  };
  const bar: V3 = [0, hy + 11 * fwd[1], o.barZ ?? hz + 11 * fwd[2]];
  const sh: V3 = [0, hy + 58 * up[1], shz];
  const f: Frame = { label: o.label, phase: o.phase, hip, pitch: p, neck: o.headAlpha - alphaUp, legL: leg(-1), legR: leg(1), scene: o.scene({ hip, sh, bar }) };
  if (o.tool === 'dumbbell') { f.armL = { wrist: [-5, bar[1], bar[2]] }; f.armR = { wrist: [5, bar[1], bar[2]] }; f.prop = 'dumbbell'; }
  if (o.tool === 'barbell') { f.armL = { wrist: [-24, bar[1], bar[2]] }; f.armR = { wrist: [24, bar[1], bar[2]] }; f.prop = 'barbell'; f.propA = [-24, bar[1], bar[2]]; f.propB = [24, bar[1], bar[2]]; }
  if (o.tool === 'chest') {
    const c: V3 = [0, hy + 50 * up[1] + 7 * fwd[1], hz + 50 * up[2] + 7 * fwd[2]];
    f.armL = { wrist: [5, c[1], c[2]], pole: [-0.5, 0.6, 0.2] }; f.armR = { wrist: [-5, c[1], c[2]], pole: [0.5, 0.6, 0.2] };
  }
  if (o.tool === 'floor') { f.armL = { wrist: [-24, 3, shz + 52] }; f.armR = { wrist: [24, 3, shz + 52] }; }
  return f;
}
const benchAt = (zc: number, top = 40): SceneSeg[] => [
  zbar(top - 6, zc - 14, zc + 14, 12), xbar(top - 6, zc, 36, 12),
  seg([-30, 0, zc], [-30, top - 12, zc], 6), seg([30, 0, zc], [30, top - 12, zc], 6),
];
const noScene = (): SceneSeg[] => [];

LIB.push({
  id: 'dumbbell-hip-thrust', name: 'Dumbbell Hip Thrust', group: 'Glutes', secondaryGroups: ['Hamstrings'],
  equipment: 'Dumbbell & Flat Bench', difficulty: 'Beginner', type: 'Compound', location: 'Both', category: 'Bridge',
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'quads', 'abs'] },
  start: 'Sit on the floor with your upper back against the side of a bench, a dumbbell resting on your hip crease held with both hands, feet flat and about hip-width, knees bent.',
  steps: [
    'Brace your abs, tuck your chin slightly and drive through your heels to lift your hips.',
    'Raise until your torso is parallel to the floor with the shins vertical and the knees over the ankles.',
    'Squeeze the glutes hard for a second at the top without arching the lower back.',
    'Lower your hips until they almost touch the floor, then drive back up.',
  ],
  technique: [
    'Keep your ribs down and your pelvis tucked slightly under so that the glutes, not the lower back, finish the rep.',
    'Place your feet so the shins are vertical at the top; too close shifts the work to the quads, too far to the hamstrings.',
    'Hold the dumbbell steady across the hip crease; a folded towel or mat makes it comfortable.',
  ],
  breathing: 'Inhale at the bottom, exhale as you thrust upward, and hold the brace at the top.',
  mistakes: [
    'Hyperextending the lower back at the top instead of finishing with the glutes.',
    'Pushing through the toes so the heels lift.',
    'Letting the dumbbell roll toward the stomach.',
  ],
  safety: ['Make sure the bench cannot slide; brace it against a wall or a rack.', 'Roll the dumbbell into place by lying back with it on your lap rather than lifting it overhead.'],
  sets: 3, reps: '10-15', rest: 75,
  related: ['barbell-hip-thrust', 'single-leg-hip-thrust', 'glute-bridge', 'smith-machine-hip-thrust'],
  views: renderViews([
    bridge({ label: 'Hips Down', phase: 'Setup', shy: 48, p: -54, shz: -58, ankleZ: 40, headAlpha: 175, tool: 'dumbbell', scene: () => benchAt(-58) }),
    bridge({ label: 'Halfway', phase: 'Concentric', shy: 48, p: -75, shz: -58, ankleZ: 40, headAlpha: 175, tool: 'dumbbell', scene: () => benchAt(-58) }),
    bridge({ label: 'Hips Locked Out', phase: 'Pause', shy: 48, p: -93, shz: -58, ankleZ: 40, headAlpha: 175, tool: 'dumbbell', scene: () => benchAt(-58) }),
  ], { frontTilt: 0.5, sideShift: 6 }),
});

const hipThrustSolo = (label: string, phase: Ph, p: number): Frame =>
  bridge({ label, phase, shy: 48, p, shz: -58, ankleZ: 40, headAlpha: 175, tool: 'chest', free: { side: -1, a: 15 }, scene: () => benchAt(-58) });
LIB.push({
  id: 'single-leg-hip-thrust', name: 'Single-Leg Hip Thrust', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Abs & Core'],
  equipment: 'Bodyweight & Flat Bench', difficulty: 'Intermediate', type: 'Compound', location: 'Both', category: 'Bridge',
  aliases: ['One-Leg Hip Thrust'],
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'quads', 'obliques'] },
  start: 'Sit against a bench with your upper back on its edge, one foot flat on the floor, the other leg extended straight in front of you, arms crossed on your chest.',
  steps: [
    'Tuck the chin and drive through the heel of the working foot to lift your hips.',
    'Keep the free leg straight and in line with your torso as the hips rise until the body forms a flat table.',
    'Squeeze the glute at the top with the hips level, not rotated.',
    'Lower under control until your hips nearly touch the floor, and repeat before switching.',
  ],
  technique: [
    'Keep both hip bones level; if the free hip drops, reduce the range or add support.',
    'The shin of the working leg should be near vertical at the top.',
    'Press mainly through the heel and the middle of the foot.',
  ],
  breathing: 'Inhale as you lower, exhale as you drive up.',
  mistakes: [
    'Rotating the pelvis toward the free leg.',
    'Over-arching the back at the top.',
    'Pushing off the free foot or bench with the other leg.',
  ],
  safety: ['Check that the bench is stable before shifting your weight onto one leg.', 'Progress to the one-leg version only when you can do twenty clean two-leg reps.'],
  sets: 3, reps: '8-12 per side', rest: 60,
  related: ['dumbbell-hip-thrust', 'barbell-hip-thrust', 'single-leg-glute-bridge', 'glute-bridge'],
  views: renderViews([
    hipThrustSolo('Hips Down', 'Setup', -54),
    hipThrustSolo('Halfway', 'Concentric', -75),
    hipThrustSolo('Hips Locked Out', 'Pause', -93),
  ], { frontTilt: 0.5, sideShift: 6 }),
});

const smithBench = (): SceneSeg[] => [
  ...benchAt(-58), seg([-58, 0, 3], [-58, 130, 3], 5), seg([58, 0, 3], [58, 130, 3], 5),
];
const smithThrust = (label: string, phase: Ph, hipY: number): Frame =>
  bridge({ label, phase, shy: 48, hipY, hipZ: 0, ankleZ: 40, headAlpha: 175, tool: 'barbell', barZ: 3, scene: smithBench });
LIB.push({
  id: 'smith-machine-hip-thrust', name: 'Smith Machine Hip Thrust', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Quadriceps'],
  equipment: 'Smith Machine & Flat Bench', difficulty: 'Beginner', type: 'Compound', location: 'Gym', category: 'Bridge',
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'quads'] },
  start: 'Position a bench across the Smith machine so the bar tracks over your hips. Sit with your upper back on the bench, roll a padded bar over your hip crease and plant your feet hip-width.',
  steps: [
    'Rotate the hooks to unrack the bar and brace the abs.',
    'Drive through the heels to lift the hips straight up, the bar travelling in a vertical line.',
    'Pause at the top with the shins vertical and a straight line from shoulders to knees.',
    'Lower the hips until the plates nearly touch the stops, and repeat.',
  ],
  technique: [
    'Because the path is fixed, set your feet so that the knees are at about 90 degrees at the top rather than reaching for the bar.',
    'Keep your chin tucked and your eyes forward over the knees.',
    'Use a thick pad on the bar for comfort.',
  ],
  breathing: 'Exhale as you thrust, inhale on the way down.',
  mistakes: [
    'Setting the bench so far from the bar that the bar bites into the stomach.',
    'Letting the knees collapse inward on the drive.',
    'Overextending the back at the top.',
  ],
  safety: ['Set the safety stops just below the lowest bar position before loading the bar.', 'Rotate the bar to lock it off whenever you need to bail.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['barbell-hip-thrust', 'dumbbell-hip-thrust', 'barbell-glute-bridge', 'glute-bridge'],
  views: renderViews([
    smithThrust('Hips Down', 'Setup', 14),
    smithThrust('Halfway', 'Concentric', 32),
    smithThrust('Hips Locked Out', 'Pause', 50),
  ], { frontTilt: 0.5, sideShift: 6 }),
});

const floorBridge = (label: string, phase: Ph, hipY: number, extra: Partial<BrO> = {}): Frame =>
  bridge({ label, phase, shy: 12, hipY, hipZ: 0, ankleZ: 50, headAlpha: 172, tool: 'floor', scene: noScene, ...extra });
LIB.push({
  id: 'glute-bridge', name: 'Glute Bridge', group: 'Glutes', secondaryGroups: ['Hamstrings'],
  equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Compound', location: 'Home', category: 'Bridge',
  aliases: ['Hip Bridge', 'Floor Bridge'],
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'abs', 'lower_back'] },
  start: 'Lie on your back with knees bent, feet flat on the floor hip-width and about a foot from your glutes, arms resting by your sides, palms down.',
  steps: [
    'Brace your abs and press through your heels.',
    'Lift your hips until your body forms a straight line from the shoulders to the knees.',
    'Squeeze your glutes tightly for a second at the top.',
    'Lower your hips slowly toward the floor without resting, then repeat.',
  ],
  technique: [
    'Think "tuck the tailbone" as you rise so the glutes do the extension rather than the lower back.',
    'Keep your knees pointing over your toes, not caving in.',
    'Keep your neck relaxed with your chin slightly tucked.',
  ],
  breathing: 'Exhale as you lift, inhale as you lower.',
  mistakes: [
    'Pushing the hips so high that the ribs flare and the lower back arches.',
    'Letting the heels lift off the floor.',
    'Rushing the reps and bouncing the hips off the floor.',
  ],
  safety: ['Stop if you feel it in your lower back and shorten the range.', 'Keep your feet planted; slide them closer if your hamstrings cramp.'],
  sets: 3, reps: '12-20', rest: 60,
  related: ['single-leg-glute-bridge', 'barbell-glute-bridge', 'frog-pump', 'barbell-hip-thrust'],
  views: renderViews([floorBridge('Hips Down', 'Setup', 10), floorBridge('Hips Lifted', 'Pause', 38)], { frontTilt: 0.5, sideShift: 6 }),
});

LIB.push({
  id: 'single-leg-glute-bridge', name: 'Single-Leg Glute Bridge', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Abs & Core'],
  equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Compound', location: 'Home', category: 'Bridge',
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'obliques', 'abs'] },
  start: 'Lie on your back with one foot flat on the floor close to your glutes, the other leg raised straight out in line with your thigh, arms by your sides.',
  steps: [
    'Brace your abs and press through the heel of the grounded foot.',
    'Lift the hips until your body forms a straight line from shoulders to the knee of the working leg, keeping the raised leg straight.',
    'Pause and squeeze the working-side glute without letting the pelvis tilt.',
    'Lower slowly, tap the floor lightly, and repeat before switching.',
  ],
  technique: [
    'Keep the hips square; imagine balancing a glass of water on each hip bone.',
    'Drive through the whole foot and keep the knee pointing straight ahead.',
    'Keep the raised leg locked and in line so it acts as a counterweight.',
  ],
  breathing: 'Exhale on the way up, inhale on the way down.',
  mistakes: [
    'Dropping one hip as you lift.',
    'Overarching to get the hips higher.',
    'Letting the working knee collapse inward.',
  ],
  safety: ['Perform on a non-slip surface.', 'If your hamstring cramps, move your foot slightly closer to your hips.'],
  sets: 3, reps: '10-15 per side', rest: 60,
  related: ['glute-bridge', 'single-leg-hip-thrust', 'barbell-glute-bridge', 'single-leg-romanian-deadlift'],
  views: renderViews([
    floorBridge('Hips Down', 'Setup', 10, { free: { side: -1, a: 28 } }),
    floorBridge('Hips Lifted', 'Pause', 38, { free: { side: -1, a: 28 } }),
  ], { frontTilt: 0.5, sideShift: 6 }),
});

const barBridge = (label: string, phase: Ph, hipY: number): Frame =>
  bridge({ label, phase, shy: 12, hipY, hipZ: 0, ankleZ: 50, headAlpha: 172, tool: 'barbell', scene: noScene });
LIB.push({
  id: 'barbell-glute-bridge', name: 'Barbell Glute Bridge', group: 'Glutes', secondaryGroups: ['Hamstrings'],
  equipment: 'Barbell', difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Bridge',
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'quads', 'abs'] },
  start: 'Sit on the floor with a padded barbell rolled over your hips, then lie back so your upper back and head are on the floor, feet hip-width and knees bent.',
  steps: [
    'Hold the bar steady with both hands and brace your trunk.',
    'Drive through your heels and lift the hips until your thighs are in line with your torso.',
    'Squeeze the glutes at the top with the shins close to vertical.',
    'Lower the hips under control until the plates just touch the floor.',
  ],
  technique: [
    'The range is shorter than a bench hip thrust, which lets you handle heavy loads with less setup.',
    'Keep your chin tucked and eyes on the ceiling.',
    'Wrap the bar in a pad or towel to protect the hip bones.',
  ],
  breathing: 'Exhale on the lift and keep your abs braced at the top.',
  mistakes: [
    'Overarching the lower back to add range.',
    'Pushing the hips up unevenly, with one side lagging.',
    'Placing the bar on the stomach instead of the hip crease.',
  ],
  safety: ['Use bumper plates or small plates so that the bar rolls less; roll it over your thighs rather than lifting it.', 'Bail by rolling the bar down your thighs and towards your feet.'],
  sets: 3, reps: '8-12', rest: 90,
  related: ['barbell-hip-thrust', 'glute-bridge', 'smith-machine-hip-thrust', 'dumbbell-hip-thrust'],
  views: renderViews([barBridge('Hips Down', 'Setup', 10), barBridge('Hips Lifted', 'Pause', 38)], { frontTilt: 0.5, sideShift: 6 }),
});

const frogFrame = (label: string, phase: Ph, hipY: number): Frame =>
  bridge({ label, phase, shy: 12, hipY, hipZ: 0, ankleZ: 30, feetX: 4, pole: (s) => [s * 3, 0.2, 0.5], headAlpha: 172, tool: 'floor', scene: noScene });
LIB.push({
  id: 'frog-pump', name: 'Frog Pump', group: 'Glutes', secondaryGroups: ['Hamstrings'],
  equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Bridge',
  aliases: ['Frog Glute Bridge'],
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'abs'] },
  start: 'Lie on your back, press the soles of your feet together and let your knees fall wide in a diamond shape, heels about a foot from your glutes, arms at your sides.',
  steps: [
    'Brace your abs and press the outer edges of your feet together.',
    'Thrust your hips straight up with a short, strong motion until the hips are fully extended.',
    'Squeeze the glutes for a second at the top while keeping the knees open.',
    'Lower just short of the floor and pump out reps with minimal rest.',
  ],
  technique: [
    'The turned-out hip position biases the glutes and shortens the range, so work with high reps and a hard squeeze.',
    'Keep the knees pressing outward the entire time.',
    'Stop the rise when the hips are level with the torso; avoid arching.',
  ],
  breathing: 'Exhale on each thrust, take quick breaths between reps while holding your brace.',
  mistakes: [
    'Letting the knees drift together and the feet slide apart.',
    'Raising the hips by arching the lower back.',
    'Using too much momentum on high-rep sets.',
  ],
  safety: ['Stop if you feel any pinch in the hips and narrow your knee position.', 'Do not force the knees wider than is comfortable for your hips.'],
  sets: 3, reps: '20-30', rest: 45,
  related: ['glute-bridge', 'single-leg-glute-bridge', 'barbell-glute-bridge', 'donkey-kick'],
  views: renderViews([frogFrame('Hips Down', 'Setup', 12), frogFrame('Hips Up', 'Pause', 36)], { frontTilt: 0.5, sideShift: 22 }),
});

function kickback(label: string, phase: Ph, a1: number, a2: number): Frame {
  const hip: V3 = [0, 82, -6];
  const p = 38;
  const W = pleg(hip, -1, a1, a2, -12, 0.1);
  return {
    label, phase, hip, pitch: p, neck: 14,
    legR: { ankle: [12, ANKLE_H, 0], pole: [0.1, 0, 1] }, legL: W.spec,
    armL: { wrist: [-12, 100, 52] }, armR: { wrist: [12, 100, 52] },
    scene: [
      seg([0, 0, 58], [0, 150, 58], 6), seg([0, 10, 58], [0, 10, 66], 8), xbar(100, 54, 16, 5),
      cable([0, 10, 62], W.ankle), seg([W.ankle[0] - 5, W.ankle[1], W.ankle[2]], [W.ankle[0] + 5, W.ankle[1], W.ankle[2]], 6),
    ],
  };
}
LIB.push({
  id: 'cable-glute-kickback', name: 'Cable Glute Kickback', group: 'Glutes', secondaryGroups: ['Hamstrings'],
  equipment: 'Cable', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Kickback',
  aliases: ['Cable Kickback', 'Standing Cable Glute Kickback'],
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'lower_back'] },
  start: 'Attach an ankle cuff to a low pulley and strap it to one ankle. Face the machine, hold the frame and hinge forward slightly with a soft knee in the standing leg and the working foot just under your hips.',
  steps: [
    'Brace your abs and keep your torso hinged at a fixed angle.',
    'Drive the working leg straight back and slightly up, leading with the heel, until the hip is fully extended.',
    'Squeeze the glute for a count at the end without twisting the hips.',
    'Return the foot forward under control, keeping tension on the cable.',
  ],
  technique: [
    'The movement comes from the hip; keep the knee only slightly bent and do not swing from the lower back.',
    'Keep the hips square to the machine and the standing knee slightly soft.',
    'Stop the kick when the pelvis would begin to tilt or the lower back arch.',
  ],
  breathing: 'Exhale as you kick back, inhale as the leg returns.',
  mistakes: [
    'Arching the lower back to raise the leg higher.',
    'Letting the torso swing forward and back.',
    'Resting the weight stack between reps.',
  ],
  safety: ['Check the cuff is fastened snugly to the ankle.', 'Hold the frame firmly and use a moderate weight you can control.'],
  sets: 3, reps: '12-15 per side', rest: 60,
  related: ['donkey-kick', 'cable-pull-through', 'barbell-hip-thrust', 'glute-bridge'],
  views: renderViews([
    kickback('Leg Under Hips', 'Setup', -78, -100),
    kickback('Halfway', 'Concentric', -102, -112),
    kickback('Hip Extended', 'Pause', -125, -125),
  ], { frontTilt: 0.15, sideShift: -4 }),
});

function donkey(label: string, phase: Ph, a1: number, a2: number): Frame {
  const hip: V3 = [0, 50, 0];
  const p = 80;
  const S2 = pleg(hip, -1, -90, 180, -12, 0.05);
  const W = pleg(hip, 1, a1, a2, 12, 0.05);
  const sz = 58 * S(p);
  return {
    label, phase, hip, pitch: p, neck: 0, legL: S2.spec, legR: W.spec,
    armL: { wrist: [-18, 3, sz + 2] }, armR: { wrist: [18, 3, sz + 2] },
    scene: [zbar(1, -56, 74, 4)],
  };
}
LIB.push({
  id: 'donkey-kick', name: 'Donkey Kick', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Abs & Core'],
  equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Kickback',
  aliases: ['Quadruped Hip Extension'],
  muscles: { primary: ['glutes'], secondary: ['hamstrings', 'abs', 'lower_back'] },
  start: 'Start on all fours with hands under shoulders and knees under hips, back flat and abs braced.',
  steps: [
    'Keeping the knee bent at 90 degrees, drive one foot up toward the ceiling, pressing the sole of the foot flat.',
    'Raise the thigh until it is level with your back, or slightly above, without arching.',
    'Squeeze the glute at the top for a second.',
    'Lower the knee back to just short of the floor and repeat before switching sides.',
  ],
  technique: [
    'Keep your hips and shoulders square and the back flat like a tabletop.',
    'Raise the leg only as far as the hip can go before the lower back starts to move.',
    'Press through the heel and keep the foot flexed to feel the glute rather than the calf.',
  ],
  breathing: 'Exhale as you kick, inhale as you lower the knee.',
  mistakes: [
    'Swinging the leg so high that the lower back arches.',
    'Rotating the hips open to the side.',
    'Allowing the supporting shoulder to sink.',
  ],
  safety: ['Use a mat to protect the knees and wrists.', 'Slow down if you feel any lower-back pinching and shorten the range.'],
  sets: 3, reps: '12-20 per side', rest: 45,
  related: ['cable-glute-kickback', 'frog-pump', 'glute-bridge', 'single-leg-glute-bridge'],
  views: renderViews([
    donkey('Knee Under Hip', 'Setup', -90, 180),
    donkey('Halfway', 'Concentric', -135, 135),
    donkey('Thigh Level With Back', 'Pause', 175, 85),
  ], { frontTilt: 0.45, sideShift: -10 }),
});

function revHyper(label: string, phase: Ph, a: number, neck: number): Frame {
  const hip: V3 = [0, 82, 0];
  const ank: V3 = [0, 82 + 82 * S(a), 82 * C(a)];
  return {
    label, phase, hip, pitch: 90, neck,
    legL: { ankle: [-10, ank[1], ank[2]], pole: [-0.1, 0.3, 0.4] }, legR: { ankle: [10, ank[1], ank[2]], pole: [0.1, 0.3, 0.4] },
    armL: { wrist: [-16, 50, 66] }, armR: { wrist: [16, 50, 66] },
    scene: [
      zbar(68, 2, 92, 12), xbar(68, 40, 22, 12), seg([0, 0, 48], [0, 62, 48], 8), seg([0, 2, 8], [0, 2, 86], 5),
      seg([0, 62, 6], [0, ank[1] + 4, ank[2] - 4 * S(a) ], 5), xbar(ank[1] + 3, ank[2], 14, 7),
      xbar(48, 66, 18, 5),
    ],
  };
}
LIB.push({
  id: 'reverse-hyperextension', name: 'Reverse Hyperextension', group: 'Glutes', secondaryGroups: ['Hamstrings', 'Back'],
  equipment: 'Machine', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Hinge',
  aliases: ['Reverse Hyper'],
  muscles: { primary: ['glutes', 'hamstrings'], secondary: ['lower_back'] },
  start: 'Lie face down on the machine pad with your hips at the edge, hands gripping the handles, and your ankles secured in the pendulum strap so your legs hang straight down.',
  steps: [
    'Brace your trunk and squeeze the glutes.',
    'Swing your straight legs back and up until they are in line with your torso.',
    'Pause and squeeze the glutes at the top without arching the back.',
    'Lower your legs under control, letting them swing to hang under the pad, and repeat.',
  ],
  technique: [
    'Lead the motion with the glutes and keep the legs straight but not locked.',
    'Stop at body-line height; going higher swaps glute work for lower-back extension.',
    'Control the downswing so that the momentum does not stretch the lower back.',
  ],
  breathing: 'Exhale as the legs rise, inhale as they lower.',
  mistakes: [
    'Using a violent swing so the weight does the work.',
    'Raising the legs well above the torso and arching.',
    'Letting the chest lift off the pad.',
  ],
  safety: ['Keep a firm grip on the handles.', 'Start light and treat the swing as a controlled raise; avoid long hard stretches at the bottom.'],
  sets: 3, reps: '12-15', rest: 75,
  related: ['good-morning', 'glute-ham-raise', 'cable-glute-kickback', 'barbell-hip-thrust'],
  views: renderViews([
    revHyper('Legs Hanging', 'Setup', -85, 12),
    revHyper('Halfway', 'Concentric', -125, 12),
    revHyper('Legs In Line', 'Pause', -182, 12),
  ], { frontTilt: 0.3, sideShift: 0 }),
});

// ================================================================ CALVES
const toeBlock = (top: number, z0: number, z1: number, half: number): SceneSeg[] => [
  zbar(top / 2, z0, z1, top), xbar(top / 2, (z0 + z1) / 2, half, top),
];

function singleCalf(label: string, phase: Ph, ay: number): Frame {
  const hy = ay + 82;
  const hip: V3 = [0, hy, 0];
  const free = pleg(hip, -1, -95, -150, -12, 0.05);
  return {
    label, phase, hip, pitch: 0, neck: 0,
    legR: { ankle: [12, ay, 0], pole: [0.1, 0, 1] }, legL: free.spec,
    armR: { wrist: [32, 112, 26] }, armL: { flex: 5, abd: 10 },
    scene: [...toeBlock(12, 8, 44, 24), seg([34, 0, 26], [34, 150, 26], 6)],
  };
}
LIB.push({
  id: 'single-leg-calf-raise', name: 'Single-Leg Calf Raise', group: 'Calves', secondaryGroups: [],
  equipment: 'Bodyweight & Step', difficulty: 'Beginner', type: 'Isolation', location: 'Home', category: 'Calf Raise',
  aliases: ['Single-Leg Standing Calf Raise', 'One-Leg Calf Raise'],
  muscles: { primary: ['calves'], secondary: ['glutes', 'abs'] },
  start: 'Stand on the edge of a step on the ball of one foot with the heel hanging off, the other foot hooked behind your ankle, and a hand lightly on a rail or wall for balance.',
  steps: [
    'Lower your heel as far as comfortable below the step to stretch the calf.',
    'Press through the big toe and ball of the foot and rise as high as you can onto your toes.',
    'Pause and squeeze the calf at the top for a count.',
    'Lower slowly over three seconds to the full stretch, and repeat before switching legs.',
  ],
  technique: [
    'Keep the knee straight but unlocked, and keep the ankle from rolling outward.',
    'Use the full range: a deep stretch at the bottom and a full rise onto the toes at the top.',
    'Use the hand only for balance, not to pull yourself up.',
  ],
  breathing: 'Breathe out as you rise, in as you lower.',
  mistakes: [
    'Bouncing out of the bottom instead of pausing in the stretch.',
    'Rolling the ankle outward to the little toe side.',
    'Cutting the range short at the top or bottom.',
  ],
  safety: ['Hold a stable support and use a step that does not slide.', 'Increase reps gradually; calves and Achilles tendons adapt slowly.'],
  sets: 3, reps: '10-20 per side', rest: 45,
  related: ['standing-calf-raise', 'smith-machine-calf-raise', 'seated-dumbbell-calf-raise', 'donkey-calf-raise'],
  views: renderViews([singleCalf('Heel Dropped', 'Setup', 10), singleCalf('Full Rise', 'Pause', 25)], { frontTilt: 0, sideShift: -10 }),
});

function smithCalf(label: string, phase: Ph, ay: number): Frame {
  const hy = ay + 82.5;
  const bar: V3 = [0, hy + 62, -6];
  return {
    label, phase, hip: [0, hy, 0], pitch: 0,
    legL: { ankle: [-12, ay, 0], pole: [-0.1, 0, 1] }, legR: { ankle: [12, ay, 0], pole: [0.1, 0, 1] },
    armL: { wrist: [-26, bar[1], bar[2]], pole: [-0.3, -1, -0.3] }, armR: { wrist: [26, bar[1], bar[2]], pole: [0.3, -1, -0.3] },
    prop: 'barbell',
    scene: [...toeBlock(12, 8, 44, 24), seg([-58, 0, -6], [-58, 185, -6], 5), seg([58, 0, -6], [58, 185, -6], 5)],
  };
}
LIB.push({
  id: 'smith-machine-calf-raise', name: 'Smith Machine Calf Raise', group: 'Calves', secondaryGroups: [],
  equipment: 'Smith Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Calf Raise',
  muscles: { primary: ['calves'], secondary: ['quads', 'lower_back', 'traps'] },
  start: 'Place a low step or plate under the Smith bar. Set the bar on your upper traps, unrack it and stand with the balls of your feet on the step, heels hanging off, legs straight.',
  steps: [
    'Brace your trunk and lower your heels below the step until the calves are fully stretched.',
    'Rise as high as possible onto the balls of your feet, driving through the big toe.',
    'Squeeze and hold the top position for a second.',
    'Lower slowly to a deep stretch and repeat.',
  ],
  technique: [
    'The fixed bar path removes balance demands so you can load the calves heavily, but keep your body vertical under the bar.',
    'Keep your knees straight, and keep your ribs stacked over your pelvis.',
    'Move only at the ankle; do not bounce through the knees.',
  ],
  breathing: 'Exhale as you rise, inhale as you lower, and keep your torso braced.',
  mistakes: [
    'Bouncing the weight with the knees.',
    'Placing the feet so far forward that the bar drags on the shoulders.',
    'Limiting the range at the top.',
  ],
  safety: ['Set the Smith machine safety stops at a height you can reach when you are on your toes.', 'Rotate the bar to lock it off after the last rep.'],
  sets: 4, reps: '10-15', rest: 60,
  related: ['standing-calf-raise', 'single-leg-calf-raise', 'leg-press-calf-raise', 'donkey-calf-raise'],
  views: renderViews([smithCalf('Heels Down', 'Setup', 10), smithCalf('Full Rise', 'Pause', 24)], { frontTilt: 0, sideShift: -4 }),
});

function donkeyCalf(label: string, phase: Ph, ay: number): Frame {
  const hy = ay + 82;
  const pad: V3 = [0, hy + 11, -4];
  return {
    label, phase, hip: [0, hy, 0], pitch: 84, neck: 18,
    legL: { ankle: [-12, ay, 0], pole: [-0.1, 0, 1] }, legR: { ankle: [12, ay, 0], pole: [0.1, 0, 1] },
    armL: { wrist: [-16, 46, 66] }, armR: { wrist: [16, 46, 66] },
    scene: [
      ...toeBlock(12, 8, 44, 24),
      xbar(40, 64, 28, 12), seg([-24, 0, 64], [-24, 34, 64], 6), seg([24, 0, 64], [24, 34, 64], 6),
      xbar(pad[1], pad[2], 18, 14), seg([0, 175, -44], [0, pad[1], pad[2]], 6), seg([0, 0, -44], [0, 175, -44], 7),
    ],
  };
}
LIB.push({
  id: 'donkey-calf-raise', name: 'Donkey Calf Raise', group: 'Calves', secondaryGroups: [],
  equipment: 'Machine', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Calf Raise',
  muscles: { primary: ['calves'], secondary: ['hamstrings', 'lower_back'] },
  start: 'Stand with the balls of your feet on the platform, hinge forward at the hips with a flat back and hands on the support, and set the loaded pad snugly across your lower back and hips.',
  steps: [
    'Straighten your knees and lower the heels below the platform to stretch the calves.',
    'Drive up onto the balls of your feet as high as you can.',
    'Hold the contraction for a count at the top.',
    'Lower slowly to a full stretch and repeat.',
  ],
  technique: [
    'The hinged torso keeps the hip flexed, which pre-stretches the gastrocnemius so the stretch at the bottom is very deep.',
    'Keep a flat back and braced core to carry the load across the hips.',
    'Move through the full ankle range and avoid bending the knees.',
  ],
  breathing: 'Exhale as you rise, inhale as you lower.',
  mistakes: [
    'Rounding the back under the load.',
    'Bouncing at the bottom to cheat the stretch.',
    'Bending the knees to get extra height.',
  ],
  safety: ['Start with a light pad weight; the lower back carries the load statically.', 'Make sure the pad is secured before you take the weight.'],
  sets: 3, reps: '12-20', rest: 60,
  related: ['standing-calf-raise', 'seated-calf-raise', 'smith-machine-calf-raise', 'single-leg-calf-raise'],
  views: renderViews([donkeyCalf('Heels Down', 'Setup', 10), donkeyCalf('Full Rise', 'Pause', 24)], { frontTilt: 0.3, sideShift: -6 }),
});

function seatedCalf(label: string, phase: Ph, tilt: number, machine: boolean): Frame {
  const hip: V3 = [0, 50, 0];
  const L = pleg(hip, -1, tilt, -90, -13, 0.1);
  const R = pleg(hip, 1, tilt, -90, 13, 0.1);
  const base: Frame = {
    label, phase, hip, pitch: 0, legL: L.spec, legR: R.spec,
    scene: [zbar(38, -16, 22, 10), xbar(38, 4, 18, 10), seg([0, 0, 4], [0, 33, 4], 6), ...toeBlock(6, 38, 68, 22)],
  };
  const k = R.knee;
  if (machine) {
    const pad: V3 = [0, k[1] + 9 * C(tilt) - 4 * S(tilt), k[2] - 9 * S(tilt) - 6];
    base.scene!.push(seg([0, 42, -13], [0, 112, -13], 12), xbar(pad[1], pad[2], 15, 11), seg([0, 100, 30], [0, pad[1], pad[2]], 6), seg([0, 100, 30], [0, 100, -13], 6));
    base.armL = { wrist: [-18, 62, 16] }; base.armR = { wrist: [18, 62, 16] };
  } else {
    const w: V3 = [0, k[1] * 0.8 + 50 * 0.2 + 9, 32];
    base.armL = { wrist: [-12, w[1], w[2]] }; base.armR = { wrist: [12, w[1], w[2]] }; base.prop = 'dumbbell';
  }
  return base;
}
LIB.push({
  id: 'seated-calf-raise', name: 'Seated Calf Raise', group: 'Calves', secondaryGroups: [],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Calf Raise',
  muscles: { primary: ['calves'], secondary: [] },
  start: 'Sit on the machine with the balls of your feet on the platform, heels hanging off, and the knee pad set snugly over your lower thighs just above the knees. Release the safety bar.',
  steps: [
    'Lower your heels as far as possible to stretch the calves.',
    'Press through the balls of your feet and lift your heels as high as you can.',
    'Hold the top for a second, squeezing the muscle.',
    'Lower slowly to a full stretch and repeat.',
  ],
  technique: [
    'With the knees bent about 90 degrees, the soleus, the deep calf muscle, does most of the work because the gastrocnemius is slack.',
    'Keep your feet pointing straight, or slightly turned if comfortable, and press through the big toe.',
    'Use a smooth tempo; avoid bouncing out of the bottom.',
  ],
  breathing: 'Exhale as you lift, inhale as you lower.',
  mistakes: [
    'Using small half-reps at the top.',
    'Bouncing the weight off the stretch.',
    'Rolling to the outside of the feet.',
  ],
  safety: ['Always release the safety latch before the first rep and re-engage it after the last.', 'Use a weight you can control without pushing through your arms.'],
  sets: 4, reps: '12-20', rest: 60,
  related: ['standing-calf-raise', 'seated-dumbbell-calf-raise', 'leg-press-calf-raise', 'donkey-calf-raise'],
  views: renderViews([seatedCalf('Heels Down', 'Setup', 0, true), seatedCalf('Full Rise', 'Pause', 19.5, true)], { frontTilt: 0.3, sideShift: -30 }),
});
LIB.push({
  id: 'seated-dumbbell-calf-raise', name: 'Seated Dumbbell Calf Raise', group: 'Calves', secondaryGroups: [],
  equipment: 'Dumbbell & Flat Bench', difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Calf Raise',
  muscles: { primary: ['calves'], secondary: ['forearms'] },
  start: 'Sit on a bench with your toes on a plate or low block, knees at about 90 degrees, and a heavy dumbbell on each thigh just above the knee, held with both hands.',
  steps: [
    'Lower your heels below the toes to stretch the calves.',
    'Raise your heels as high as possible, pushing the dumbbells up with your thighs.',
    'Squeeze at the top for a second.',
    'Lower slowly to the deepest stretch and repeat.',
  ],
  technique: [
    'Keep the weights balanced over the knees and your torso upright.',
    'Pause at the top and the bottom to remove momentum.',
    'Use a thick pad or towel under the weight if it digs into the thighs.',
  ],
  breathing: 'Exhale on the rise, inhale on the descent.',
  mistakes: [
    'Using heavy weights with only a tiny range of motion.',
    'Letting the dumbbells roll toward the hip.',
    'Rocking the torso to bounce the weight.',
  ],
  safety: ['Hold the dumbbells with both hands so they cannot slide off your thighs.', 'Use a non-slip surface under your feet.'],
  sets: 3, reps: '15-20', rest: 45,
  related: ['seated-calf-raise', 'standing-calf-raise', 'single-leg-calf-raise', 'smith-machine-calf-raise'],
  views: renderViews([seatedCalf('Heels Down', 'Setup', 0, false), seatedCalf('Full Rise', 'Pause', 19.5, false)], { frontTilt: 0.3, sideShift: -30 }),
});

function pressCalf(label: string, phase: Ph, len: number, off: number): Frame {
  const hip: V3 = [0, 26, 0];
  const p = -50;
  const th = 45;
  const mk = (s: -1 | 1): LegSpec => ({ ankle: [s * 14, 26 + len * S(th), len * C(th)], pole: [s * 0.1, 0.7, -0.7] });
  const ank: V3 = [0, 26 + len * S(th), len * C(th)];
  const c: V3 = [0, ank[1] + off * S(th), ank[2] + off * C(th)];
  const bot: V3 = [0, c[1] - 30 * C(th), c[2] + 30 * S(th)];
  const top: V3 = [0, c[1] + 30 * C(th), c[2] - 30 * S(th)];
  const t = (bot[1] - 4) / S(th);
  const rail: V3 = [0, bot[1] - t * S(th), bot[2] - t * C(th)];
  const fwd: V3 = [0, -S(p), C(p)];
  const up: V3 = [0, C(p), S(p)];
  const b0: V3 = [0, hip[1] - 4 * up[1] - 13 * fwd[1], hip[2] - 4 * up[2] - 13 * fwd[2]];
  const b1: V3 = [0, hip[1] + 78 * up[1] - 13 * fwd[1], hip[2] + 78 * up[2] - 13 * fwd[2]];
  return {
    label, phase, hip, pitch: p, neck: 0, legL: mk(-1), legR: mk(1),
    armL: { wrist: [-22, 34, 12] }, armR: { wrist: [22, 34, 12] },
    scene: [
      seg(b0, b1, 13), zbar(16, -10, 16, 8), xbar(16, 3, 18, 8),
      seg(bot, top, 6), xbar(c[1], c[2], 26, 6), seg(rail, bot, 5), xbar(40, -4, 16, 5),
    ],
  };
}
LIB.push({
  id: 'leg-press-calf-raise', name: 'Leg Press Calf Raise', group: 'Calves', secondaryGroups: ['Quadriceps'],
  equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Calf Raise',
  muscles: { primary: ['calves'], secondary: ['quads'] },
  start: 'Sit in the leg press, place only the balls of your feet on the lower edge of the platform with heels hanging off, and extend your legs until they are straight but not locked. Release the safety handles.',
  steps: [
    'Let the platform come back by flexing the ankles until your calves are fully stretched, with knees kept still.',
    'Press the balls of your feet into the plate and push your toes forward as far as possible.',
    'Squeeze for a second at full extension.',
    'Return slowly to the deep stretch and repeat.',
  ],
  technique: [
    'Keep the knees unlocked and still; the ankle is the only joint that moves.',
    'Keep your hips and back pressed into the pad.',
    'Press through the big toe side of the foot and keep the toes pointed forward.',
  ],
  breathing: 'Exhale as you press out, inhale as you let the plate return.',
  mistakes: [
    'Bending the knees to push the platform.',
    'Locking the knees hard at the top.',
    'Letting the platform crash back and bounce.',
  ],
  safety: ['Set the safety stops so they catch the sled if your legs fail.', 'Do not let the knees bend or lock out under a heavy load.'],
  sets: 4, reps: '12-20', rest: 60,
  related: ['standing-calf-raise', 'seated-calf-raise', 'smith-machine-calf-raise', 'donkey-calf-raise'],
  views: renderViews([pressCalf('Heels Dropped', 'Setup', 82, 2), pressCalf('Toes Pushed', 'Pause', 83.6, 15)], { frontTilt: 0.45, sideShift: -30 }),
});

if (warn.length) console.warn('posterior warnings:\n' + warn.join('\n'));
export default LIB;
