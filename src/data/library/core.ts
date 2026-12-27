import type { LibraryExercise } from './builder.ts';
import { renderViews, bodyFrame, seg, cable, ANKLE_H, feet, type Frame, type V3, type LegSpec, type ArmSpec, type SceneSeg } from '../rig/rig.ts';

/* ---------- tiny vector helpers ---------- */
type Side = -1 | 1;
const A = (...vs: V3[]): V3 => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]] as V3, [0, 0, 0] as V3);
const M = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const rad = (d: number) => (d * Math.PI) / 180;
type BF = ReturnType<typeof bodyFrame>;
type Arms = { armL?: ArmSpec; armR?: ArmSpec };

const LIME = '#B7F36B';
const STEEL = '#929B94';
/** Head centre from a body frame (neck + 17 along the spine). */
const headPt = (b: BF): V3 => A(b.neck, M(b.up, 17));
/** Both hands cupped behind/beside the head, elbows flared wide. */
const handsBehindHead = (b: BF, spread = 10): Arms => {
  const h = headPt(b);
  const one = (s: Side): ArmSpec => ({ wrist: A(h, M(b.lat, s * spread), M(b.fwd, -3)), pole: A(M(b.lat, s), M(b.fwd, 0.35)) });
  return { armL: one(-1), armR: one(1) };
};
/** Arms crossed over the chest. */
const handsCrossed = (b: BF): Arms => {
  const c = A(b.neck, M(b.up, -16), M(b.fwd, 8));
  return { armL: { wrist: A(c, M(b.lat, 9)), pole: A(M(b.fwd, 1), M(b.up, -0.4)) }, armR: { wrist: A(c, M(b.lat, -9)), pole: A(M(b.fwd, 1), M(b.up, -0.4)) } };
};
/** Arms straight along the sides of the body, palms down. */
const armsAtSides = (): Arms => ({ armL: { flex: 0, abd: 14 }, armR: { flex: 0, abd: 14 } });
/** Arms straight past the ears (overhead). */
const armsOverhead = (): Arms => ({ armL: { flex: 172, abd: 6 }, armR: { flex: 172, abd: 6 } });
/** Both hands to a world point. */
const handsAt = (p: V3, spread: number, pole: V3): Arms => ({ armL: { wrist: A(p, [-spread, 0, 0]), pole }, armR: { wrist: A(p, [spread, 0, 0]), pole } });

/** Build a frame from a base (no arms) and an arm builder that can look at the solved torso. */
function withArms(base: Frame, arms: (b: BF) => Arms): Frame {
  const b = bodyFrame(base);
  return { ...base, ...arms(b) };
}

/* ---------- supine (lying on the back) ---------- */
const HY = 8; // pelvis height lying on a mat
const supLeg = (flex: number, knee: number, hint: V3 = [0, 0, 1], abd = 3): LegSpec => ({ flex, abd, knee, kneeHint: hint });
const feetFlat = (z = 58): { legL: LegSpec; legR: LegSpec } => ({
  legL: { ankle: [-13, ANKLE_H, z], pole: [-0.1, 1, -0.1] },
  legR: { ankle: [13, ANKLE_H, z], pole: [0.1, 1, -0.1] },
});
const tabletop = (): { legL: LegSpec; legR: LegSpec } => ({ legL: supLeg(180, 90), legR: supLeg(180, 90) });
const straightLegs = (flex: number): { legL: LegSpec; legR: LegSpec } => ({ legL: supLeg(flex, 0), legR: supLeg(flex, 0) });

interface SupOpts {
  pitch?: number; hipY?: number; hipZ?: number; twist?: number; neck?: number;
  legs: { legL: LegSpec; legR: LegSpec };
  arms: (b: BF) => Arms;
  scene?: SceneSeg[];
  prop?: Frame['prop'];
  arrow?: Frame['arrow'];
}
const sup = (label: string, phase: Frame['phase'], o: SupOpts): Frame =>
  withArms({ label, phase, hip: [0, o.hipY ?? HY, o.hipZ ?? 0], pitch: o.pitch ?? -90, twist: o.twist, neck: o.neck, ...o.legs, scene: o.scene, prop: o.prop, arrow: o.arrow }, o.arms);

/* ---------- prone / plank family ---------- */
/** Find body-line angle (deg above horizontal) so that the shoulder line sits at height sy. */
function plankTheta(sy: number): number {
  let best = 10, err = 1e9;
  for (let t = 2; t <= 45; t += 0.25) {
    const b = bodyFrame({ label: '', phase: 'Setup', hip: [0, ANKLE_H + 84 * Math.sin(rad(t)), 0], pitch: 90 - t });
    const e = Math.abs((b.shoulderL[1] + b.shoulderR[1]) / 2 - sy);
    if (e < err) { err = e; best = t; }
  }
  return best;
}
interface PlankPose { hip: V3; pitch: number; ankle: V3; }
function plankPose(sy: number, hipZ = 0): PlankPose {
  const t = plankTheta(sy);
  const hip: V3 = [0, ANKLE_H + 83.9 * Math.sin(rad(t)), hipZ];
  return { hip, pitch: 90 - t, ankle: [0, ANKLE_H, hipZ - 83.9 * Math.cos(rad(t))] };
}
const plankBase = (label: string, phase: Frame['phase'], pp: PlankPose, extra: Partial<Frame> = {}): Frame => ({
  label, phase, hip: pp.hip, pitch: pp.pitch, neck: -4,
  legL: { ankle: [-9, pp.ankle[1], pp.ankle[2]] }, legR: { ankle: [9, pp.ankle[1], pp.ankle[2]] }, ...extra,
});
const shMid = (b: BF): V3 => M(A(b.shoulderL, b.shoulderR), 0.5);
/** Forearms flat on the floor, elbows under shoulders. */
const forearmsDown = (b: BF): Arms => {
  const mk = (sh: V3): ArmSpec => ({ wrist: [sh[0] * 0.8, 3, sh[2] + 27], pole: [0, -1, -0.15] });
  return { armL: mk(b.shoulderL), armR: mk(b.shoulderR) };
};
/** Straight arms, hands on the floor under the shoulders. */
const handsDown = (b: BF): Arms => ({
  armL: { wrist: [b.shoulderL[0], 2, b.shoulderL[2] + 2], pole: [-0.3, 0, -1] },
  armR: { wrist: [b.shoulderR[0], 2, b.shoulderR[2] + 2], pole: [0.3, 0, -1] },
});

const LIB: LibraryExercise[] = [];

/* =====================  FLOOR / SUPINE  ===================== */

LIB.push({
  id: 'crunch', name: 'Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Crunch', aliases: ['Ab Crunch', 'Floor Crunch'],
  muscles: { primary: ['abs'], secondary: ['obliques'] },
  start: 'Lie on your back on a mat with knees bent about 90° and feet flat, hip-width apart. Rest your fingertips lightly behind your ears with elbows wide and your chin off your chest, a tennis ball of space under it.',
  steps: [
    'Brace gently and press your lower back toward the mat so the ribs and pelvis are stacked.',
    'Curl your head, then shoulder blades off the floor by drawing your ribcage toward your pelvis, until the upper back is about 10-15 cm off the mat.',
    'Pause for a beat at the top, squeezing the abs without pulling on your neck.',
    'Lower slowly until the shoulder blades just touch the mat, and go again without resting.',
  ],
  technique: ['Think "ribs to hips", not "chest to knees"; the range is short and the lower back stays down.', 'Keep your gaze on a spot on the ceiling above you so the neck stays in line.', 'Lead with the chest and let the hands only support the head, never yank it.'],
  breathing: 'Exhale fully as you curl up to tighten the abs, inhale as you lower back down.',
  mistakes: ['Pulling on the head or neck with the hands.', 'Sitting all the way up, which turns the move into a hip-flexor sit-up.', 'Swinging up with momentum and dropping fast on the way down.'],
  safety: ['Stop the set if you feel neck strain; cross the arms over the chest instead.', 'Keep the feet light on the floor; do not hook them under furniture to cheat.'],
  sets: 3, reps: '12-20', rest: 45, related: ['reverse-crunch', 'bicycle-crunch', 'sit-up', 'cable-crunch'],
  views: renderViews([
    sup('Lying, Hands Behind Head', 'Setup', { legs: feetFlat(), arms: (b) => handsBehindHead(b) }),
    sup('Shoulder Blades Lifted', 'Concentric', { pitch: -71, neck: -8, legs: feetFlat(), arms: (b) => handsBehindHead(b) }),
  ], { frontTilt: 0.4, sideShift: -2 }),
});

LIB.push({
  id: 'reverse-crunch', name: 'Reverse Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Crunch', aliases: ['Reverse Ab Curl'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads'] },
  start: 'Lie flat on your back with arms at your sides, palms down, hips and knees bent to 90° so the shins are parallel to the floor. Press your lower back into the mat.',
  steps: [
    'From the tabletop position, exhale and curl your pelvis up off the floor by drawing the knees toward your chest.',
    'Lift only until the tailbone clears the mat by a few centimetres; the knees finish over your lower ribs.',
    'Hold the top for a second, then lower the pelvis back down with control.',
    'Stop just before the feet reach the floor, return to tabletop, and begin the next rep.',
  ],
  technique: ['The movement is the pelvis rolling up toward the ribs, not the legs swinging.', 'Press your palms and forearms lightly into the mat for stability but keep the shoulders relaxed.', 'Take 2-3 seconds to lower so the abs, not momentum, control the descent.'],
  breathing: 'Exhale as the hips curl up; inhale during the slow lowering.',
  mistakes: ['Kicking the legs up and rocking the hips with momentum.', 'Letting the lower back arch off the floor on the way down.', 'Rolling so far over that the weight lands on the neck.'],
  safety: ['Keep the neck neutral and shoulders on the mat; do not roll onto the neck.', 'If the lower back arches, shorten the range and keep the knees closer to the chest.'],
  sets: 3, reps: '10-15', rest: 45, related: ['crunch', 'lying-leg-raise', 'hanging-knee-raise', 'v-up'],
  views: renderViews([
    sup('Tabletop Start', 'Setup', { legs: tabletop(), arms: () => armsAtSides() }),
    sup('Pelvis Curled Up', 'Concentric', { pitch: -100, hipY: 21, hipZ: 3, legs: { legL: supLeg(200, 100), legR: supLeg(200, 100) }, arms: () => armsAtSides() }),
  ], { frontTilt: 0.4, sideShift: 0 }),
});

LIB.push({
  id: 'bicycle-crunch', name: 'Bicycle Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Crunch', aliases: ['Bicycle Kick Crunch'],
  muscles: { primary: ['abs', 'obliques'], secondary: ['quads'] },
  start: 'Lie on your back with fingertips behind your ears, shoulders curled just off the floor, one knee pulled in over the hip and the other leg extended low, about 15 cm above the mat.',
  steps: [
    'Rotate your torso so the elbow on one side travels toward the opposite knee as that knee drives in.',
    'At the same time straighten the other leg out long and low over the floor.',
    'Without lowering the shoulders, smoothly switch: rotate the other way, bring the opposite elbow to the new knee, and extend the other leg.',
    'Continue in a controlled pedalling rhythm, one full left-right cycle per rep pair.',
  ],
  technique: ['Rotate from the ribcage, not by yanking the elbow; the shoulder blade should travel toward the opposite hip.', 'Keep the extended leg low enough that the lower back stays pressed to the mat.', 'Elbows stay wide and the chin stays off the chest.'],
  breathing: 'Breathe steadily and rhythmically; exhale as each side contracts.',
  mistakes: ['Pedalling quickly with no trunk rotation, so the hip flexors do the work.', 'Pulling on the neck with the hands.', 'Letting the lower back arch as the legs extend.'],
  safety: ['Slow the pace down if the lower back lifts off the floor.', 'Keep the legs higher if you cannot hold a flat back.'],
  sets: 3, reps: '20-30 total', rest: 45, related: ['crunch', 'russian-twist', 'flutter-kicks', 'toe-touch-crunch'],
  views: renderViews([
    sup('Right Elbow To Left Knee', 'Concentric', { pitch: -66, twist: 38, neck: -6, legs: { legL: supLeg(108, 0), legR: supLeg(145, 110) }, arms: (b) => handsBehindHead(b) }),
    sup('Left Elbow To Right Knee', 'Concentric', { pitch: -66, twist: -38, neck: -6, legs: { legL: supLeg(145, 110), legR: supLeg(108, 0) }, arms: (b) => handsBehindHead(b) }),
  ], { frontTilt: 0.4, sideShift: 6 }),
});

LIB.push({
  id: 'sit-up', name: 'Sit-up', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Compound', location: 'Both',
  category: 'Sit-up', aliases: ['Full Sit-up', 'Floor Sit-up'],
  muscles: { primary: ['abs'], secondary: ['quads', 'obliques'] },
  start: 'Lie on your back with knees bent about 90° and feet flat and anchored under a low support or held by a partner. Cross your arms over your chest or place your hands lightly behind your head.',
  steps: [
    'Brace your core and curl your head and shoulders off the floor.',
    'Continue rolling up one vertebra at a time until your torso is upright over your hips.',
    'Pause briefly at the top with your chest tall.',
    'Lower back down under control, rolling through the spine until the shoulder blades touch down.',
  ],
  technique: ['Start the movement with the abs, curling first and only then letting the hips flex.', 'Keep your elbows wide and avoid throwing the arms forward for momentum.', 'Use the same smooth tempo on the way down as on the way up.'],
  breathing: 'Exhale as you rise to sitting, inhale as you lower.',
  mistakes: ['Flinging the torso up with momentum and the arms.', 'Pulling on the neck with the hands.', 'Dropping back onto the floor instead of lowering under control.'],
  safety: ['Anchor the feet only lightly; strong foot anchoring shifts load to the hip flexors and low back.', 'Use a folded mat under your tailbone if the spine feels sore on hard floors.'],
  sets: 3, reps: '10-20', rest: 60, related: ['crunch', 'decline-sit-up', 'v-up', 'cable-crunch'],
  views: renderViews([
    sup('Lying, Feet Anchored', 'Setup', { legs: feetFlat(), arms: (b) => handsCrossed(b), scene: [seg([-20, 7, 69], [20, 7, 69], 7, STEEL)] }),
    sup('Sitting Tall', 'Concentric', { pitch: 2, neck: 0, legs: feetFlat(), arms: (b) => handsCrossed(b), scene: [seg([-20, 7, 69], [20, 7, 69], 7, STEEL)] }),
  ], { frontTilt: 0.4, sideShift: -2 }),
});

const DECL_PAD = (): SceneSeg[] => [
  seg([0, 8, -80], [0, 88, 62], 22),
  seg([0, 0, -64], [0, 10, -64], 6),
  seg([0, 0, 24], [0, 66, 24], 6),
  seg([-20, 110, 50], [20, 110, 50], 8, STEEL),
];
const declLegs = () => ({ legL: { ankle: [-12, 101, 50] as V3, pole: [0, 1, 0.1] as V3 }, legR: { ankle: [12, 101, 50] as V3, pole: [0, 1, 0.1] as V3 } });
LIB.push({
  id: 'decline-sit-up', name: 'Decline Sit-up', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight & Decline Bench', difficulty: 'Intermediate', type: 'Compound', location: 'Gym',
  category: 'Sit-up', aliases: ['Decline Bench Sit-up'],
  muscles: { primary: ['abs'], secondary: ['quads', 'obliques'] },
  start: 'Hook your ankles under the foot pads of a decline bench set to a moderate angle (about 30°), sit back with knees bent and lie down until your upper back is just above the pad. Cross your arms over your chest or hold your hands lightly beside your ears.',
  steps: [
    'Brace your abs and curl your head and shoulders up off the pad.',
    'Roll your spine up until your torso is upright, your chest tall over your hips.',
    'Pause for a moment at the top without leaning back or over-reaching.',
    'Lower slowly, rolling back down to the pad over 2-3 seconds, stopping just short of fully relaxing.',
  ],
  technique: ['The decline lengthens the range and adds resistance; keep the tempo smooth rather than bouncing out of the bottom.', 'Keep the ribs down and chin tucked slightly through the whole rep.', 'Hold a light plate on the chest only after bodyweight reps are clean.'],
  breathing: 'Exhale as you sit up, inhale slowly as you lower.',
  mistakes: ['Setting the bench too steep, which dumps the load on the hip flexors and lower back.', 'Jerking up using momentum from the arms.', 'Dropping the torso fast at the bottom.'],
  safety: ['Start at a shallow angle and progress gradually.', 'Do not hold weight behind the head; keep loads on the chest.'],
  sets: 3, reps: '10-15', rest: 60, related: ['sit-up', 'crunch', 'cable-crunch', 'v-up'],
  views: renderViews([
    sup('Lying On The Decline', 'Setup', { pitch: -120, hipY: 68, legs: declLegs(), arms: (b) => handsCrossed(b), scene: DECL_PAD() }),
    sup('Sitting Tall', 'Concentric', { pitch: -4, hipY: 68, legs: declLegs(), arms: (b) => handsCrossed(b), scene: DECL_PAD() }),
  ], { frontTilt: 0.4, sideShift: 10 }),
});

LIB.push({
  id: 'v-up', name: 'V-Up', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Advanced', type: 'Compound', location: 'Both',
  category: 'Crunch', aliases: ['Jackknife Sit-up', 'V-Sit'],
  muscles: { primary: ['abs'], secondary: ['quads', 'obliques'] },
  start: 'Lie flat on your back with legs straight and together and arms extended overhead along your ears. Press your lower back into the mat.',
  steps: [
    'Simultaneously lift your straight legs and curl your torso up off the floor.',
    'Reach your hands toward your shins or toes so your body forms a V balanced on your tailbone.',
    'Pause with the abs fully shortened and your chest lifted.',
    'Lower your torso and legs back down together, stopping just above the floor, arms overhead, ready for the next rep.',
  ],
  technique: ['Lift legs and torso at the same speed so they meet in the middle.', 'Keep your legs straight and your arms reaching; bend the knees slightly only if hamstrings limit you.', 'Control the lowering so the lower back never arches off the mat.'],
  breathing: 'Exhale sharply on the way up, inhale as you lower.',
  mistakes: ['Swinging the arms to throw the torso up.', 'Letting the legs and chest crash to the floor.', 'Rounding the neck forward while the lower back arches.'],
  safety: ['Regress to tuck-ups (bent knees) if you cannot keep the lower back flat.', 'Use a padded mat to protect the tailbone.'],
  sets: 3, reps: '8-12', rest: 60, related: ['hollow-body-hold', 'toe-touch-crunch', 'sit-up', 'lying-leg-raise'],
  views: renderViews([
    sup('Flat, Arms Overhead', 'Setup', { legs: straightLegs(97), arms: () => armsOverhead() }),
    sup('Balanced In A V', 'Concentric', { pitch: -32, hipY: 10, legs: straightLegs(148), arms: () => {
      const f = 148, ank: V3 = [0, 10 - 78 * Math.cos(rad(f)), 78 * Math.sin(rad(f))];
      return { armL: { wrist: A(ank, [-7, 0, 0]), pole: [-1, 0, 0] }, armR: { wrist: A(ank, [7, 0, 0]), pole: [1, 0, 0] } };
    } }),
  ], { frontTilt: 0.4, sideShift: 16 }),
});

LIB.push({
  id: 'flutter-kicks', name: 'Flutter Kicks', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Leg Raise', aliases: ['Scissor Kicks'],
  muscles: { primary: ['abs'], secondary: ['quads', 'obliques'] },
  start: 'Lie on your back with hands flat under your glutes or at your sides. Lift your head and shoulders slightly and raise both straight legs about 30 cm off the floor with the lower back pressed down.',
  steps: [
    'Keeping your legs straight and your toes pointed, lift one leg to about 45° while the other lowers toward the floor.',
    'Without letting either heel touch down, swap: the raised leg lowers while the other rises.',
    'Keep a small, quick, controlled up-and-down kick, about 30-40 cm of travel between the two legs.',
    'Continue alternating for the planned time, keeping the lower back flat the whole way.',
  ],
  technique: ['Press the lower back into the mat; if it lifts, raise the legs higher or bend the knees slightly.', 'Keep your upper back curled up a few centimetres so the abs stay loaded.', 'Kicks are small and from the hips, not a big pendulum swing.'],
  breathing: 'Breathe steadily through the nose and mouth; do not hold your breath, counting kicks helps.',
  mistakes: ['Letting the lower back arch off the floor as the legs drop.', 'Kicking too high and too fast so the hip flexors take over.', 'Bending the knees heavily and losing tension.'],
  safety: ['Place your hands under the tailbone for support if your lower back complains.', 'Shorten the set and lift the legs higher until you can hold a flat back.'],
  sets: 3, reps: '30-45 sec', rest: 45, related: ['hollow-body-hold', 'lying-leg-raise', 'bicycle-crunch', 'v-up'],
  views: renderViews([
    sup('Left Leg Up, Right Leg Low', 'Concentric', { pitch: -80, neck: -4, legs: { legL: supLeg(130, 0), legR: supLeg(103, 0) }, arms: () => armsAtSides() }),
    sup('Right Leg Up, Left Leg Low', 'Concentric', { pitch: -80, neck: -4, legs: { legL: supLeg(103, 0), legR: supLeg(130, 0) }, arms: () => armsAtSides() }),
  ], { frontTilt: 0.4, sideShift: 0 }),
});

LIB.push({
  id: 'lying-leg-raise', name: 'Lying Leg Raise', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Leg Raise', aliases: ['Flat Leg Raise', 'Supine Leg Raise'],
  muscles: { primary: ['abs'], secondary: ['quads', 'obliques'] },
  start: 'Lie flat on your back with your legs straight and together, arms alongside you with palms pressed down. Press your lower back into the floor and hover the heels a few centimetres above the mat.',
  steps: [
    'Keeping the legs straight, raise them together until they point at the ceiling, hips just short of lifting.',
    'Pause at the top with the pelvis tilted slightly back and the abs tight.',
    'Lower the legs slowly over about three seconds.',
    'Stop an inch above the floor, keep tension, and start the next rep.',
  ],
  technique: ['Own the lowering phase; the moment your lower back arches off the floor is where the set ends.', 'Keep the toes pointed and legs squeezed together.', 'Tuck the tailbone slightly as the legs rise to keep the abs, not the hip flexors, in charge.'],
  breathing: 'Exhale as you lift the legs, inhale as you lower them.',
  mistakes: ['Letting the lower back arch as the legs descend.', 'Swinging the legs up with momentum and dropping them.', 'Bending the knees so the lever gets short and the abs rest.'],
  safety: ['Bend the knees or raise the starting height if your back lifts off the floor.', 'Place your hands under your hips for extra support if needed.'],
  sets: 3, reps: '10-15', rest: 60, related: ['reverse-crunch', 'hanging-leg-raise', 'flutter-kicks', 'v-up'],
  views: renderViews([
    sup('Legs Hovering Low', 'Setup', { legs: straightLegs(94), arms: () => armsAtSides() }),
    sup('Legs Vertical', 'Concentric', { legs: straightLegs(176), arms: () => armsAtSides() }),
  ], { frontTilt: 0.4, sideShift: 0 }),
});

LIB.push({
  id: 'toe-touch-crunch', name: 'Toe Touch Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Crunch', aliases: ['Toe Touches', 'Reach-Up Crunch', 'Heel Touch Crunch'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads'] },
  start: 'Lie on your back with legs straight up toward the ceiling, slightly softened at the knees, and arms reaching straight up above your chest.',
  steps: [
    'Exhale and crunch your shoulder blades off the floor, reaching your fingertips toward your toes.',
    'Think of lifting your chest toward your feet, keeping the legs vertical and still.',
    'Hold the top briefly, then lower your shoulder blades back to the mat with control.',
    'Keep the legs fixed in the air throughout the set.',
  ],
  technique: ['Reach with the ribcage, not just the arms; the head follows the chest.', 'Keep the legs still and perpendicular to the floor so only the trunk moves.', 'Do not touch down fully between reps to keep tension on the abs.'],
  breathing: 'Exhale as you reach up toward the toes; inhale as you lower.',
  mistakes: ['Yanking the arms forward and swinging the head.', 'Letting the legs drift back toward the face.', 'Holding the breath and straining the neck.'],
  safety: ['Keep a soft bend in the knees if the hamstrings feel tight.', 'If the neck tires, rest the head and reduce the reach.'],
  sets: 3, reps: '12-20', rest: 45, related: ['crunch', 'v-up', 'bicycle-crunch', 'reverse-crunch'],
  views: renderViews([
    sup('Legs Up, Arms Reaching', 'Setup', { legs: straightLegs(178), arms: () => ({ armL: { flex: 90, abd: 6 }, armR: { flex: 90, abd: 6 } }) }),
    sup('Reaching To Toes', 'Concentric', { pitch: -42, neck: -6, legs: straightLegs(178), arms: () => {
      const ank: V3 = [0, 8 + 84, 0];
      return { armL: { wrist: A(ank, [-6, -6, 0]), pole: [-1, 0, 0] }, armR: { wrist: A(ank, [6, -6, 0]), pole: [1, 0, 0] } };
    } }),
  ], { frontTilt: 0.4, sideShift: 6 }),
});

const HOLLOW_ARMS = (): Arms => ({ armL: { flex: 168, abd: 6 }, armR: { flex: 168, abd: 6 } });
LIB.push({
  id: 'hollow-body-hold', name: 'Hollow Body Hold', group: 'Abs & Core', secondaryGroups: ['Full Body'], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Plank', aliases: ['Hollow Hold', 'Hollow Rock Hold'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads', 'shoulders'] },
  start: 'Lie on your back with arms extended overhead beside your ears and legs straight together. Press your lower back firmly into the floor.',
  steps: [
    'Brace your abs and tuck the ribs down toward the pelvis to flatten your lower back.',
    'Lift your shoulder blades and your straight legs off the floor to create a shallow banana shape.',
    'Hold with arms by your ears, chin slightly tucked, and the lower back glued to the floor.',
    'After the hold time, lower the arms and legs under control.',
  ],
  technique: ['The lower back stays in contact with the floor; the legs go only as low as you can keep that true.', 'Reach long through fingertips and toes to create a straight tense line.', 'To scale, bend the knees (tuck hold) or bring the arms to your sides.'],
  breathing: 'Take small controlled breaths into the upper chest while keeping the abs braced; do not hold the breath.',
  mistakes: ['Lower back arching off the floor as the legs sink.', 'Craning the head forward so the neck strains.', 'Bending at the hips instead of keeping legs long and straight.'],
  safety: ['If your lower back lifts, raise the legs or bend the knees; it should be an ab effort not back strain.', 'Stop the set when form breaks.'],
  sets: 3, reps: '20-40 sec', rest: 60, related: ['v-up', 'flutter-kicks', 'lying-leg-raise', 'forearm-plank'],
  views: renderViews([
    sup('Flat, Arms Overhead', 'Setup', { legs: straightLegs(97), arms: HOLLOW_ARMS }),
    sup('Hollow Shape', 'Pause', { pitch: -72, neck: -4, legs: straightLegs(113), arms: HOLLOW_ARMS }),
  ], { frontTilt: 0.4, sideShift: 14 }),
});

const DEAD_BUG_ARMS = (L: 'up' | 'over', R: 'up' | 'over') => (b: BF): Arms => {
  const mk = (s: Side, m: 'up' | 'over'): ArmSpec => m === 'up'
    ? { wrist: A(s < 0 ? b.shoulderL : b.shoulderR, [0, 58, 0]), pole: [s * 0.4, 0, -1] }
    : { flex: 158, abd: 6 };
  return { armL: mk(-1, L), armR: mk(1, R) };
};
LIB.push({
  id: 'dead-bug', name: 'Dead Bug', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Plank', aliases: ['Dead Bug Exercise'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads', 'shoulders'] },
  start: 'Lie on your back with your arms pointing straight up over your shoulders and your hips and knees bent to 90° in a tabletop position. Press the lower back into the mat.',
  steps: [
    'Exhale and slowly lower your right arm overhead toward the floor while extending your left leg out long and low.',
    'Go only as far as you can keep your lower back flat on the mat.',
    'Return arm and leg to the start with control.',
    'Repeat with the opposite arm and leg, alternating sides each rep.',
  ],
  technique: ['Move slowly; the challenge is keeping the ribs and pelvis locked while limbs move.', 'Keep the opposite arm and leg pointing up and still while the working pair extends.', 'Reach long through the heel and the fingertips but hover above the floor.'],
  breathing: 'Exhale as the arm and leg extend, inhale as they return to tabletop.',
  mistakes: ['Lower back arching as the leg extends.', 'Moving too fast so the limbs flop instead of being controlled.', 'Extending the same-side arm and leg rather than opposite pairs.'],
  safety: ['Shorten the range or keep the extending foot higher if the back lifts.', 'Do not force the neck forward; keep the head resting on the floor.'],
  sets: 3, reps: '8-12 per side', rest: 45, related: ['bird-dog', 'hollow-body-hold', 'reverse-crunch', 'dead-bug-core'],
  views: renderViews([
    sup('Tabletop, Arms Up', 'Setup', { legs: tabletop(), arms: DEAD_BUG_ARMS('up', 'up') }),
    sup('Right Arm & Left Leg Reach', 'Eccentric', { legs: { legL: supLeg(108, 0), legR: supLeg(180, 90) }, arms: DEAD_BUG_ARMS('up', 'over') }),
    sup('Return To Tabletop', 'Concentric', { legs: tabletop(), arms: DEAD_BUG_ARMS('up', 'up') }),
    sup('Left Arm & Right Leg Reach', 'Eccentric', { legs: { legL: supLeg(180, 90), legR: supLeg(108, 0) }, arms: DEAD_BUG_ARMS('over', 'up') }),
  ], { frontTilt: 0.4, sideShift: 18 }),
});

/* =====================  PLANK FAMILY / QUADRUPED  ===================== */

/** Beginner plank on the knees: forearms down, thighs angled back to the knees on the floor. */
const kneelPlankFrame = (label: string, phase: Frame['phase']): Frame => {
  const th = 16;
  const hip: V3 = [0, 3 + 42 * Math.sin(rad(th)), 0];
  return withArms({
    label, phase, hip, pitch: 90 - th, neck: -4,
    legL: { flex: -(90 - th), abd: 3, knee: 90, kneeHint: [0, 1, 0] }, legR: { flex: -(90 - th), abd: 3, knee: 90, kneeHint: [0, 1, 0] },
  }, forearmsDown);
};

LIB.push({
  id: 'forearm-plank', name: 'Forearm Plank', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Glutes'], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Plank', aliases: ['Plank', 'Front Plank', 'Elbow Plank'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'shoulders', 'glutes', 'quads'] },
  start: 'Kneel and place your forearms on the floor with elbows directly under your shoulders, forearms parallel and shoulder-width apart. Tuck your toes under, ready to lift the knees.',
  steps: [
    'Squeeze your glutes and brace your abs, then straighten your legs and lift your knees off the floor.',
    'Form one straight line from the back of the head through the hips to the heels.',
    'Push the floor away through your forearms so the shoulder blades spread slightly apart.',
    'Hold the position, breathing steadily, until your form starts to slip, then lower the knees to finish.',
  ],
  technique: ['Tuck the pelvis slightly (as if zipping up a tight jacket) so the lower back does not sag.', 'Gaze at the floor just ahead of your hands to keep the neck long.', 'Keep your feet about hip-width apart; a narrower stance makes the plank harder.'],
  breathing: 'Breathe steadily in and out through the hold while keeping the abs braced; avoid holding your breath.',
  mistakes: ['Hips sagging toward the floor, loading the lower back.', 'Piking the hips up so the abs go to sleep.', 'Shrugging the shoulders to the ears or letting the chest sink between the shoulder blades.'],
  safety: ['End the set the moment the lower back sags or aches.', 'Start with short holds of 15-20 seconds and add time gradually.'],
  sets: 3, reps: '30-60 sec', rest: 45, related: ['side-plank', 'plank-up-down', 'mountain-climber', 'plank-shoulder-tap'],
  views: renderViews([
    kneelPlankFrame('Forearms Down, Knees Down', 'Setup'),
    (() => { const pp = plankPose(38); return withArms(plankBase('Straight Line Hold', 'Pause', pp), forearmsDown); })(),
  ], { frontTilt: 0.27, sideShift: 10 }),
});

/** Side plank: body line along the x axis (viewer sees it full length), bottom forearm down. */
function sidePlankFrame(label: string, phase: Frame['phase'], bent: boolean): Frame {
  const targetShY = 33;
  const L = (th: number): Frame => ({ label, phase, hip: [0, 40, 0], pitch: 0, lean: 90 - th });
  let th = bent ? 39 : 15;
  if (!bent) {
    let best = 1e9;
    for (let t = 6; t <= 40; t += 0.25) {
      const b = bodyFrame(L(t));
      const e = Math.abs(141.9 * b.up[1] + 6 * b.lat[1] - (targetShY - 2));
      if (e < best) { best = e; th = t; }
    }
  }
  const b0 = bodyFrame(L(th));
  const ankleR: V3 = bent ? [0, 3, 0] : [-72, 2, 0];
  const hipR = bent ? A([-26, 3, 0], M(b0.up, 0)) : A(ankleR, M(b0.up, 83.9));
  const hip: V3 = bent ? A(hipR, M(b0.lat, -12)) : A(hipR, M(b0.lat, -12));
  const f0: Frame = { ...L(th), hip };
  const b = bodyFrame(f0);
  const shR = b.shoulderR;
  // shift so the bottom shoulder is at the right height in the bent pose too
  const dy = bent ? targetShY - shR[1] : 0;
  const f1: Frame = { ...f0, hip: A(hip, [0, dy, 0]) };
  const bb = bodyFrame(f1);
  const sR = bb.shoulderR, sL = bb.shoulderL;
  const legs = bent
    ? { legR: { ankle: [f1.hip[0] - 22 - 12 * 0, 3, -38] as V3, pole: [0, 0, 1] as V3 }, legL: { ankle: [f1.hip[0] - 22, 14, -38] as V3, pole: [0, 0, 1] as V3 } }
    : { legR: { ankle: ankleR, pole: [0, 0, 1] as V3 }, legL: { ankle: [ankleR[0], 12, 0] as V3, pole: [0, 0, 1] as V3 } };
  return {
    ...f1, neck: 0, ...legs,
    armR: { wrist: [sR[0], 3, sR[2] + 27], pole: [0, -1, 0] },
    armL: { wrist: A(sL, [2, 58, 0]), pole: [0, 0, -1] },
  };
}
LIB.push({
  id: 'side-plank', name: 'Side Plank', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Glutes'], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Plank', aliases: ['Lateral Plank', 'Side Bridge'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'shoulders', 'glutes', 'lower_back'] },
  start: 'Lie on your side with your forearm on the floor, elbow directly under your shoulder and forearm pointing forward. Stack your feet (or stagger them for balance) and bend the knees to start.',
  steps: [
    'Brace your abs and press down through the bottom forearm and the outside edge of your bottom foot.',
    'Lift your hips until your body forms a straight line from your head to your feet.',
    'Reach your top arm toward the ceiling or rest it on your top hip and keep the hips stacked, not rolling forward or back.',
    'Hold for the target time, then lower the hips under control and switch sides.',
  ],
  technique: ['Push the floor away through the forearm so the shoulder does not sink into the joint.', 'Squeeze the glutes and keep the top hip stacked over the bottom hip.', 'Look straight ahead and keep the neck in line with the spine.'],
  breathing: 'Breathe slowly and evenly during the hold, keeping the ribs knit down; do not hold your breath.',
  mistakes: ['Hips sagging toward the floor.', 'Rolling the chest and hips forward or backward so the body is no longer straight.', 'Elbow set forward or behind the shoulder, stressing the joint.'],
  safety: ['Bend the knees and keep them on the floor until you can hold the full line for 30 seconds.', 'Stop if you feel sharp pain in the shoulder.'],
  sets: 3, reps: '20-40 sec per side', rest: 45, related: ['forearm-plank', 'cable-side-bend', 'plank-up-down', 'woodchopper-high-to-low'],
  views: renderViews([
    sidePlankFrame('Bent Knees, Hips Low', 'Setup', true),
    sidePlankFrame('Hips Lifted, Straight Line', 'Pause', false),
  ], { frontTilt: 0.2, frontShift: 0, sideShift: -8 }),
});

const mcFrame = (label: string, rightKnee: boolean): Frame => {
  const pp = plankPose(60);
  const drive = (s: Side): LegSpec => ({ ankle: [s * 9, 22, 16], pole: [s * 0.2, 1, 0.5] });
  const back = (s: Side): LegSpec => ({ ankle: [s * 9, ANKLE_H, pp.ankle[2]] });
  return withArms({ label, phase: 'Concentric', hip: pp.hip, pitch: pp.pitch, neck: -4, legL: rightKnee ? back(-1) : drive(-1), legR: rightKnee ? drive(1) : back(1) }, handsDown);
};
LIB.push({
  id: 'mountain-climber', name: 'Mountain Climber', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Quadriceps', 'Full Body'], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Compound', location: 'Both',
  category: 'Plank', aliases: ['Mountain Climbers', 'Running Plank'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'shoulders', 'quads', 'triceps'] },
  start: 'Start in a high plank with hands under your shoulders, arms straight, and your body in one straight line from head to heels.',
  steps: [
    'Brace your abs and drive one knee toward your chest while the other leg stays long.',
    'Quickly switch legs, pushing the first foot back to the plank as the opposite knee drives in.',
    'Keep alternating at a controlled but brisk pace, hips level with the shoulders.',
    'Continue for the planned time, keeping hands planted and shoulders over wrists.',
  ],
  technique: ['Keep the hips low and level; do not let them bounce up as you switch.', 'Push the floor away through the hands to keep the shoulders stable.', 'Land lightly on the balls of the feet and keep the pace steady.'],
  breathing: 'Breathe rhythmically, in and out every couple of steps; do not hold your breath.',
  mistakes: ['Hips piking up toward the ceiling.', 'Bouncing with the hips and shortening the knee drive.', 'Letting the shoulders drift back behind the wrists.'],
  safety: ['Slow down to a walking pace if form breaks; speed is optional.', 'Place your hands on a bench to make it easier on the wrists and shoulders.'],
  sets: 3, reps: '30-45 sec', rest: 45, related: ['plank-shoulder-tap', 'forearm-plank', 'plank-up-down', 'dead-bug'],
  views: renderViews([mcFrame('Right Knee Drive', true), mcFrame('Left Knee Drive', false)], { frontTilt: 0.4, sideShift: 12 }),
});

const pudFrame = (label: string, phase: Frame['phase'], sy: number, rHand: boolean, lHand: boolean): Frame => {
  const pp = plankPose(sy);
  return withArms(plankBase(label, phase, pp), (b) => {
    const fa = forearmsDown(b), hd = handsDown(b);
    return { armL: lHand ? hd.armL : fa.armL, armR: rHand ? hd.armR : fa.armR };
  });
};
LIB.push({
  id: 'plank-up-down', name: 'Plank Up-Down', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Triceps'], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Compound', location: 'Both',
  category: 'Plank', aliases: ['Up-Down Plank', 'Forearm To High Plank', 'Plank Walk-Up'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'shoulders', 'triceps', 'chest'] },
  start: 'Set up in a forearm plank with elbows under shoulders, feet hip-width apart, glutes squeezed and the body in one straight line.',
  steps: [
    'Press up onto one hand, then the other, until your arms are straight in a high plank.',
    'Pause for a beat with hands under shoulders and body still straight.',
    'Lower back down one forearm at a time into the forearm plank.',
    'Alternate which arm leads each rep so both sides get equal work.',
  ],
  technique: ['Keep the hips as still as possible; wide feet help to limit sway.', 'Press and lower with a steady cadence; do not rush through the transition.', 'Brace the abs and squeeze the glutes during every step.'],
  breathing: 'Exhale as you press up, inhale as you lower, keeping the abs braced.',
  mistakes: ['Rocking the hips side to side or lifting them high.', 'Letting the lower back sag when one arm lifts.', 'Always leading with the same arm.'],
  safety: ['Widen your feet and slow down if your hips rock too much.', 'Drop to your knees to reduce intensity if needed.'],
  sets: 3, reps: '8-12 per side', rest: 60, related: ['forearm-plank', 'mountain-climber', 'plank-shoulder-tap', 'side-plank'],
  views: renderViews([
    pudFrame('Forearm Plank', 'Setup', 38, false, false),
    pudFrame('Right Hand Pressing Up', 'Concentric', 50, true, false),
    pudFrame('High Plank', 'Pause', 60, true, true),
    pudFrame('Left Forearm Lowering', 'Eccentric', 50, false, true),
  ], { frontTilt: 0.27, sideShift: 10 }),
});

/* ---- ab wheel ---- */
const wheelFrame = (label: string, phase: Frame['phase'], a: number, pitch: number, wz: number): Frame => {
  const hip: V3 = [0, 2 + 42 * Math.cos(rad(a)), 42 * Math.sin(rad(a))];
  const wheel: V3 = [0, 8, wz];
  const knee = (s: Side): LegSpec => ({ ankle: [s * 12, 3, -38], pole: [0, -1, 1] });
  return {
    label, phase, hip, pitch, neck: -6,
    legL: knee(-1), legR: knee(1),
    armL: { wrist: A(wheel, [-8, 0.5, 0]), pole: [0, 0, -1] }, armR: { wrist: A(wheel, [8, 0.5, 0]), pole: [0, 0, -1] },
    scene: [seg([-14, 8, wz], [14, 8, wz], 3, STEEL), seg(wheel, A(wheel, [0, 0, 0.05]), 16, '#3a423d')],
  };
};
LIB.push({
  id: 'ab-wheel-rollout', name: 'Ab Wheel Rollout', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Back'], equipment: 'Bodyweight & Ab Wheel', difficulty: 'Advanced', type: 'Compound', location: 'Both',
  category: 'Rollout', aliases: ['Ab Roller', 'Ab Wheel'],
  muscles: { primary: ['abs'], secondary: ['lats', 'shoulders', 'obliques', 'lower_back'] },
  start: 'Kneel on a mat with the wheel on the floor directly under your shoulders, gripping the handles with both hands. Tuck your pelvis under, round the upper back slightly, and keep your hips just in front of your knees.',
  steps: [
    'Brace your abs hard and slowly roll the wheel forward, extending your arms and hips together.',
    'Roll out only as far as you can keep the lower back from sagging; keep the ribs tucked down.',
    'Pause briefly at your furthest controlled point.',
    'Pull the wheel back by drawing the ribs toward the pelvis and pulling with the lats until you are back over your knees.',
  ],
  technique: ['Posterior tilt (tailbone tucked) stays throughout; this is an anti-extension exercise.', 'Keep the arms straight and let the shoulders and abs control the roll.', 'Increase the range slowly from session to session.'],
  breathing: 'Inhale as you roll out under tension; exhale hard as you pull the wheel back in.',
  mistakes: ['Letting the lower back sag and the hips drop as you roll out.', 'Bending at the hips instead of rolling the whole torso.', 'Rolling out further than you can control.'],
  safety: ['Use a thick mat or pad under the knees.', 'Start with a short range (or against a wall) and build slowly; stop if the lower back hurts.'],
  sets: 3, reps: '6-10', rest: 75, related: ['forearm-plank', 'hollow-body-hold', 'cable-crunch', 'plank-up-down'],
  views: renderViews([
    wheelFrame('Hips Over Knees, Wheel Under Shoulders', 'Setup', 20, 68, 100),
    wheelFrame('Rolled Out, Body Long', 'Pause', 50, 78, 138),
  ], { frontTilt: 0.12, sideShift: -40 }),
});

/* ---- bird dog ---- */
const birdFrame = (label: string, phase: Frame['phase'], reach: 'none' | 'RL' | 'LR'): Frame => {
  const hip: V3 = [0, 44, 0];
  const base: Frame = { label, phase, hip, pitch: 78, neck: -2, legL: { flex: -3, abd: 3, knee: 90, kneeHint: [0, 0, -1] }, legR: { flex: -3, abd: 3, knee: 90, kneeHint: [0, 0, -1] } };
  const b = bodyFrame(base);
  const hand = (sh: V3): ArmSpec => ({ wrist: [sh[0], 2, sh[2] + 2], pole: [0, 0, -1] });
  const out = (_s: V3): ArmSpec => ({ flex: 172, abd: 4 });
  const backLeg = (s: Side): LegSpec => ({ ankle: [s * 10, 52, -82], pole: [0, -1, 0] });
  const down = (s: Side): LegSpec => ({ flex: -3, abd: 3, knee: 90, kneeHint: [0, 0, -1] });
  return {
    ...base,
    armL: reach === 'LR' ? out(b.shoulderL) : hand(b.shoulderL),
    armR: reach === 'RL' ? out(b.shoulderR) : hand(b.shoulderR),
    legL: reach === 'RL' ? backLeg(-1) : down(-1),
    legR: reach === 'LR' ? backLeg(1) : down(1),
  };
};
LIB.push({
  id: 'bird-dog', name: 'Bird Dog', group: 'Abs & Core', secondaryGroups: ['Glutes', 'Back', 'Shoulders'], equipment: 'Bodyweight', difficulty: 'Beginner', type: 'Compound', location: 'Both',
  category: 'Plank', aliases: ['Quadruped Opposite Arm-Leg Raise'],
  muscles: { primary: ['abs', 'lower_back'], secondary: ['glutes', 'obliques', 'shoulders', 'hamstrings'] },
  start: 'Get on all fours with hands under shoulders and knees under hips. Keep the spine neutral, the neck long and the gaze on the floor between your hands.',
  steps: [
    'Brace your abs and slowly extend one arm forward and the opposite leg back until both are in line with your torso.',
    'Reach long through the fingertips and the heel, keeping the hips and shoulders square to the floor.',
    'Hold for a second or two without letting the lower back arch or the hips rotate.',
    'Return the arm and leg to the floor under control, then repeat on the opposite side.',
  ],
  technique: ['Imagine a glass of water balanced on your lower back; it should not spill.', 'Move slowly, and stop the leg at hip height rather than kicking it higher.', 'Keep the supporting hand pressed into the floor so the shoulder blade stays stable.'],
  breathing: 'Exhale as you extend, inhale as you return to all fours.',
  mistakes: ['Arching the lower back to lift the leg higher.', 'Rotating the hips open to the side.', 'Rushing the reps, letting the torso sway.'],
  safety: ['Pad your knees if the floor is hard.', 'Reduce the range or extend just the leg or arm first if balance is hard.'],
  sets: 3, reps: '8-10 per side', rest: 45, related: ['dead-bug', 'forearm-plank', 'plank-shoulder-tap', 'hollow-body-hold'],
  views: renderViews([
    birdFrame('All Fours, Spine Neutral', 'Setup', 'none'),
    birdFrame('Right Arm & Left Leg Extended', 'Pause', 'RL'),
    birdFrame('Return To All Fours', 'Eccentric', 'none'),
    birdFrame('Left Arm & Right Leg Extended', 'Pause', 'LR'),
  ], { frontTilt: 0.3, sideShift: -12 }),
});

/* =====================  HANGING / CAPTAIN'S CHAIR  ===================== */
const BAR_Y = 204;
const barProps = (): Pick<Frame, 'prop' | 'propA' | 'propB'> => ({ prop: 'pullup_bar', propA: [-34, BAR_Y, 0], propB: [34, BAR_Y, 0] });
const hangFrame = (label: string, phase: Frame['phase'], pitch: number, legs: { legL: LegSpec; legR: LegSpec }): Frame => ({
  label, phase, hip: [0, 88, 0], pitch, neck: 0, ...legs, ...barProps(),
  armL: { wrist: [-21, BAR_Y, 0], pole: [-1, 0, -0.6] }, armR: { wrist: [21, BAR_Y, 0], pole: [1, 0, -0.6] },
});
const hangLeg = (flex: number, knee: number, hint: V3 = [0, -0.2, -1]): LegSpec => ({ flex, abd: 3, knee, kneeHint: hint });

LIB.push({
  id: 'hanging-leg-raise', name: 'Hanging Leg Raise', group: 'Abs & Core', secondaryGroups: ['Forearms', 'Back'], equipment: 'Bodyweight & Pull-up Bar', difficulty: 'Advanced', type: 'Compound', location: 'Both',
  category: 'Leg Raise', aliases: ['Straight Leg Hanging Raise', 'Hanging Straight Leg Raise'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads', 'forearms', 'lats'] },
  start: 'Hang from a pull-up bar with an overhand, shoulder-width grip, arms straight and shoulders pulled slightly down away from your ears. Legs are straight and together with the body still.',
  steps: [
    'Tilt your pelvis back and exhale as you raise your straight legs in front of you.',
    'Lift until your legs are about parallel to the floor, or higher if your hamstrings and abs allow.',
    'Pause at the top without swinging, with the lower back slightly rounded.',
    'Lower your legs slowly back to a dead hang, then reset the shoulders before the next rep.',
  ],
  technique: ['Curl the pelvis up at the top (posterior tilt) so the abs, not just the hip flexors, do the lifting.', 'Keep the lowering slow and avoid swinging into the next rep.', 'Squeeze the bar hard and keep the shoulders active.'],
  breathing: 'Exhale as the legs rise, inhale as they lower.',
  mistakes: ['Swinging and kipping with momentum.', 'Lifting only the legs without tilting the pelvis.', 'Letting the shoulders shrug up to the ears at the bottom.'],
  safety: ['If your grip fails first, use lifting straps or an ab sling.', 'Bend the knees (see Hanging Knee Raise) until you can lift the straight legs without swinging.'],
  sets: 3, reps: '6-12', rest: 75, related: ['hanging-knee-raise', 'captains-chair-knee-raise', 'lying-leg-raise', 'v-up'],
  views: renderViews([
    hangFrame('Dead Hang', 'Setup', 0, { legL: hangLeg(3, 0), legR: hangLeg(3, 0) }),
    hangFrame('Legs Parallel To Floor', 'Concentric', -8, { legL: hangLeg(92, 0), legR: hangLeg(92, 0) }),
  ], { frontTilt: 0.2, sideShift: -30 }),
});

LIB.push({
  id: 'hanging-knee-raise', name: 'Hanging Knee Raise', group: 'Abs & Core', secondaryGroups: ['Forearms', 'Back'], equipment: 'Bodyweight & Pull-up Bar', difficulty: 'Intermediate', type: 'Compound', location: 'Both',
  category: 'Leg Raise', aliases: ['Hanging Knee Tuck'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads', 'forearms', 'lats'] },
  start: 'Hang from a pull-up bar with a shoulder-width overhand grip and arms straight. Let the legs hang with knees slightly bent and the body still.',
  steps: [
    'Brace the abs and tilt the pelvis back as you draw both knees up toward your chest.',
    'Keep lifting until the thighs are above parallel and the lower back rounds slightly.',
    'Hold the top for a second with the knees tucked.',
    'Lower the knees with control to a full hang without swinging.',
  ],
  technique: ['Curl the pelvis up toward the ribs instead of just lifting the knees.', 'Move at a steady pace and kill any swing before the next rep.', 'Keep the elbows straight and shoulders packed down.'],
  breathing: 'Exhale as the knees rise, inhale as they lower.',
  mistakes: ['Using momentum to swing the legs up.', 'Stopping at hip height and leaving the pelvis untilted.', 'Letting go of tension at the bottom.'],
  safety: ['Use straps if your grip limits the set.', 'Do not jump into the hang; step or lower yourself onto the bar under control.'],
  sets: 3, reps: '8-15', rest: 60, related: ['hanging-leg-raise', 'captains-chair-knee-raise', 'reverse-crunch', 'lying-leg-raise'],
  views: renderViews([
    hangFrame('Dead Hang', 'Setup', 0, { legL: hangLeg(4, 8), legR: hangLeg(4, 8) }),
    hangFrame('Knees Tucked To Chest', 'Concentric', -10, { legL: hangLeg(112, 105, [0, -1, 0]), legR: hangLeg(112, 105, [0, -1, 0]) }),
  ], { frontTilt: 0.2, sideShift: -14 }),
});

const chairScene = (): SceneSeg[] => [
  seg([0, 44, -13], [0, 170, -13], 20),
  seg([-19, 107, -6], [-19, 107, 34], 9),
  seg([19, 107, -6], [19, 107, 34], 9),
  seg([-28, 0, -13], [-28, 108, -13], 5),
  seg([28, 0, -13], [28, 108, -13], 5),
];
const chairFrame = (label: string, phase: Frame['phase'], pitch: number, legs: { legL: LegSpec; legR: LegSpec }): Frame => ({
  label, phase, hip: [0, 90, -3], pitch, neck: 0, ...legs, scene: chairScene(),
  armL: { wrist: [-19, 116, 27], pole: [-0.2, -1, -1] }, armR: { wrist: [19, 116, 27], pole: [0.2, -1, -1] },
});
LIB.push({
  id: 'captains-chair-knee-raise', name: "Captain's Chair Knee Raise", group: 'Abs & Core', secondaryGroups: ['Forearms'], equipment: "Bodyweight & Captain's Chair", difficulty: 'Intermediate', type: 'Compound', location: 'Gym',
  category: 'Leg Raise', aliases: ['Vertical Knee Raise', 'Vertical Knee Raise Station', 'Power Tower Knee Raise'],
  muscles: { primary: ['abs'], secondary: ['obliques', 'quads'] },
  start: 'Step onto the vertical knee raise station, rest your forearms on the pads with your hands gripping the handles, and press your back flat against the backrest. Let your legs hang with the knees slightly bent.',
  steps: [
    'Press your back into the pad and your forearms into the arm rests so the body is supported.',
    'Exhale and curl your knees up toward your chest, tilting the pelvis back as they rise.',
    'Pause at the top with thighs above parallel and the abs squeezed.',
    'Lower slowly to the hanging start position without letting the legs swing.',
  ],
  technique: ['Keep the shoulders down and the back against the pad throughout.', 'Raise with the abs by tucking the pelvis, not just lifting the thighs.', 'Control the descent for at least two seconds.'],
  breathing: 'Exhale on the way up, inhale on the way down.',
  mistakes: ['Swinging the legs with momentum.', 'Letting the shoulders shrug up toward the ears.', 'Lifting the back off the pad and arching it.'],
  safety: ['Keep a firm grip on the handles and hold your weight on the forearm pads.', 'Bend the knees fully if you cannot hold the straight-leg version.'],
  sets: 3, reps: '10-15', rest: 60, related: ['hanging-knee-raise', 'hanging-leg-raise', 'reverse-crunch', 'lying-leg-raise'],
  views: renderViews([
    chairFrame('Hanging, Back Against Pad', 'Setup', 0, { legL: hangLeg(4, 8), legR: hangLeg(4, 8) }),
    chairFrame('Knees Up To Chest', 'Concentric', -6, { legL: hangLeg(112, 105, [0, -1, 0]), legR: hangLeg(112, 105, [0, -1, 0]) }),
  ], { frontTilt: 0.2, sideShift: -12 }),
});

/* =====================  SEATED / KNEELING / STANDING  ===================== */

const kneelLegs = (flex = 0, knee = 90): { legL: LegSpec; legR: LegSpec } => ({
  legL: { flex, abd: 3, knee, kneeHint: [0, -0.2, -1] }, legR: { flex, abd: 3, knee, kneeHint: [0, -0.2, -1] },
});
const ropeAt = (b: BF): { arms: Arms; mid: V3 } => {
  const h = headPt(b);
  const w = (s: Side): V3 => A(h, M(b.lat, s * 10), M(b.fwd, 7));
  return { arms: { armL: { wrist: w(-1), pole: [-0.4, -1, -0.4] }, armR: { wrist: w(1), pole: [0.4, -1, -0.4] } }, mid: A(h, M(b.fwd, 7)) };
};
const PULLEY_H: V3 = [0, 190, 60];
const cableCrunchFrame = (label: string, phase: Frame['phase'], pitch: number, neck: number, hipZ: number, flex: number, knee: number): Frame => {
  const hipY = 2 + 42 * Math.cos(rad(flex));
  const base: Frame = { label, phase, hip: [0, hipY, hipZ], pitch, neck, ...kneelLegs(flex, knee) };
  const b = bodyFrame(base);
  const { arms } = ropeAt(b);
  return { ...base, ...arms, scene: [seg([0, 0, 66], [0, 196, 66], 6), cable(PULLEY_H, arms.armL!.wrist!), cable(PULLEY_H, arms.armR!.wrist!)] };
};
LIB.push({
  id: 'cable-crunch', name: 'Cable Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Cable & Rope', difficulty: 'Intermediate', type: 'Isolation', location: 'Gym',
  category: 'Crunch', aliases: ['Kneeling Cable Crunch', 'Rope Crunch'],
  muscles: { primary: ['abs'], secondary: ['obliques'] },
  start: 'Attach a rope to a high pulley and kneel about a foot or two back from the stack on a mat. Hold the rope ends beside your ears or at your forehead, torso upright with a slight forward lean, hips stacked over the knees.',
  steps: [
    'Brace your abs and keep the hips still as you curl your ribcage down toward your pelvis, bringing your elbows toward your thighs.',
    'Round the spine as you crunch, finishing with your head near the knees and the abs fully shortened.',
    'Pause at the bottom with the abs squeezed hard.',
    'Slowly uncurl back to the tall kneeling start, keeping the weight under control.',
  ],
  technique: ['Hips stay put; if the hips travel back and forth you are doing a hip hinge, not a crunch.', 'Keep the hands fixed beside the head and let the spine do the moving.', 'Choose a weight you can control through a full curl for 10-15 reps.'],
  breathing: 'Exhale hard as you crunch down, inhale as you return upright.',
  mistakes: ['Pulling the rope with the arms.', 'Sitting back onto the heels so the hips do the work.', 'Using so much weight the movement becomes a hinge.'],
  safety: ['Use a mat to protect the knees.', 'Keep the neck neutral and do not yank the head down.'],
  sets: 3, reps: '10-15', rest: 60, related: ['crunch', 'machine-ab-crunch', 'decline-sit-up', 'ab-wheel-rollout'],
  views: renderViews([
    cableCrunchFrame('Tall Kneeling, Rope At Head', 'Setup', 10, 0, 0, 0, 90),
    cableCrunchFrame('Ribs Curled To Pelvis', 'Concentric', 56, -26, -6, 8, 98),
  ], { frontTilt: 0.2, sideShift: -12 }),
});

/* ---- Russian twist ---- */
const twistFrame = (label: string, tw: number, plate: boolean): Frame => {
  const base: Frame = {
    label, phase: 'Concentric', hip: [0, 8, 0], pitch: -38, twist: tw, pelvisTwist: -tw * 0.15, neck: 0,
    legL: { ankle: [-7, 28, 64], pole: [-0.1, 1, 0] }, legR: { ankle: [7, 28, 64], pole: [0.1, 1, 0] },
  };
  const b = bodyFrame(base);
  const c = A(b.neck, M(b.up, -22), M(b.fwd, 26));
  const arms: Arms = { armL: { wrist: A(c, M(b.lat, -3)), pole: A(M(b.lat, -1), M(b.up, -0.5)) }, armR: { wrist: A(c, M(b.lat, 3)), pole: A(M(b.lat, 1), M(b.up, -0.5)) } };
  const scene: SceneSeg[] = plate ? [seg(c, A(c, [0, 0.05, 0]), 24, '#6B756E'), seg(c, A(c, [0, 0.05, 0]), 10, '#222925')] : [];
  return { ...base, ...arms, scene };
};
LIB.push({
  id: 'russian-twist', name: 'Russian Twist', group: 'Abs & Core', secondaryGroups: [], equipment: 'Bodyweight', difficulty: 'Intermediate', type: 'Isolation', location: 'Both',
  category: 'Rotation', aliases: ['Seated Twist', 'Seated Russian Twist'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'quads'] },
  start: 'Sit on the floor with knees bent, lean your torso back to about 45° and lift your feet off the floor so your shins are roughly parallel to the ground. Clasp your hands together in front of your chest.',
  steps: [
    'Keep your chest tall and spine long as you rotate your torso to one side, moving your hands toward the floor beside your hip.',
    'Pause briefly when your ribcage has fully turned, not just the arms.',
    'Rotate smoothly through the centre to the other side.',
    'Continue alternating, keeping your feet lifted and your lean angle constant.',
  ],
  technique: ['Turn the ribcage and shoulders, letting the eyes and hands follow, rather than just swinging the arms.', 'Keep your lean angle fixed; rocking back and forth shifts the work away from the obliques.', 'To make it easier, keep your heels lightly touching the floor.'],
  breathing: 'Exhale as you rotate to each side, inhale as you pass through the centre.',
  mistakes: ['Moving only the arms while the torso stays square.', 'Rounding the lower back as fatigue sets in.', 'Rocking the legs side to side for momentum.'],
  safety: ['Keep your spine long; if the lower back rounds, sit more upright or plant your heels.', 'Take it slow when you add load.'],
  sets: 3, reps: '20 total', rest: 45, related: ['weighted-russian-twist', 'bicycle-crunch', 'landmine-rotation', 'woodchopper-high-to-low'],
  views: renderViews([twistFrame('Rotated To Left', 48, false), twistFrame('Rotated To Right', -48, false)], { frontTilt: 0.25, sideShift: -6 }),
});
LIB.push({
  id: 'weighted-russian-twist', name: 'Weighted Russian Twist', group: 'Abs & Core', secondaryGroups: ['Shoulders'], equipment: 'Bodyweight & Weight Plate', difficulty: 'Advanced', type: 'Isolation', location: 'Gym',
  category: 'Rotation', aliases: ['Russian Twist With Plate', 'Plate Russian Twist'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'quads', 'shoulders'] },
  start: 'Sit with knees bent and feet lifted, leaning back to about 45°. Hold a weight plate with both hands at the sides of the rim in front of your chest, elbows bent and close.',
  steps: [
    'Keep the plate close to your chest and rotate your whole torso to one side until the plate is beside your hip.',
    'Pause briefly, then rotate smoothly to the opposite side.',
    'Do not let the plate drag on the floor; it travels in a low arc beside your hips.',
    'Keep alternating under control for the planned reps.',
  ],
  technique: ['Brace hard before each rotation; the heavier plate demands a firm trunk.', 'Rotate from the ribcage and keep the plate at chest height rather than swinging it with straight arms.', 'Pick a plate you can rotate with smooth control for every rep.'],
  breathing: 'Exhale as you rotate to the side, inhale in the middle.',
  mistakes: ['Choosing a plate so heavy that the torso collapses.', 'Swinging the plate with the arms, no trunk rotation.', 'Letting the heels crash to the floor.'],
  safety: ['Stay in control; do not throw the plate side to side.', 'Plant the heels if the lower back rounds while holding the load.'],
  sets: 3, reps: '16-24 total', rest: 60, related: ['russian-twist', 'landmine-rotation', 'woodchopper-high-to-low', 'bicycle-crunch'],
  views: renderViews([twistFrame('Plate To Left Hip', 48, true), twistFrame('Plate To Right Hip', -48, true)], { frontTilt: 0.25, sideShift: -6 }),
});

/* =====================  STANDING ROTATION / ANTI-ROTATION / LATERAL  ===================== */
const wideStance = (hw = 24, bendHipY = 76): { legL: LegSpec; legR: LegSpec; hipY: number } => ({
  legL: { ankle: [-hw, ANKLE_H, 0], pole: [-0.4, 0, 1] }, legR: { ankle: [hw, ANKLE_H, 0], pole: [0.4, 0, 1] }, hipY: bendHipY,
});
const clasped = (p: V3): Arms => ({
  armL: { wrist: A(p, [-3, 0, 0]), pole: [-0.6, -0.8, -0.2] },
  armR: { wrist: A(p, [3, 0, 0]), pole: [0.6, -0.8, -0.2] },
});
const reachClamp = (b: BF, target: V3, max = 56): V3 => {
  let p = target;
  for (let i = 0; i < 3; i++) for (const sh of [b.shoulderL, b.shoulderR]) {
    const d = A(p, M(sh, -1)); const l = Math.hypot(d[0], d[1], d[2]);
    if (l > max) p = A(sh, M(d, max / l));
  }
  return p;
};
const chopFrame = (label: string, phase: Frame['phase'], o: { hipY: number; pitch: number; tw: number; hands: V3; anchor: V3 }): Frame => {
  const st = wideStance(24, o.hipY);
  const base: Frame = { label, phase, hip: [0, o.hipY, 0], pitch: o.pitch, twist: o.tw, pelvisTwist: o.tw * 0.55, neck: -2, legL: st.legL, legR: st.legR };
  const h = reachClamp(bodyFrame(base), o.hands);
  return { ...base, ...clasped(h), scene: [seg([o.anchor[0] + 4, 0, 0], [o.anchor[0] + 4, 196, 0], 6), cable(o.anchor, h)] };
};
const HIGH: V3 = [84, 188, 0];
const LOW: V3 = [84, 12, 0];
LIB.push({
  id: 'woodchopper-high-to-low', name: 'Cable Woodchopper (High to Low)', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Glutes'], equipment: 'Cable', difficulty: 'Intermediate', type: 'Compound', location: 'Gym',
  category: 'Rotation', aliases: ['High to Low Cable Chop', 'Cable Wood Chop', 'Downward Woodchop'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'shoulders', 'glutes', 'lats'] },
  start: 'Set a cable pulley at the highest position with a single handle and stand side-on to the stack, feet wide and knees soft. Grip the handle with both hands overhead on the cable side, torso rotated toward the machine.',
  steps: [
    'Brace your abs and begin rotating your torso away from the stack while pulling the handle diagonally down across your body.',
    'Pivot the back foot and let the hips turn as the hands travel past the chest toward the outside of the opposite knee.',
    'Finish with arms mostly straight, torso rotated and slightly forward, eyes following the hands.',
    'Reverse the path under control, returning the handle overhead to the start without letting the stack touch down.',
  ],
  technique: ['Power comes from the trunk and hips rotating, not from arm pulling.', 'Keep the arms fairly straight like a rope connecting shoulders to hands.', 'Keep your chest up and spine long; avoid rounding as you chop down.'],
  breathing: 'Exhale as you chop down and across, inhale as you return the handle overhead.',
  mistakes: ['Yanking with the arms and leaving the torso square.', 'Rounding the lower back at the bottom.', 'Using a weight so heavy the hips and torso lose control.'],
  safety: ['Start light and keep the movement smooth, not jerky.', 'Make sure the feet are planted and wide for a stable base; pivot the rear foot to protect the knee.'],
  sets: 3, reps: '10-12 per side', rest: 60, related: ['woodchopper-low-to-high', 'pallof-press', 'landmine-rotation', 'russian-twist'],
  views: renderViews([
    chopFrame('Handle High By The Stack', 'Setup', { hipY: 78, pitch: -4, tw: 42, hands: [34, 174, 4], anchor: HIGH }),
    chopFrame('Chopped Down Across The Body', 'Concentric', { hipY: 66, pitch: 34, tw: -40, hands: [-30, 58, 40], anchor: HIGH }),
  ], { frontTilt: 0.2, sideShift: -20 }),
});
LIB.push({
  id: 'woodchopper-low-to-high', name: 'Cable Woodchopper (Low to High)', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Glutes'], equipment: 'Cable', difficulty: 'Intermediate', type: 'Compound', location: 'Gym',
  category: 'Rotation', aliases: ['Low to High Cable Chop', 'Upward Woodchop', 'Cable Lift'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'shoulders', 'glutes', 'quads'] },
  start: 'Set a cable pulley at its lowest setting with a single handle and stand side-on to the stack, feet wide, knees bent and hips low. Grip the handle with both hands outside the knee closest to the machine, torso turned toward the stack.',
  steps: [
    'Brace your abs and drive up through your legs as you rotate away from the stack.',
    'Pull the handle diagonally up across your body in an arc, finishing above the opposite shoulder.',
    'Pivot the back foot and turn the hips with the torso as the handle rises.',
    'Lower the handle back along the same diagonal under control to the start.',
  ],
  technique: ['Start the lift with the legs and hips, and let the rotation carry the arms up.', 'Keep the arms long and the chest tall at the finish.', 'Track the handle with your eyes to keep the neck in line.'],
  breathing: 'Exhale as you lift up and across, inhale as you lower back down.',
  mistakes: ['Lifting with the arms and shoulders only.', 'Leaning back at the top and arching the lower back.', 'Not pivoting the feet so the knees twist.'],
  safety: ['Use a moderate weight and a smooth tempo.', 'Rotate the back foot rather than twisting the knee while the foot is planted.'],
  sets: 3, reps: '10-12 per side', rest: 60, related: ['woodchopper-high-to-low', 'pallof-press', 'landmine-rotation', 'cable-side-bend'],
  views: renderViews([
    chopFrame('Handle Low By The Stack', 'Setup', { hipY: 66, pitch: 34, tw: 40, hands: [30, 58, 38], anchor: LOW }),
    chopFrame('Lifted Up Across The Body', 'Concentric', { hipY: 78, pitch: -4, tw: -42, hands: [-32, 172, 10], anchor: LOW }),
  ], { frontTilt: 0.2, sideShift: -20 }),
});

const pallofFrame = (label: string, phase: Frame['phase'], reach: number): Frame => {
  const h: V3 = [0, 124, reach];
  const anchor: V3 = [66, 124, 0];
  return {
    label, phase, hip: [0, 84, 0], pitch: 0, neck: 0,
    legL: { ankle: [-15, ANKLE_H, 0] }, legR: { ankle: [15, ANKLE_H, 0] },
    armL: { wrist: A(h, [-3, 0, 0]), pole: [-0.5, -1, 0] }, armR: { wrist: A(h, [3, 0, 0]), pole: [0.5, -1, 0] },
    scene: [seg([70, 0, 0], [70, 190, 0], 6), cable(anchor, h)],
  };
};
LIB.push({
  id: 'pallof-press', name: 'Pallof Press', group: 'Abs & Core', secondaryGroups: ['Shoulders'], equipment: 'Cable', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Press', aliases: ['Cable Anti-Rotation Press', 'Anti-Rotation Press'],
  muscles: { primary: ['obliques', 'abs'], secondary: ['shoulders', 'glutes', 'chest'] },
  start: 'Set a cable at chest height and stand side-on to the stack, feet hip-width apart with soft knees. Hold the handle with both hands at the centre of your chest, elbows tucked, so the cable pulls you sideways toward the machine.',
  steps: [
    'Brace your abs and glutes, and stay square so the cable does not twist you.',
    'Press the handle straight out in front of your chest until your arms are fully extended.',
    'Hold for a second or two, resisting the cable\'s pull to rotate.',
    'Bring the handle back to your chest with control, then repeat before switching sides.',
  ],
  technique: ['The torso, not the hands, is the exercise: keep the shoulders and hips facing forward.', 'Press along the centre line of the chest and do not let the handle drift toward the stack.', 'A split or staggered stance makes it harder; a band anchored to a post works as well.'],
  breathing: 'Exhale as you press out, inhale as you bring the handle back in.',
  mistakes: ['Letting the torso rotate toward the cable.', 'Leaning away from the stack to counter the pull.', 'Using a load so heavy the press becomes jerky.'],
  safety: ['Keep a soft knee and stable feet; do not lock your knees.', 'Start light until you can resist rotation for the entire set.'],
  sets: 3, reps: '10-12 per side', rest: 45, related: ['woodchopper-high-to-low', 'landmine-rotation', 'forearm-plank', 'dead-bug'],
  views: renderViews([
    pallofFrame('Handle At Chest', 'Setup', 22),
    pallofFrame('Arms Extended, Resist Rotation', 'Pause', 58),
  ], { frontTilt: 0, sideShift: -20 }),
});

/* ---- side bends ---- */
const dbOne = (w: V3): SceneSeg[] => [
  seg(A(w, [0, 0, -7]), A(w, [0, 0, 7]), 4, STEEL),
  seg(A(w, [0, -9, -8]), A(w, [0, 9, -8]), 6, LIME),
  seg(A(w, [0, -9, 8]), A(w, [0, 9, 8]), 6, LIME),
];
const handAtHip = (b: BF, s: Side): ArmSpec => ({ wrist: A(s < 0 ? b.hip : b.hip, [s * 16, 6, 0]), pole: [s, 0, -0.6] });
const sideBendFrame = (label: string, phase: Frame['phase'], lean: number, kind: 'db' | 'cable'): Frame => {
  const base: Frame = { label, phase, hip: [0, lean ? 84.2 : 86, 0], pitch: 0, lean, neck: 0, ...feet(14) };
  const b = bodyFrame(base);
  const w: V3 = [b.shoulderR[0] + 4, b.shoulderR[1] - 56, 0];
  const scene: SceneSeg[] = kind === 'db' ? dbOne(w) : [seg([74, 0, 0], [74, 24, 0], 6), cable([70, 10, 0], w), seg(A(w, [0, 0, -6]), A(w, [0, 0, 6]), 5, STEEL)];
  return { ...base, armR: { wrist: w, pole: [0.4, 0, -1] }, armL: { wrist: A(b.hip, [-17, 6, 0]), pole: [-1, 0, -0.6] }, scene };
};
LIB.push({
  id: 'dumbbell-side-bend', name: 'Dumbbell Side Bend', group: 'Abs & Core', secondaryGroups: ['Back'], equipment: 'Dumbbell', difficulty: 'Beginner', type: 'Isolation', location: 'Both',
  category: 'Side Bend', aliases: ['Standing Dumbbell Side Bend', 'Dumbbell Lateral Flexion'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'lower_back', 'forearms'] },
  start: 'Stand tall with feet hip-width apart holding one dumbbell in one hand at your side, the free hand resting on your hip or lightly behind your head. Keep the chest up and the hips square.',
  steps: [
    'Brace your abs and slowly bend sideways toward the dumbbell, sliding it down the outside of your leg.',
    'Stop when you feel a stretch along the opposite side, with the hips still square and facing forward.',
    'Contract the obliques on the weighted side to pull your torso back to upright.',
    'Complete the reps on one side, then switch the dumbbell to the other hand.',
  ],
  technique: ['Bend purely sideways; no leaning forward or backward and no twisting.', 'Control both directions and keep the hips from shifting sideways.', 'Keep the weight moderate; heavy loads make the exercise a lateral sway instead of an ab exercise.'],
  breathing: 'Inhale as you lower toward the weight, exhale as you return to upright.',
  mistakes: ['Using very heavy weights and swaying or twisting the torso.', 'Leaning forward so the movement moves out of the side plane.', 'Holding dumbbells in both hands, which cancels the load.'],
  safety: ['Use a moderate weight and a controlled tempo.', 'Stop if you feel a sharp pull in the lower back.'],
  sets: 3, reps: '12-15 per side', rest: 45, related: ['cable-side-bend', 'side-plank', 'woodchopper-low-to-high', 'pallof-press'],
  views: renderViews([
    sideBendFrame('Standing Tall, Dumbbell At Side', 'Setup', 0, 'db'),
    sideBendFrame('Bent Toward The Dumbbell', 'Eccentric', 22, 'db'),
  ], { frontTilt: 0, sideShift: 0 }),
});
LIB.push({
  id: 'cable-side-bend', name: 'Cable Side Bend', group: 'Abs & Core', secondaryGroups: ['Back'], equipment: 'Cable', difficulty: 'Beginner', type: 'Isolation', location: 'Gym',
  category: 'Side Bend', aliases: ['Standing Cable Side Bend', 'Cable Lateral Flexion'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'lower_back'] },
  start: 'Attach a single handle to a low pulley and stand side-on to the stack with feet hip-width apart. Hold the handle in the hand nearest the machine, arm at your side, and place the other hand on your hip.',
  steps: [
    'Brace your core and bend sideways toward the machine, letting the cable lower your hand toward your knee.',
    'Stay in the side plane; chest and hips face forward.',
    'Pull yourself back to upright by squeezing the obliques on the working side.',
    'Finish all reps before turning around and repeating on the opposite side.',
  ],
  technique: ['The cable keeps constant tension; go only as far as you can stay controlled.', 'Keep the shoulders and hips square, no twisting.', 'Use a smooth tempo with a brief pause at the top.'],
  breathing: 'Inhale as you lower toward the cable, exhale as you return upright.',
  mistakes: ['Moving the hips side to side instead of bending the spine.', 'Rushing the reps with a swing.', 'Using more weight than the obliques can control.'],
  safety: ['Start with a light weight and increase gradually.', 'Keep the knees soft and the feet planted.'],
  sets: 3, reps: '12-15 per side', rest: 45, related: ['dumbbell-side-bend', 'side-plank', 'woodchopper-low-to-high', 'pallof-press'],
  views: renderViews([
    sideBendFrame('Standing Tall, Cable At Side', 'Setup', 0, 'cable'),
    sideBendFrame('Bent Toward The Machine', 'Eccentric', 22, 'cable'),
  ], { frontTilt: 0, sideShift: 0 }),
});

/* ---- landmine rotation ---- */
const LM_ANCHOR: V3 = [0, 4, 95];
const landmineFrame = (label: string, tw: number): Frame => {
  const base: Frame = { label, phase: 'Concentric', hip: [0, 80, -40], pitch: 5, twist: tw, pelvisTwist: tw * 0.5, neck: 0, legL: { ankle: [-18, ANKLE_H, -40], pole: [-0.3, 0, 1] }, legR: { ankle: [18, ANKLE_H, -40], pole: [0.3, 0, 1] } };
  const b = bodyFrame(base);
  const mid = M(A(b.shoulderL, b.shoulderR), 0.5);
  const h: V3 = A(mid, M(b.fwd, 52), [0, -14, 0]);
  const d = A(h, M(LM_ANCHOR, -1));
  const dl = Math.hypot(d[0], d[1], d[2]);
  const tip = A(h, M(d, 14 / dl));
  return {
    ...base, ...clasped(h),
    scene: [seg(LM_ANCHOR, tip, 5, STEEL), seg(tip, A(tip, [0, 0.05, 0]), 24, '#6B756E'), seg(LM_ANCHOR, A(LM_ANCHOR, [0, 0.05, 0]), 12, FURN)],
  };
};
const FURN = '#3A423D';
LIB.push({
  id: 'landmine-rotation', name: 'Landmine Rotation', group: 'Abs & Core', secondaryGroups: ['Shoulders', 'Glutes'], equipment: 'Landmine', difficulty: 'Intermediate', type: 'Compound', location: 'Gym',
  category: 'Rotation', aliases: ['Landmine Twist', 'Landmine 180', 'Barbell Rotation'],
  muscles: { primary: ['obliques'], secondary: ['abs', 'shoulders', 'glutes', 'lats'] },
  start: 'Anchor one end of a barbell in a landmine sleeve or a corner. Stand facing the anchor with feet shoulder-width apart, knees soft, and hold the loaded end of the bar with both hands at chest height, arms extended in front of you.',
  steps: [
    'Brace your abs and keep your arms long as you rotate your torso and hips to one side, swinging the bar end in an arc.',
    'Let the back foot pivot as the hips turn, stopping when the bar is roughly over your hip.',
    'Drive back through the centre using your obliques and glutes and rotate the other way.',
    'Continue alternating side to side with a smooth, controlled rhythm.',
  ],
  technique: ['The arc comes from turning the whole torso and hips, not from swinging the arms.', 'Keep the chest tall and the bar at chest height throughout.', 'Pivot the feet instead of twisting the knees.'],
  breathing: 'Exhale as you rotate and drive through, inhale as you reverse direction through the centre.',
  mistakes: ['Locking the hips and swinging only the arms and shoulders.', 'Leaning back to pull the bar around.', 'Going so heavy that the rotation is jerky.'],
  safety: ['Start with the bare bar or light plates and build slowly.', 'Make sure the sleeve is secure and the end of the bar is clear of your head on every rep.'],
  sets: 3, reps: '8-12 per side', rest: 60, related: ['woodchopper-high-to-low', 'russian-twist', 'pallof-press', 'weighted-russian-twist'],
  views: renderViews([landmineFrame('Rotated To Left', 42), landmineFrame('Rotated To Right', -42)], { frontTilt: 0.1, sideShift: 0 }),
});

/* ---- machine ab crunch ---- */
const machineFrame = (label: string, phase: Frame['phase'], pitch: number): Frame => {
  const base: Frame = {
    label, phase, hip: [0, 46, 0], pitch, neck: 0,
    legL: { flex: 90, abd: 6, knee: 90, kneeHint: [0, -0.2, -1] }, legR: { flex: 90, abd: 6, knee: 90, kneeHint: [0, -0.2, -1] },
  };
  const b = bodyFrame(base);
  const pad = A(b.neck, M(b.up, -20), M(b.fwd, 14));
  return {
    ...base,
    armL: { wrist: A(pad, [-19, 4, 0]), pole: [-0.4, -1, -0.4] }, armR: { wrist: A(pad, [19, 4, 0]), pole: [0.4, -1, -0.4] },
    scene: [
      seg([0, 34, -12], [0, 34, 24], 22), seg([-16, 34, 6], [16, 34, 6], 22),
      seg([0, 56, -24], [0, 132, -24], 16),
      seg([0, 60, -34], pad, 5, STEEL),
      seg(A(pad, [-17, 0, 0]), A(pad, [17, 0, 0]), 12),
    ],
  };
};
LIB.push({
  id: 'machine-ab-crunch', name: 'Machine Ab Crunch', group: 'Abs & Core', secondaryGroups: [], equipment: 'Machine', difficulty: 'Beginner', type: 'Isolation', location: 'Gym',
  category: 'Crunch', aliases: ['Seated Ab Crunch Machine', 'Ab Crunch Machine'],
  muscles: { primary: ['abs'], secondary: ['obliques'] },
  start: 'Adjust the seat so the chest pad sits at the top of your sternum and the pivot lines up with your waist. Sit tall with your back against the pad, feet on the floor or foot pads, and grip the handles near your shoulders.',
  steps: [
    'Brace your abs and exhale as you curl your ribcage down toward your pelvis, pulling the pad forward and down.',
    'Round your spine through the movement and squeeze the abs hard at the end, keeping your hips seated.',
    'Pause briefly at the bottom of the crunch.',
    'Return slowly to the upright start, keeping tension on the abs, stopping just before the stack touches down.',
  ],
  technique: ['Move through the spine, not the hips; if you slide off the seat, the weight is too heavy.', 'Keep the arms relaxed; hands and arms guide, abs do the work.', 'Pause at the bottom and control the return for 2-3 seconds.'],
  breathing: 'Exhale as you crunch, inhale as you return up.',
  mistakes: ['Pulling with the arms and the back muscles.', 'Letting the weight stack slam at the top.', 'Using too much weight so the hips lift off the seat.'],
  safety: ['Adjust the seat and pad before loading the machine.', 'Move smoothly and do not jerk the lever.'],
  sets: 3, reps: '12-15', rest: 60, related: ['cable-crunch', 'crunch', 'decline-sit-up', 'reverse-crunch'],
  views: renderViews([
    machineFrame('Upright, Pad At Chest', 'Setup', -6),
    machineFrame('Ribs Curled To Pelvis', 'Concentric', 34),
  ], { frontTilt: 0, sideShift: -10 }),
});

export default LIB;
