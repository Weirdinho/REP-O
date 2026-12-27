/**
 * Arms region: biceps, triceps, forearms. Poses are generated from the 3D rig.
 * Arm helper: every arm is solved from ABSOLUTE sagittal angles (0 = straight down, 90 = forward, 180 = up, 270 = back)
 * so the same numbers mean the same thing whatever the torso is doing (supine, leaning, seated).
 */
import { renderViews, seg, bench, cable, post, bodyFrame, STAND_HIP_Y, ANKLE_H, CABLE, type Frame, type V3, type ArmSpec, type LegSpec, type SceneSeg } from '../rig/rig.ts';
import type { StickPose } from '../../types/repwise.ts';
import type { LibraryExercise } from './builder.ts';

const LIB: LibraryExercise[] = [];
export default LIB;

const rad = (d: number) => (d * Math.PI) / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
/** a: 0 down, 90 forward, 180 up, 270 back. ab: outward abduction (deg). */
const dir = (a: number, ab = 0, side: 1 | -1 = 1): V3 => [side * Math.sin(rad(ab)), -Math.cos(rad(ab)) * Math.cos(rad(a)), Math.cos(rad(ab)) * Math.sin(rad(a))];

interface Arm { spec: ArmSpec; el: V3; wr: V3 }
function arm(sh: V3, a1: number, a2: number, side: 1 | -1, ab1 = 6, ab2 = ab1): Arm {
  const u = dir(a1, ab1, side);
  const el = add(sh, mul(u, 30));
  const wr = add(el, mul(dir(a2, ab2, side), 30));
  return { spec: { wrist: wr, pole: u }, el, wr };
}
/** Arm that goes to an explicit wrist target (elbow hint = pole). */
const reach = (wrist: V3, pole: V3): ArmSpec => ({ wrist, pole });

type Base = Pick<Frame, 'hip' | 'pitch' | 'lean' | 'twist' | 'pelvisTwist' | 'neck' | 'legL' | 'legR'>;
type AD = [number, number, number?, number?];
type Extra = Partial<Frame> | ((l: Arm, r: Arm) => Partial<Frame>);
function F(label: string, phase: StickPose['phase'], base: Base, L: AD, R: AD, extra?: Extra): Frame {
  const b = bodyFrame({ label, phase, ...base });
  const l = arm(b.shoulderL, L[0], L[1], -1, L[2] ?? 6, L[3] ?? L[2] ?? 6);
  const r = arm(b.shoulderR, R[0], R[1], 1, R[2] ?? 6, R[3] ?? R[2] ?? 6);
  const ex = typeof extra === 'function' ? extra(l, r) : extra ?? {};
  return { label, phase, ...base, armL: l.spec, armR: r.spec, ...ex };
}
/** Hip position that puts the neck at `neckPos` for a given pitch/lean. */
function hipFor(neckPos: V3, pitch = 0, lean = 0): V3 {
  const up: V3 = [Math.sin(rad(lean)) * Math.cos(rad(pitch)), Math.cos(rad(lean)) * Math.cos(rad(pitch)), Math.sin(rad(pitch))];
  return [neckPos[0] - up[0] * 66, neckPos[1] - up[1] * 66, neckPos[2] - up[2] * 66];
}

const STAND: Base = { hip: [0, STAND_HIP_Y, 0], legL: { ankle: [-14, ANKLE_H, 0] }, legR: { ankle: [14, ANKLE_H, 0] } };
const BAR = '#929B94';

// ---------------------------------------------------------------- standing curl family
function standCurl(o: { prop: 'barbell' | 'dumbbell'; ab: number; top: number; topA1?: number; botA?: number; mid?: number }): Frame[] {
  const botA = o.botA ?? 2;
  const topA1 = o.topA1 ?? 14;
  const ex: Partial<Frame> = { prop: o.prop };
  const frames = [F('Arms Extended', 'Setup', STAND, [botA, botA, o.ab], [botA, botA, o.ab], ex),
    F('Peak Contraction', 'Concentric', STAND, [topA1, o.top, o.ab], [topA1, o.top, o.ab], ex)];
  return frames;
}

LIB.push(
  {
    id: 'standing-barbell-curl', name: 'Standing Barbell Bicep Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Barbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Barbell Curl', 'Straight Bar Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms', 'shoulders'] },
    start: 'Stand tall with feet hip-width apart, holding a straight barbell with an underhand grip just outside your thighs. Arms hang straight down, elbows pinned at your sides.',
    steps: ['Squeeze the bar and curl it forward and up, keeping your upper arms still.', 'Continue until the bar reaches about collarbone height and your biceps are fully shortened.', 'Pause briefly, then lower the bar along the same arc over 2–3 seconds until your elbows are almost locked out.'],
    technique: ['Keep your elbows glued beside your ribs; let them drift forward only a little at the top.', 'Hold a firm, tall posture with ribs down and glutes lightly braced so the torso never swings.', 'Keep wrists neutral and in line with the forearms rather than curling them back.'],
    breathing: 'Exhale as you curl the bar up; inhale as you lower it under control.',
    mistakes: ['Swinging the hips and leaning back to heave the bar up.', 'Letting the elbows travel far forward so the front delts take over.', 'Dropping the bar quickly and skipping the stretch at the bottom.', 'Using a load so heavy the range is cut to a half rep.'],
    safety: ['Use a weight you can curl without leaning back, to protect the lower back.', 'Keep a slight knee bend and avoid hyperextending the elbows at the bottom.'],
    sets: 3, reps: '8-12', rest: 75, related: ['ez-bar-curl', 'dumbbell-bicep-curl', 'drag-curl'],
    views: renderViews(standCurl({ prop: 'barbell', ab: 3, top: 148 })),
  },
  {
    id: 'ez-bar-curl', name: 'EZ-Bar Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'EZ Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['EZ Curl', 'Preacher-Free EZ Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Stand upright holding an EZ bar on its inner angled grips with palms facing up and slightly inward. The bar rests against your upper thighs and your elbows are tucked in.',
    steps: ['Curl the bar up by bending only at the elbows, driving your hands toward your shoulders.', 'Stop when your forearms are nearly vertical and the biceps feel fully contracted.', 'Lower the bar slowly to straight arms without letting it rest on your thighs.'],
    technique: ['The angled grip keeps your wrists in a slightly neutral angle, so grip the cambers evenly with both hands.', 'Keep shoulders down and back, not rolling forward as you curl.', 'Move the bar in a smooth arc and keep tension on the biceps for the whole rep.'],
    breathing: 'Breathe out through the curl and breathe in on the way down.',
    mistakes: ['Using momentum from the knees and back to start the rep.', 'Gripping the outer cambers so wide that the shoulders flare.', 'Shrugging the shoulders up during the lift.'],
    safety: ['Keep the core braced so the lower back does not arch as the bar rises.', 'Load plates evenly and use collars so the bar does not tilt.'],
    sets: 3, reps: '8-12', rest: 75, related: ['standing-barbell-curl', 'preacher-curl', 'reverse-curl'],
    views: renderViews(standCurl({ prop: 'barbell', ab: 2, top: 146 })),
  },
  {
    id: 'alternating-dumbbell-curl', name: 'Alternating Dumbbell Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Alternate DB Curl', 'Supinating Dumbbell Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms', 'shoulders'] },
    start: 'Stand tall with a dumbbell in each hand, arms at your sides and palms facing your thighs. Feet are hip-width and your elbows stay close to your torso.',
    steps: ['Curl one dumbbell up while rotating your palm to face the ceiling as it passes your hip.', 'Squeeze at the top with the forearm just short of vertical, then lower with control.', 'As the first arm nears the bottom, start the opposite arm and keep alternating sides.'],
    technique: ['Turn the palm up gradually through the lift, finishing fully supinated at the top.', 'Keep the resting arm still and the torso upright so one side does not borrow from the other.', 'Take a full second to lower each dumbbell so the eccentric does real work.'],
    breathing: 'Exhale on each curl; inhale as that arm lowers and the other begins.',
    mistakes: ['Twisting and swaying the torso toward the working arm.', 'Starting the next rep before the first arm has fully lowered.', 'Flaring the elbows out to the side.'],
    safety: ['Choose dumbbells that allow a strict form on the last rep rather than a heave.', 'Avoid locking the knees; keep a soft bend to protect the back.'],
    sets: 3, reps: '10-12 per arm', rest: 60, related: ['dumbbell-bicep-curl', 'hammer-curl', 'incline-dumbbell-curl'],
    views: renderViews([
      F('Both Arms Down', 'Setup', STAND, [2, 2, 6], [2, 2, 6], { prop: 'dumbbell' }),
      F('Left Arm Curled', 'Concentric', STAND, [14, 148, 6], [2, 2, 6], { prop: 'dumbbell' }),
      F('Right Arm Curled', 'Concentric', STAND, [2, 2, 6], [14, 148, 6], { prop: 'dumbbell' }),
    ]),
  },
  {
    id: 'hammer-curl', name: 'Hammer Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Neutral-Grip Dumbbell Curl'],
    muscles: { primary: ['biceps', 'forearms'], secondary: ['shoulders'] },
    start: 'Stand with a dumbbell in each hand and palms facing each other as if holding hammers. Arms hang beside your thighs with elbows tucked.',
    steps: ['Keeping the thumbs-up grip, bend your elbows and raise both dumbbells toward your shoulders.', 'Stop when your forearms are close to vertical, squeezing the upper arm.', 'Lower the weights slowly back to the sides without swinging.'],
    technique: ['Hold the neutral grip throughout; do not rotate the palms up.', 'Keep the wrists straight and stacked over the forearms.', 'Lead with your elbows staying fixed beside your ribs.'],
    breathing: 'Breathe out as you lift, breathe in on the lowering phase.',
    mistakes: ['Letting the dumbbells swing forward from hip drive.', 'Bending the wrists so the weight rolls back toward you.', 'Raising the shoulders during the curl.'],
    safety: ['Control the descent so the weights do not drag your shoulders forward.', 'Keep your torso tall instead of leaning back for extra reps.'],
    sets: 3, reps: '10-12', rest: 60, related: ['cross-body-hammer-curl', 'preacher-hammer-curl', 'hammer-wrist-curl'],
    views: renderViews(standCurl({ prop: 'dumbbell', ab: 2, top: 146, botA: 3 })),
  },
  {
    id: 'cross-body-hammer-curl', name: 'Cross-Body Hammer Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Cross Body Curl', 'Hammer Cross Curl'],
    muscles: { primary: ['biceps', 'forearms'], secondary: ['shoulders'] },
    start: 'Stand holding two dumbbells with neutral palms facing your thighs. Elbows stay tucked by your sides and your chest is tall.',
    steps: ['Curl one dumbbell up and across your body toward the opposite pec.', 'Squeeze at the top, keeping the upper arm still beside you.', 'Lower the weight along the same diagonal, then alternate with the other arm.'],
    technique: ['Only the forearm should travel across the body; the elbow stays pinned.', 'Keep shoulders square, without twisting the torso to meet the dumbbell.', 'Brace the glutes lightly and keep the neck neutral.'],
    breathing: 'Exhale as the dumbbell crosses up; inhale as it returns to your side.',
    mistakes: ['Letting the elbow swing across the body with the weight.', 'Rotating the shoulders to cheat the dumbbell up.', 'Rushing the lowering phase.'],
    safety: ['Use moderate weight so you can control the diagonal path.', 'Keep a soft knee bend and avoid leaning back.'],
    sets: 3, reps: '10-12 per arm', rest: 60, related: ['hammer-curl', 'alternating-dumbbell-curl', 'zottman-curl'],
    views: renderViews([
      F('Arms Down', 'Setup', STAND, [3, 3, 6], [3, 3, 6], { prop: 'dumbbell' }),
      F('Right Arm Across', 'Concentric', STAND, [3, 3, 6], [8, 146, 4, -48], { prop: 'dumbbell' }),
      F('Left Arm Across', 'Concentric', STAND, [8, 146, 4, -48], [3, 3, 6], { prop: 'dumbbell' }),
    ]),
  },
  {
    id: 'zottman-curl', name: 'Zottman Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Zottman Dumbbell Curl'],
    muscles: { primary: ['biceps', 'forearms'], secondary: ['shoulders'] },
    start: 'Stand holding dumbbells at your sides with palms facing forward (underhand). Elbows are close to your ribs.',
    steps: ['Curl both dumbbells up with palms facing you, as in a standard curl.', 'At the top, rotate your wrists so your palms face the floor.', 'Lower the dumbbells slowly in the overhand grip, then turn palms back up at the bottom to repeat.'],
    technique: ['Make the top-of-rep wrist rotation deliberate and without letting the elbows rise.', 'Use a lighter load than your regular curl, because the reverse lowering challenges the forearms.', 'Keep the lowering phase to 3 seconds.'],
    breathing: 'Exhale on the curl up, inhale while rotating and lowering.',
    mistakes: ['Swinging the weight up with the back.', 'Rotating the grip too early so the curl turns into a hammer curl.', 'Dropping the dumbbells on the way down.'],
    safety: ['Do not force the wrist rotation with a heavy weight.', 'Stop the set if you feel pain at the elbow or forearm.'],
    sets: 3, reps: '8-10', rest: 75, related: ['alternating-dumbbell-curl', 'reverse-curl', 'hammer-curl'],
    views: renderViews([
      F('Palms Up Start', 'Setup', STAND, [2, 2, 6], [2, 2, 6], { prop: 'dumbbell' }),
      F('Curl Top, Rotate Palms', 'Pause', STAND, [14, 148, 6], [14, 148, 6], { prop: 'dumbbell' }),
      F('Overhand Lowering', 'Eccentric', STAND, [8, 70, 6], [8, 70, 6], { prop: 'dumbbell' }),
    ]),
  },
  {
    id: 'reverse-curl', name: 'Reverse Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'EZ Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Reverse Barbell Curl', 'Overhand Curl'],
    muscles: { primary: ['biceps', 'forearms'], secondary: ['shoulders'] },
    start: 'Stand holding an EZ or straight bar with an overhand grip, hands about shoulder-width apart. Bar rests on your thighs with arms extended.',
    steps: ['Bend your elbows and lift the bar while keeping the knuckles facing up and forward.', 'Raise to about chin-to-chest height, holding wrists straight.', 'Lower slowly back to full arm extension.'],
    technique: ['Keep wrists locked in a neutral line; do not let them drop as the bar rises.', 'Elbows remain at your sides and the bar travels in a smooth arc.', 'Choose a lighter weight than standard curls, as the overhand grip limits load.'],
    breathing: 'Exhale as you curl; inhale as the bar descends.',
    mistakes: ['Letting the wrists extend or collapse under load.', 'Leaning back to compensate for a heavy bar.', 'Cutting the range short at the bottom.'],
    safety: ['Start light to protect forearm tendons while the grip adapts.', 'Avoid forcing a full wrist squeeze if the elbows or wrists feel sore.'],
    sets: 3, reps: '10-12', rest: 60, related: ['standing-barbell-curl', 'zottman-curl', 'reverse-wrist-curl'],
    views: renderViews(standCurl({ prop: 'barbell', ab: 3, top: 138 })),
  },
  {
    id: 'drag-curl', name: 'Drag Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Barbell',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Barbell Drag Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms', 'shoulders'] },
    start: 'Stand tall with a barbell in an underhand shoulder-width grip, bar against your thighs and elbows beside your ribs.',
    steps: ['Pull your elbows back behind your torso and slide the bar up along your body.', 'Keep the bar in contact with your torso until it reaches the lower chest.', 'Reverse the motion, dragging the bar back down your torso to the thighs.'],
    technique: ['The elbows travel backward, not forward, so the bar stays against your clothes the whole way.', 'Keep your chest lifted and shoulders back to avoid rounding.', 'Use less weight than a regular barbell curl.'],
    breathing: 'Breathe out as you drag the bar up; breathe in as you lower.',
    mistakes: ['Swinging the bar away from the body in an arc.', 'Rounding the shoulders forward as the elbows go back.', 'Overloading the bar so the path breaks down.'],
    safety: ['Keep your neck neutral and avoid jerking the shoulders back.', 'Use a smooth, slow tempo to protect the shoulder joint.'],
    sets: 3, reps: '8-10', rest: 75, related: ['standing-barbell-curl', 'ez-bar-curl', 'spider-curl'],
    views: renderViews([
      F('Bar At Thighs', 'Setup', STAND, [2, 2, 4], [2, 2, 4], { prop: 'barbell' }),
      F('Bar Dragged To Chest', 'Concentric', STAND, [-32, 125, 4], [-32, 125, 4], { prop: 'barbell' }),
    ]),
  },
  {
    id: 'resistance-band-curl', name: 'Resistance Band Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Resistance Band',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Band Bicep Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Stand on the middle of a resistance band with feet hip-width apart. Hold a handle or end of the band in each hand with palms forward and arms extended.',
    steps: ['Keep your upper arms still and curl both hands toward your shoulders against the band tension.', 'Pause at the top where the band is stretched most.', 'Lower slowly, resisting the band as it recoils.'],
    technique: ['Hold elbows pinned at your sides throughout.', 'Choose a band that makes the last two reps hard, and use a slow 3-second return.', 'Keep your wrists straight and your chest tall.'],
    breathing: 'Exhale as you curl up and inhale while the band pulls you down.',
    mistakes: ['Letting the band snap back in the lowering phase.', 'Standing on the band so loosely it slides out.', 'Swaying the torso for extra momentum.'],
    safety: ['Inspect the band for nicks before use and keep the foot firmly planted on it.', 'Keep your face clear of the band path in case it slips.'],
    sets: 3, reps: '12-20', rest: 45, related: ['standing-barbell-curl', 'hammer-curl', 'cable-bicep-curl'],
    views: renderViews([
      F('Band Taut, Arms Down', 'Setup', STAND, [2, 2, 5], [2, 2, 5], (l, r) => ({ scene: [seg([-12, 2, 0], l.wr, 2.4, CABLE), seg([12, 2, 0], r.wr, 2.4, CABLE)] })),
      F('Curl Top', 'Concentric', STAND, [14, 148, 5], [14, 148, 5], (l, r) => ({ scene: [seg([-12, 2, 0], l.wr, 2.4, CABLE), seg([12, 2, 0], r.wr, 2.4, CABLE)] })),
    ]),
  },
  {
    id: 'cable-bicep-curl', name: 'Cable Bicep Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Cable & Straight Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Low Pulley Curl', 'Cable Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Face a low pulley with a straight bar attached and take a step back. Hold the bar underhand at shoulder-width with arms extended and the cable under tension.',
    steps: ['Curl the bar up toward your upper chest while keeping your elbows by your sides.', 'Squeeze the biceps at the top without letting the elbows drift forward.', 'Lower the bar until arms are straight but the weight stack does not rest.'],
    technique: ['Cable tension is constant, so keep the descent slow and keep tension on the stack.', 'Stand with a small stagger or slight forward lean to counter the pull.', 'Keep wrists neutral.'],
    breathing: 'Exhale on the curl; inhale as you lower the bar.',
    mistakes: ['Rocking back to take the load off the biceps.', 'Allowing the stack to touch down between reps.', 'Letting the elbows travel forward past the torso.'],
    safety: ['Check that the attachment is clipped securely before loading.', 'Keep a split stance for balance if using heavier weights.'],
    sets: 3, reps: '10-15', rest: 60, related: ['standing-barbell-curl', 'bayesian-cable-curl', 'ez-bar-curl'],
    views: renderViews([
      F('Arms Extended', 'Setup', STAND, [4, 4, 3], [4, 4, 3], (l, r) => ({ scene: [post(0, 70), seg(l.wr, r.wr, 3.5, BAR), cable([0, 10, 70], mid(l.wr, r.wr))] })),
      F('Peak Contraction', 'Concentric', STAND, [14, 148, 3], [14, 148, 3], (l, r) => ({ scene: [post(0, 70), seg(l.wr, r.wr, 3.5, BAR), cable([0, 10, 70], mid(l.wr, r.wr))] })),
    ]),
  },
);

// ---------------------------------------------------------------- seated / supported biceps
const shMid = (b: Base): V3 => {
  const bf = bodyFrame({ label: '', phase: 'Setup', ...b });
  return mid(bf.shoulderL, bf.shoulderR);
};
/** A dumbbell drawn as scenery (for single-arm work; prop:'dumbbell' draws one in BOTH hands). */
const dbSeg = (w: V3): SceneSeg[] => [
  seg([w[0] - 7, w[1], w[2]], [w[0] + 7, w[1], w[2]], 3, BAR),
  seg([w[0] - 8, w[1] - 5, w[2]], [w[0] - 8, w[1] + 5, w[2]], 4, '#B7F36B'),
  seg([w[0] + 8, w[1] - 5, w[2]], [w[0] + 8, w[1] + 5, w[2]], 4, '#B7F36B'),
];
const SEATED_LEGS = (hw = 14, z = 38): Pick<Base, 'legL' | 'legR'> => ({ legL: { ankle: [-hw, ANKLE_H, z], pole: [-0.2, 0, 1] }, legR: { ankle: [hw, ANKLE_H, z], pole: [0.2, 0, 1] } });

// incline curl: bench back 55 deg from the floor -> torso 35 deg behind vertical
const INC: Base = { hip: [0, 40, 0], pitch: -35, ...SEATED_LEGS(14, 36) };
const incScene = (): SceneSeg[] => [
  seg([0, 30, -8], [0, 30, 20], 26),
  seg([0, 26, -14], [0, 108, -66], 26),
  seg([0, 0, -6], [0, 24, -6], 5),
  seg([0, 0, -46], [0, 60, -46], 5),
];
const incFrame = (label: string, ph: StickPose['phase'], bot: boolean, ab = 8) =>
  F(label, ph, INC, bot ? [-8, -8, ab] : [-4, 142, ab], bot ? [-8, -8, ab] : [-4, 142, ab], { prop: 'dumbbell', scene: incScene() });

// preacher geometry
const PRE: Base = { hip: [0, 46, 0], pitch: 12, ...SEATED_LEGS(14, 36) };
const PRE_A = 40;
function preScene(machine = false): SceneSeg[] {
  const s = shMid(PRE);
  const d: V3 = dir(PRE_A);
  const p: V3 = [0, Math.sin(rad(PRE_A)), Math.cos(rad(PRE_A))];
  const c = add(s, mul(p, -15));
  const a = add(c, mul(d, 6));
  const b = add(c, mul(d, 62));
  const out: SceneSeg[] = [seg([0, 30, -8], [0, 30, 18], 26), seg([0, 0, -2], [0, 24, -2], 5), seg(a, b, 28), seg([0, 0, b[2] + 2], [0, b[1] - 8, b[2] + 2], 6)];
  if (machine) out.push(seg([0, 0, 14], [0, 40, 14], 6));
  return out;
}
const preFrame = (label: string, ph: StickPose['phase'], top: boolean, extra: Extra, ab = 6) => F(label, ph, PRE, top ? [PRE_A + 4, 160, ab] : [PRE_A, PRE_A - 6, ab], top ? [PRE_A + 4, 160, ab] : [PRE_A, PRE_A - 6, ab], extra);

LIB.push(
  {
    id: 'incline-dumbbell-curl', name: 'Incline Dumbbell Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell & Incline Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Incline Curl', 'Seated Incline Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms', 'shoulders'] },
    start: 'Sit back on a bench set to 55-60 degrees with a dumbbell in each hand. Let your arms hang straight down behind the line of your torso, palms facing forward, with shoulders pinned to the pad.',
    steps: ['Without moving your upper arms, curl both dumbbells up, turning the palms to the ceiling.', 'Stop when the forearms reach vertical and the biceps are fully squeezed.', 'Lower slowly into the deep stretch with arms hanging straight down.'],
    technique: ['Keep your head and back flat on the pad so the shoulder does not roll forward.', 'Let the arms hang behind your torso to lengthen the long head of the biceps.', 'Use lighter weights than standing curls, since the stretch is greater.'],
    breathing: 'Exhale as the dumbbells curl up; inhale as you lower into the stretch.',
    mistakes: ['Lifting the elbows forward and bringing the front delts into the movement.', 'Sitting up off the pad to shorten the range.', 'Dropping the weights quickly out of the stretch.'],
    safety: ['Lower under control; the shoulders are under stretch at the bottom of the rep.', 'Choose a bench angle that does not make the shoulders feel strained.'],
    sets: 3, reps: '8-12', rest: 75, related: ['alternating-dumbbell-curl', 'spider-curl', 'bayesian-cable-curl'],
    views: renderViews([incFrame('Arms Hanging Back', 'Setup', true), incFrame('Full Contraction', 'Concentric', false)]),
  },
  {
    id: 'preacher-curl', name: 'Preacher Curl (EZ Bar)', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'EZ Bar & Preacher Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['EZ-Bar Preacher Curl', 'Scott Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Sit at a preacher bench with your chest against the top of the pad and the backs of your upper arms resting on it. Hold an EZ bar with an underhand grip and arms nearly straight.',
    steps: ['Curl the bar upward in an arc until your forearms are almost vertical.', 'Squeeze the biceps for a beat at the top without lifting your elbows off the pad.', 'Lower the bar slowly until your elbows are almost straight, keeping the stretch.'],
    technique: ['Keep armpits snug against the top of the pad and the whole upper arm on the surface.', 'Stop just short of lockout at the bottom to keep tension on the muscle.', 'Control the descent for a full 3 seconds.'],
    breathing: 'Exhale as you curl up; inhale while lowering.',
    mistakes: ['Bouncing out of the bottom with a fast drop.', 'Lifting the elbows or rear end to get the bar up.', 'Fully locking the elbows at the bottom with heavy load.'],
    safety: ['Avoid dropping into full elbow lockout under heavy load, which can strain the biceps tendon.', 'Use a spotter or hand-off for a loaded bar and keep collars on.'],
    sets: 3, reps: '8-12', rest: 75, related: ['dumbbell-preacher-curl', 'machine-preacher-curl', 'ez-bar-curl'],
    views: renderViews([preFrame('Arms Extended On Pad', 'Setup', false, { prop: 'barbell', scene: preScene() }), preFrame('Top Of Curl', 'Concentric', true, { prop: 'barbell', scene: preScene() })]),
  },
  {
    id: 'dumbbell-preacher-curl', name: 'Dumbbell Preacher Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell & Preacher Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Single-Arm Preacher Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Sit at a preacher bench and rest the back of one upper arm on the pad with a dumbbell held underhand and the arm nearly straight. Your free hand holds the pad for stability.',
    steps: ['Curl the dumbbell up until the forearm approaches vertical.', 'Squeeze and hold for a beat at the top.', 'Lower slowly to a full stretch before the next rep, then switch arms.'],
    technique: ['Keep the working elbow against the pad and the shoulder down.', 'Work each arm independently to correct strength differences.', 'Rotate the pinkie slightly up at the top for an extra squeeze.'],
    breathing: 'Breathe out as you lift and in as you lower.',
    mistakes: ['Raising the upper arm off the pad as the weight comes up.', 'Letting the dumbbell drop fast at the bottom.', 'Twisting the torso to help the lift.'],
    safety: ['Stop short of locking the elbow under load.', 'Pick a dumbbell you can control through a full 3-second descent.'],
    sets: 3, reps: '10-12 per arm', rest: 60, related: ['preacher-curl', 'preacher-hammer-curl', 'concentration-curl'],
    views: renderViews([
      F('Arm Extended On Pad', 'Setup', PRE, [PRE_A, PRE_A - 6, 6], [PRE_A, PRE_A - 6, 6], (l, r) => ({ scene: [...preScene(), ...dbSeg(r.wr)] })),
      F('Top Of Curl', 'Concentric', PRE, [PRE_A, PRE_A - 6, 6], [PRE_A + 4, 160, 6], (l, r) => ({ scene: [...preScene(), ...dbSeg(r.wr)] })),
    ]),
  },
  {
    id: 'preacher-hammer-curl', name: 'Preacher Hammer Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell & Preacher Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Neutral-Grip Preacher Curl'],
    muscles: { primary: ['biceps', 'forearms'], secondary: ['shoulders'] },
    start: 'Sit with your chest against the preacher pad and your upper arms resting on it. Hold two dumbbells with palms facing each other and arms nearly extended.',
    steps: ['Curl both dumbbells up in a neutral grip, thumbs toward the ceiling.', 'Stop when the forearms are close to vertical and squeeze.', 'Lower under control until the elbows are almost straight.'],
    technique: ['Keep wrists in line with the forearm to emphasize the brachialis and brachioradialis.', 'Hold the entire upper arm on the pad for the whole rep.', 'Go lighter than a regular preacher curl.'],
    breathing: 'Exhale on the lift; inhale on the lower.',
    mistakes: ['Lifting the elbows off the pad.', 'Turning the hands to a supinated grip mid-rep.', 'Dropping into the bottom without control.'],
    safety: ['Avoid forcing the last few degrees of elbow extension under heavy load.', 'Keep your seat height so the armpits sit at the top of the pad.'],
    sets: 3, reps: '8-12', rest: 60, related: ['hammer-curl', 'dumbbell-preacher-curl', 'preacher-curl'],
    views: renderViews([preFrame('Arms Extended On Pad', 'Setup', false, { prop: 'dumbbell', scene: preScene() }, 2), preFrame('Neutral Grip Top', 'Concentric', true, { prop: 'dumbbell', scene: preScene() }, 2)]),
  },
  {
    id: 'machine-preacher-curl', name: 'Machine Preacher Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Machine',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Preacher Curl Machine', 'Selectorized Biceps Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Adjust the seat so your armpits sit at the top of the pad. Grip the handles underhand with your upper arms resting on the pad and arms almost straight.',
    steps: ['Curl the handles toward your shoulders until the forearms reach vertical.', 'Squeeze at the top without lifting the elbows.', 'Let the handles return slowly until your arms are nearly straight again.'],
    technique: ['Line the elbows with the machine pivot point so the cam works as designed.', 'Keep your chest on the pad and your shoulders low.', 'Take a controlled 3-second lowering phase.'],
    breathing: 'Exhale as you curl; inhale as you lower the handles.',
    mistakes: ['Leaning back off the pad.', 'Letting the weight stack crash at the bottom.', 'Setting the seat too low so the shoulders hunch up.'],
    safety: ['Set the seat before loading and keep your feet firmly on the floor.', 'Avoid hard lockout at the end of each rep.'],
    sets: 3, reps: '10-15', rest: 60, related: ['preacher-curl', 'cable-bicep-curl', 'dumbbell-preacher-curl'],
    views: (() => {
      const piv: V3 = [0, 60, 30];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, PRE, top ? [PRE_A + 4, 160, 4] : [PRE_A, PRE_A - 6, 4], top ? [PRE_A + 4, 160, 4] : [PRE_A, PRE_A - 6, 4], (l, r) => ({ scene: [...preScene(true), seg(piv, mid(l.wr, r.wr), 6)] }));
      return renderViews([mk('Arms Extended', 'Setup', false), mk('Handles At Shoulders', 'Concentric', true)]);
    })(),
  },
  {
    id: 'concentration-curl', name: 'Concentration Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Dumbbell & Flat Bench',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Curl', aliases: ['Seated Concentration Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Sit on the edge of a bench with feet wide. Lean forward and rest the back of your working upper arm against your inner thigh, holding a dumbbell hanging straight down.',
    steps: ['Curl the dumbbell toward your shoulder, turning the palm up as it rises.', 'Squeeze the biceps hard at the top for a count.', 'Lower slowly until the arm is straight, then repeat before switching sides.'],
    technique: ['Keep the elbow braced on the thigh and the shoulder stable.', 'Let the hanging arm stay perpendicular to the floor.', 'Rest your free hand on your other thigh or knee for support.'],
    breathing: 'Exhale as the dumbbell rises, inhale as it lowers.',
    mistakes: ['Pulling the elbow off the thigh to swing the weight.', 'Rotating the torso upward during the curl.', 'Rushing through the pause at the top.'],
    safety: ['Keep your back flat rather than rounded while leaning forward.', 'Use a manageable weight so the shoulder does not rotate.'],
    sets: 3, reps: '10-12 per arm', rest: 60, related: ['dumbbell-preacher-curl', 'incline-dumbbell-curl', 'dumbbell-bicep-curl'],
    views: (() => {
      const base: Base = { hip: [0, 44, 0], pitch: 50, legL: { ankle: [-30, ANKLE_H, 34], pole: [-1, 0, 0.4] }, legR: { ankle: [30, ANKLE_H, 34], pole: [1, 0, 0.4] } };
      const scene = (r: Arm): SceneSeg[] => [seg([-24, 38, 0], [24, 38, 0], 18), seg([-20, 0, 0], [-20, 32, 0], 5), seg([20, 0, 0], [20, 32, 0], 5), ...dbSeg(r.wr)];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => {
        const b = bodyFrame({ label, phase: ph, ...base });
        const r = arm(b.shoulderR, 0, top ? 0 : 0, 1, -3, -3);
        void r;
        return F(label, ph, base, [0, 0, 0], top ? [0, 142, -3] : [0, 4, -3], (l, rr) => ({
          armL: reach([-17, 52, 24], [-0.6, -0.3, -0.5]), scene: scene(rr),
        }));
      };
      return renderViews([mk('Arm Hanging', 'Setup', false), mk('Peak Squeeze', 'Concentric', true)], { frontTilt: 0.3 });
    })(),
  },
  {
    id: 'bayesian-cable-curl', name: 'Bayesian Cable Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'Cable & D-Handle',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Behind-The-Body Cable Curl', 'Single-Arm Bayesian Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Set a cable at the lowest pulley and face away from the stack. Take a staggered stance, hold the handle in one hand with the arm extended behind your torso and the cable taut.',
    steps: ['Curl the handle forward and up, keeping your elbow behind or at your torso line.', 'Squeeze the biceps at the top, forearm near vertical.', 'Lower slowly back into the stretched position behind your body.'],
    technique: ['The arm starts behind the body, so the biceps are lengthened under load.', 'Keep the elbow close to your side and avoid swinging it forward.', 'Use a slight forward lean and a stable stagger for balance.'],
    breathing: 'Exhale as you curl up; inhale on the slow return.',
    mistakes: ['Letting the stack rest between reps and losing the stretch.', 'Letting the elbow swing far forward in front of the torso.', 'Standing too close to the tower, shortening the stretch.'],
    safety: ['Keep a firm grip and a balanced stance so the cable cannot pull you off-balance.', 'Do not force the stretch if the front of your shoulder feels pinched.'],
    sets: 3, reps: '10-15 per arm', rest: 60, related: ['incline-dumbbell-curl', 'cable-bicep-curl', 'spider-curl'],
    views: (() => {
      const base: Base = { hip: [0, 80, 0], pitch: 8, legL: { ankle: [-14, ANKLE_H, 20], pole: [-0.1, 0, 1] }, legR: { ankle: [14, ANKLE_H, -14], pole: [0.1, 0, 1] } };
      const P: V3 = [14, 10, -66];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, base, [0, 22, 6], top ? [-12, 142, 5] : [-44, -44, 5], (l, r) => ({ scene: [post(14, -66), cable(P, r.wr)] }));
      return renderViews([mk('Arm Behind Torso', 'Setup', false), mk('Top Of Curl', 'Concentric', true)]);
    })(),
  },
  {
    id: 'spider-curl', name: 'Spider Curl', group: 'Biceps', secondaryGroups: ['Forearms'], equipment: 'EZ Bar & Incline Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Prone Incline Curl'],
    muscles: { primary: ['biceps'], secondary: ['forearms'] },
    start: 'Lie chest-down on an incline bench set at about 45 degrees, with arms hanging straight down in front of the bench. Grip an EZ bar underhand.',
    steps: ['Curl the bar up without letting your upper arms swing back toward the bench.', 'Squeeze the biceps at the top with forearms near vertical.', 'Lower slowly until your arms hang straight down again.'],
    technique: ['Gravity pulls the weight straight down, so the biceps work hardest at the top.', 'Keep your chest and stomach pressed to the pad.', 'Do not allow the bar to touch the bench at the bottom.'],
    breathing: 'Exhale on the curl up and inhale while lowering.',
    mistakes: ['Lifting the chest off the pad to throw the bar up.', 'Allowing elbows to drift back during the curl.', 'Using a weight so heavy the hips bounce.'],
    safety: ['Set the bench so the bar clears the front of the pad at the bottom.', 'Keep your neck in line with your spine and avoid craning your head up.'],
    sets: 3, reps: '10-12', rest: 75, related: ['incline-dumbbell-curl', 'preacher-curl', 'concentration-curl'],
    views: (() => {
      const base: Base = { hip: [0, 72, -10], pitch: 45, legL: { ankle: [-14, ANKLE_H, -38], pole: [-0.1, 0.2, 1] }, legR: { ankle: [14, ANKLE_H, -38], pole: [0.1, 0.2, 1] } };
      const scene = (): SceneSeg[] => [seg([0, 44, -18], [0, 78, 16], 26), seg([0, 0, -18], [0, 36, -18], 5), seg([0, 0, 14], [0, 68, 14], 5), seg([0, 2, -30], [0, 2, 20], 4)];
      const ex = { prop: 'barbell' as const, scene: scene() };
      return renderViews([F('Arms Hanging', 'Setup', base, [3, 3, 4], [3, 3, 4], ex), F('Full Contraction', 'Concentric', base, [0, 152, 4], [0, 152, 4], ex)], { frontTilt: 0.3 });
    })(),
  },
);

// ---------------------------------------------------------------- triceps
const SUP_LEGS: Pick<Base, 'legL' | 'legR'> = { legL: { ankle: [-16, ANKLE_H, 46], pole: [-0.3, 0, 1] }, legR: { ankle: [16, ANKLE_H, 46], pole: [0.3, 0, 1] } };
const SUPINE: Base = { hip: [0, 44, 0], pitch: -90, ...SUP_LEGS };
const supBench = (): SceneSeg[] => bench([0, 24, -100], [0, 24, 16], 28);
const skullFrames = (prop: 'barbell' | 'dumbbell', ab: number, abLow = ab, low = 300): Frame[] => {
  const ex: Partial<Frame> = { prop, scene: supBench() };
  return [F('Arms Locked Out', 'Setup', SUPINE, [190, 190, ab], [190, 190, ab], ex), F(prop === 'dumbbell' ? 'Dumbbells Beside Head' : 'Bar To Forehead', 'Eccentric', SUPINE, [190, low, ab, abLow], [190, low, ab, abLow], ex)];
};

const PD_BASE: Base = { ...STAND, pitch: 8 };
const PD_P: V3 = [0, 188, 52];
const pdFrame = (label: string, ph: StickPose['phase'], top: boolean, kind: 'rope' | 'straight' | 'vbar'): Frame => {
  const a2 = top ? 98 : 6;
  const ab1 = 3;
  const ab2 = kind === 'rope' ? (top ? 6 : 20) : kind === 'vbar' ? -20 : 3;
  return F(label, ph, PD_BASE, [4, a2, ab1, ab2], [4, a2, ab1, ab2], (l, r) =>
    kind === 'rope'
      ? { scene: [post(0, 52), cable(PD_P, l.wr), cable(PD_P, r.wr)] }
      : { scene: [post(0, 52), seg(l.wr, r.wr, 3.5, BAR), cable(PD_P, mid(l.wr, r.wr))] });
};

LIB.push(
  {
    id: 'skull-crushers', name: 'Lying Barbell Skull Crushers', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'Barbell & Flat Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Extension', aliases: ['Skull Crushers', 'Lying Triceps Extension', 'Nose Breakers'],
    muscles: { primary: ['triceps'], secondary: ['shoulders', 'forearms'] },
    start: 'Lie on a flat bench with feet planted and a barbell held above your chest in a shoulder-width overhand grip. Arms are straight and angled slightly back toward your head.',
    steps: ['Keep your upper arms still and bend only at the elbows, lowering the bar toward your forehead.', 'Stop when the bar is just above your forehead or slightly behind your head, keeping the elbows pointing at the ceiling.', 'Extend your elbows to press the bar back to the starting position and squeeze the triceps.'],
    technique: ['Keep the upper arms fixed; the bar travels in an arc as the elbows hinge.', 'Keep the elbows tucked rather than flaring wide.', 'Lower in 2-3 seconds and drive the bar up smoothly.'],
    breathing: 'Breathe in as you lower the bar; breathe out as you extend your arms.',
    mistakes: ['Letting the elbows flare so the movement becomes a press.', 'Dropping the bar fast to the head.', 'Lowering too far back, shifting load to the shoulders.', 'Arching the lower back off the bench.'],
    safety: ['Use a spotter or hand-off, since the bar travels near your face.', 'Start light and keep the elbows from locking aggressively on every rep.'],
    sets: 3, reps: '8-12', rest: 90, related: ['ez-bar-skull-crushers', 'dumbbell-skull-crushers', 'close-grip-bench-press'],
    views: renderViews(skullFrames('barbell', 2), { frontTilt: 0.6, sideShift: 10 }),
  },
  {
    id: 'ez-bar-skull-crushers', name: 'EZ-Bar Skull Crushers', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'EZ Bar & Flat Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Extension', aliases: ['EZ Bar Lying Triceps Extension'],
    muscles: { primary: ['triceps'], secondary: ['shoulders', 'forearms'] },
    start: 'Lie back on a flat bench holding an EZ bar on the inner angled grips with your palms tilted slightly inward. Press it up so arms are vertical above your shoulders.',
    steps: ['Bend your elbows to lower the bar in an arc toward the top of your forehead.', 'Pause when the forearms are a little past parallel to the floor.', 'Straighten your arms by pushing through the elbows without moving the upper arms.'],
    technique: ['The angled bar is easier on the wrists and elbows, so keep a firm neutral wrist angle.', 'Keep elbows narrow and fixed over the shoulders.', 'Brace the abs and keep the lower back close to the bench.'],
    breathing: 'Inhale during the lowering phase and exhale as you extend.',
    mistakes: ['Letting the elbows drift back over the head then pressing.', 'Using too much weight, so the elbows flare out.', 'Rushing the descent and bouncing the bar off the forehead.'],
    safety: ['Never skip a spotter on heavy sets, since the bar lowers toward your face.', 'Check collars and plate balance before each set.'],
    sets: 3, reps: '8-12', rest: 90, related: ['skull-crushers', 'dumbbell-skull-crushers', 'jm-press'],
    views: renderViews(skullFrames('barbell', 1, 0, 292), { frontTilt: 0.6, sideShift: 10 }),
  },
  {
    id: 'dumbbell-skull-crushers', name: 'Dumbbell Skull Crushers', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'Dumbbell & Flat Bench',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Both', category: 'Extension', aliases: ['Lying Dumbbell Triceps Extension'],
    muscles: { primary: ['triceps'], secondary: ['shoulders', 'forearms'] },
    start: 'Lie on a flat bench holding a dumbbell in each hand with palms facing each other, arms extended above your shoulders.',
    steps: ['Bend at the elbows to lower the dumbbells to either side of your head.', 'Stop when your forearms are about parallel to the floor or slightly past it.', 'Straighten your elbows to bring the dumbbells back over your shoulders.'],
    technique: ['Each arm works independently, which helps even out strength differences.', 'Keep your upper arms vertical and elbows pointing at the ceiling.', 'Lower with control to limit stress on the elbows.'],
    breathing: 'Breathe in on the way down and breathe out as you extend.',
    mistakes: ['Letting the dumbbells flare wide of the head.', 'Allowing the upper arms to travel back and forth.', 'Choosing a weight too heavy to control the lowering.'],
    safety: ['Keep a firm grip on the handles since they pass beside your head.', 'Get the dumbbells into position by kicking them up with your knees rather than swinging.'],
    sets: 3, reps: '10-12', rest: 75, related: ['skull-crushers', 'ez-bar-skull-crushers', 'tricep-kickback'],
    views: renderViews(skullFrames('dumbbell', 0, -8, 296), { frontTilt: 0.6, sideShift: 10 }),
  },
  {
    id: 'close-grip-bench-press', name: 'Close-Grip Bench Press', group: 'Triceps', secondaryGroups: ['Chest', 'Shoulders'], equipment: 'Barbell & Flat Bench',
    difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Press', aliases: ['CGBP', 'Narrow-Grip Bench Press'],
    muscles: { primary: ['triceps'], secondary: ['chest', 'shoulders'] },
    start: 'Lie on a flat bench with your eyes under the bar and feet planted. Grip the bar with hands about shoulder-width apart (no closer) and unrack it over your chest.',
    steps: ['Lower the bar to your lower chest with your elbows tucked about 30-45 degrees from your torso.', 'Touch the chest lightly without bouncing.', 'Press the bar back up, driving through your triceps until your arms are locked out.'],
    technique: ['Keep wrists stacked over elbows and the bar path straight over your wrists.', 'Pinch the shoulder blades together and keep them down on the bench.', 'Use a shoulder-width grip, because a very narrow grip stresses the wrists.'],
    breathing: 'Take a deep breath before lowering and exhale as you press through the sticking point.',
    mistakes: ['Using a grip so narrow that the wrists bend back.', 'Letting elbows flare wide so it becomes a normal bench.', 'Lifting the hips off the bench.', 'Bouncing the bar off the chest.'],
    safety: ['Always use safety arms or a spotter, particularly on heavy sets.', 'Make sure the bar is racked fully before letting go.'],
    sets: 4, reps: '6-10', rest: 120, related: ['barbell-bench-press', 'jm-press', 'skull-crushers', 'tricep-dips'],
    views: (() => {
      const sc = (): SceneSeg[] => [...supBench(), seg([-26, 0, -86], [-26, 64, -86], 5), seg([26, 0, -86], [26, 64, -86], 5)];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, SUPINE, [0, 0], [0, 0], {
        prop: 'barbell', scene: sc(),
        armL: reach(top ? [-9, 103, -56] : [-9, 57, -44], [-0.5, -0.6, 0.3]),
        armR: reach(top ? [9, 103, -56] : [9, 57, -44], [0.5, -0.6, 0.3]),
      });
      return renderViews([mk('Bar Over Chest', 'Setup', true), mk('Bar On Lower Chest', 'Eccentric', false)], { frontTilt: 0.6, sideShift: 10 });
    })(),
  },
  {
    id: 'jm-press', name: 'JM Press', group: 'Triceps', secondaryGroups: ['Chest', 'Shoulders'], equipment: 'Barbell & Flat Bench',
    difficulty: 'Advanced', type: 'Compound', location: 'Gym', category: 'Press', aliases: ['J.M. Press'],
    muscles: { primary: ['triceps'], secondary: ['chest', 'shoulders'] },
    start: 'Lie on a bench and unrack a barbell with a hands-just-inside-shoulder-width grip. Hold it over your upper chest with arms straight.',
    steps: ['Unlock the elbows and let them travel forward as the bar lowers toward your chin or upper chest.', 'Stop when your forearms are past vertical and the bar is a few inches from your throat.', 'Press the bar up and back toward the shoulders, extending your elbows by driving your triceps.'],
    technique: ['Keep the elbows pointing forward and slightly in, not flared.', 'The bar travels in a short arc between a close-grip press and a skull crusher.', 'Start with a light bar to learn the path.'],
    breathing: 'Inhale as you lower the bar and exhale as you extend.',
    mistakes: ['Flaring elbows out, turning it into a bench press.', 'Letting the bar drift toward the face instead of the upper chest.', 'Going heavy before learning the path.'],
    safety: ['Use a spotter and safety pins because the bar lowers near your neck.', 'Stop immediately if you feel elbow pain.'],
    sets: 3, reps: '6-10', rest: 120, related: ['close-grip-bench-press', 'ez-bar-skull-crushers', 'skull-crushers'],
    views: (() => {
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, SUPINE, [0, 0], [0, 0], {
        prop: 'barbell', scene: supBench(),
        armL: reach(top ? [-10, 103, -52] : [-10, 70, -60], [-0.5, 0.1, 0.9]),
        armR: reach(top ? [10, 103, -52] : [10, 70, -60], [0.5, 0.1, 0.9]),
      });
      return renderViews([mk('Arms Locked Out', 'Setup', true), mk('Bar Near Upper Chest', 'Eccentric', false)], { frontTilt: 0.6, sideShift: 10 });
    })(),
  },
  {
    id: 'tricep-pushdown', name: 'Cable Tricep Pushdown (V-Bar)', group: 'Triceps', secondaryGroups: [], equipment: 'Cable & V-Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Pushdown', aliases: ['V-Bar Pushdown', 'Triceps Pressdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms'] },
    start: 'Stand facing a high pulley with a V-bar attached. Grip the handles, tuck your elbows to your sides and bend them to 90 degrees with the bar at lower-chest height.',
    steps: ['Press the bar down by straightening your elbows until arms are fully extended.', 'Squeeze the triceps for a beat at the bottom.', 'Let the bar rise under control until your forearms are just above parallel.'],
    technique: ['The close angled grip keeps the wrists neutral and shifts load across the triceps.', 'Keep a slight forward lean and a tall chest; the elbows stay pinned.', 'Do not let the upper arms swing forward.'],
    breathing: 'Exhale as you press down, inhale as the bar returns.',
    mistakes: ['Letting the elbows drift forward and using shoulder momentum.', 'Leaning over the bar and using body weight to push down.', 'Only partially extending the elbows at the bottom.'],
    safety: ['Use a stable stance and avoid jerking heavy stacks.', 'Check the attachment clip before each set.'],
    sets: 3, reps: '10-15', rest: 60, related: ['rope-tricep-pushdown', 'straight-bar-tricep-pushdown', 'reverse-grip-tricep-pushdown'],
    views: renderViews([pdFrame('Elbows At 90 Degrees', 'Setup', true, 'vbar'), pdFrame('Arms Fully Extended', 'Concentric', false, 'vbar')]),
  },
  {
    id: 'rope-tricep-pushdown', name: 'Rope Tricep Pushdown', group: 'Triceps', secondaryGroups: [], equipment: 'Cable & Rope',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Pushdown', aliases: ['Rope Pushdown', 'Cable Rope Pressdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms'] },
    start: 'Face a high pulley with a rope attachment. Hold the ends with palms facing each other, elbows tucked in at your sides and forearms around parallel to the floor.',
    steps: ['Push the rope down, straightening your elbows.', 'At the bottom, spread the rope ends apart and squeeze your triceps.', 'Bring the rope back up slowly until the elbows reach roughly 90 degrees.'],
    technique: ['Splitting the rope at the bottom increases the triceps contraction.', 'Keep the elbows pinned; only the forearms should move.', 'Hold a slight forward hinge for stability.'],
    breathing: 'Breathe out on the press; breathe in as the rope rises.',
    mistakes: ['Swinging the torso to drive the weight.', 'Allowing the shoulders to roll forward.', 'Letting the rope yank the hands up at the top.'],
    safety: ['Use a weight that allows full lockout without body English.', 'Keep your wrists straight and stop if your elbows feel pain.'],
    sets: 3, reps: '10-15', rest: 60, related: ['tricep-pushdown', 'straight-bar-tricep-pushdown', 'overhead-cable-tricep-extension'],
    views: renderViews([pdFrame('Elbows At 90 Degrees', 'Setup', true, 'rope'), pdFrame('Rope Split At Lockout', 'Concentric', false, 'rope')]),
  },
  {
    id: 'straight-bar-tricep-pushdown', name: 'Straight-Bar Tricep Pushdown', group: 'Triceps', secondaryGroups: [], equipment: 'Cable & Straight Bar',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Pushdown', aliases: ['Straight Bar Pressdown', 'Cable Pushdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms', 'shoulders'] },
    start: 'Stand close to a high pulley with a straight bar. Hold it with an overhand grip at shoulder-width, upper arms against your torso and the bar near upper-chest height.',
    steps: ['Press the bar straight down until your elbows are completely extended.', 'Hold at the bottom for a second, with the bar at your thighs.', 'Return the bar up slowly until your forearms are slightly above parallel.'],
    technique: ['Overhand grip with the bar at shoulder-width lets you handle the heaviest loads of the pushdown family.', 'Keep your elbows fixed to your sides.', 'Keep your chest up and shoulders down.'],
    breathing: 'Exhale while pushing down and inhale as the bar comes back.',
    mistakes: ['Flaring the elbows out wide.', 'Pushing the bar out away from the body at the bottom.', 'Using hips and shoulders to heave heavy weight.'],
    safety: ['Brace your core and stand with a split stance if the stack is heavy.', 'Guide the bar back up carefully so it does not hit your chin.'],
    sets: 3, reps: '8-12', rest: 60, related: ['tricep-pushdown', 'rope-tricep-pushdown', 'reverse-grip-tricep-pushdown'],
    views: renderViews([pdFrame('Bar At Chest', 'Setup', true, 'straight'), pdFrame('Elbows Locked Out', 'Concentric', false, 'straight')]),
  },
  {
    id: 'reverse-grip-tricep-pushdown', name: 'Reverse-Grip Tricep Pushdown', group: 'Triceps', secondaryGroups: ['Forearms'], equipment: 'Cable & Straight Bar',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Pushdown', aliases: ['Underhand Pushdown', 'Supinated Pushdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms'] },
    start: 'Face a high pulley with a straight or EZ bar. Take an underhand (palms-up) grip at shoulder-width with elbows tucked at your sides and forearms parallel to the floor.',
    steps: ['Press the bar down until your arms are straight.', 'Squeeze at the bottom without letting your elbows move forward.', 'Return slowly to the start, keeping your wrists firm.'],
    technique: ['The palms-up grip shifts emphasis toward the medial head of the triceps.', 'Use a lighter load than overhand pushdowns because the wrists are in a weaker position.', 'Keep the forearms in line with the bar and the elbows close.'],
    breathing: 'Exhale on the press down and inhale as the bar rises.',
    mistakes: ['Overloading so the wrists collapse.', 'Letting the elbows creep forward at the top.', 'Letting the bar swing out from the body.'],
    safety: ['Start light to protect wrists and elbows.', 'Release the weight if your grip slips under tension.'],
    sets: 3, reps: '10-15', rest: 60, related: ['straight-bar-tricep-pushdown', 'tricep-pushdown', 'rope-tricep-pushdown'],
    views: renderViews([pdFrame('Underhand Bar At Chest', 'Setup', true, 'straight'), pdFrame('Elbows Locked Out', 'Concentric', false, 'straight')]),
  },
  {
    id: 'overhead-cable-tricep-extension', name: 'Overhead Cable Tricep Extension', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'Cable & Rope',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Extension', aliases: ['Cable Rope Overhead Extension', 'Standing Rope Overhead Extension'],
    muscles: { primary: ['triceps'], secondary: ['shoulders', 'abs'] },
    start: 'Attach a rope to a high pulley and face away from the stack. Step forward into a staggered stance, hold the rope behind your head with elbows pointing forward and bent.',
    steps: ['Extend your elbows to push the rope forward and overhead, keeping your upper arms still.', 'Lock out with the hands high above your head and squeeze the triceps.', 'Slowly bend the elbows to bring the rope back behind your head.'],
    technique: ['Keep the elbows tucked beside your ears and pointing ahead.', 'Lean slightly forward and keep your ribs down so the lower back does not arch.', 'The long head of the triceps is stretched in the bottom position, so control the descent.'],
    breathing: 'Exhale as you extend; inhale as the rope returns behind the head.',
    mistakes: ['Letting the elbows flare wide.', 'Arching the lower back as the arms extend.', 'Letting the stack pull the shoulders into a deep painful stretch.'],
    safety: ['Use a staggered stance so the pull does not tip you backward.', 'Do not push into a deep stretch if the shoulder feels tight or pinched.'],
    sets: 3, reps: '10-15', rest: 60, related: ['overhead-tricep-extension', 'seated-overhead-dumbbell-tricep-extension', 'rope-tricep-pushdown'],
    views: (() => {
      const base: Base = { hip: [0, 80, 0], pitch: 20, legL: { ankle: [-14, ANKLE_H, 22], pole: [-0.1, 0, 1] }, legR: { ankle: [14, ANKLE_H, -16], pole: [0.1, 0, 1] } };
      const P: V3 = [0, 178, -56];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, base, [160, top ? 172 : 320, -8, top ? -12 : -14], [160, top ? 172 : 320, -8, top ? -12 : -14], (l, r) => ({ scene: [post(0, -56), cable(P, l.wr), cable(P, r.wr)] }));
      return renderViews([mk('Rope Behind Head', 'Setup', false), mk('Arms Overhead', 'Concentric', true)]);
    })(),
  },
  {
    id: 'seated-overhead-dumbbell-tricep-extension', name: 'Seated Overhead Dumbbell Tricep Extension', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'Dumbbell & Upright Bench',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Extension', aliases: ['Two-Hand Seated Dumbbell Extension', 'Seated French Press'],
    muscles: { primary: ['triceps'], secondary: ['shoulders'] },
    start: 'Sit on a bench with a back support and hold one dumbbell upright with both hands cupped under the top plate. Press it overhead with arms straight and elbows close to your ears.',
    steps: ['Bend your elbows to lower the dumbbell behind your head in a controlled arc.', 'Lower until your forearms are about parallel with each other and you feel a deep triceps stretch.', 'Extend your elbows to press the dumbbell back overhead.'],
    technique: ['The back support lets you focus on the triceps without swaying.', 'Keep your elbows narrow and pointed at the ceiling.', 'Keep the head still; the dumbbell passes behind it.'],
    breathing: 'Inhale as the dumbbell lowers; exhale as you press up.',
    mistakes: ['Flaring the elbows out.', 'Arching the back against the support.', 'Bouncing out of the bottom position.'],
    safety: ['Hold the dumbbell with both hands and keep a firm grip, since it passes behind your head.', 'Use a weight you can control through the whole range.'],
    sets: 3, reps: '10-12', rest: 75, related: ['overhead-tricep-extension', 'overhead-cable-tricep-extension', 'dumbbell-skull-crushers'],
    views: (() => {
      const base: Base = { hip: [0, 46, 0], pitch: -3, ...SEATED_LEGS(14, 36) };
      const sc = (): SceneSeg[] => [seg([0, 30, -8], [0, 30, 18], 26), seg([0, 0, -2], [0, 24, -2], 5), seg([0, 40, -17], [0, 125, -21], 24), seg([0, 0, -22], [0, 30, -22], 5)];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, base, [180, top ? 180 : 322, -10, -14], [180, top ? 180 : 322, -10, -14], { prop: 'dumbbell', scene: sc() });
      return renderViews([mk('Dumbbell Overhead', 'Setup', true), mk('Dumbbell Behind Head', 'Eccentric', false)]);
    })(),
  },
  {
    id: 'single-arm-cable-tricep-extension', name: 'Single-Arm Cable Tricep Extension', group: 'Triceps', secondaryGroups: ['Forearms'], equipment: 'Cable & D-Handle',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Pushdown', aliases: ['One-Arm Cable Pushdown', 'Single-Arm Pushdown'],
    muscles: { primary: ['triceps'], secondary: ['forearms'] },
    start: 'Stand facing a high pulley with a single D-handle in one hand, elbow tucked beside your ribs and bent to about 90 degrees. Place your other hand on your hip or the cable tower.',
    steps: ['Press the handle down until your elbow is straight.', 'Squeeze the triceps at the bottom, keeping the shoulder down.', 'Return the handle up under control until the forearm is back at parallel.'],
    technique: ['Training one arm at a time keeps the torso from twisting; stay square to the tower.', 'Keep the working elbow pinned to the side.', 'Control the path of the handle so that it stays close to the body.'],
    breathing: 'Exhale as you press; inhale as the handle rises.',
    mistakes: ['Twisting or leaning the torso to push the handle.', 'Letting the working elbow slide forward.', 'Letting the stack slam at the top of the rep.'],
    safety: ['Brace your core and stand with a stable stance.', 'Keep the other hand supporting your balance to avoid twisting.'],
    sets: 3, reps: '10-15 per arm', rest: 60, related: ['tricep-pushdown', 'rope-tricep-pushdown', 'tricep-kickback'],
    views: (() => {
      const P: V3 = [18, 188, 52];
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, PD_BASE, [4, 20, 6], [4, top ? 98 : 6, 4], (l, r) => ({ scene: [post(0, 52), cable(P, r.wr), ...dbSeg(r.wr).slice(0, 1)] }));
      return renderViews([mk('Elbow At 90 Degrees', 'Setup', true), mk('Arm Locked Out', 'Concentric', false)]);
    })(),
  },
  {
    id: 'tricep-dips', name: 'Parallel Bar Tricep Dips', group: 'Triceps', secondaryGroups: ['Chest', 'Shoulders'], equipment: 'Bodyweight & Parallel Bars',
    difficulty: 'Intermediate', type: 'Compound', location: 'Gym', category: 'Dip', aliases: ['Tricep Dips', 'Parallel Bar Dips', 'Upright Dips'],
    muscles: { primary: ['triceps'], secondary: ['chest', 'shoulders'] },
    start: 'Support yourself on parallel bars with straight arms, shoulders over your hands and your torso as upright as possible. Bend your knees and cross your ankles behind you.',
    steps: ['Lower your body by bending your elbows backward, keeping them close to your sides.', 'Descend until your upper arms are about parallel to the floor.', 'Press through your palms and extend your elbows to return to the top.'],
    technique: ['A vertical torso and elbows tucked behind you emphasise the triceps over the chest.', 'Keep shoulders down, away from your ears, throughout the movement.', 'Control the descent for a count of 2-3 seconds.'],
    breathing: 'Breathe in on the way down and out as you press up.',
    mistakes: ['Leaning far forward, shifting load to the chest.', 'Dropping so deep that the shoulders roll forward.', 'Shrugging at the bottom and bouncing out.', 'Swinging the legs to get momentum.'],
    safety: ['Stop the descent where the shoulders feel comfortable and stable.', 'Use an assisted dip machine or bands if you cannot yet control a full rep.'],
    sets: 3, reps: '8-12', rest: 90, related: ['tricep-bench-dip', 'close-grip-bench-press', 'diamond-push-up'],
    views: (() => {
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => {
        const neck: V3 = top ? [0, 168, -2] : [0, 140, -2];
        const pitch = top ? 8 : 14;
        return F(label, ph, { hip: hipFor(neck, pitch), pitch, legL: { flex: -8, abd: 4, knee: 80 }, legR: { flex: -8, abd: 4, knee: 80 } }, [0, 0], [0, 0], {
          armL: reach([-22, 103, 0], [-0.3, 0.1, -1]), armR: reach([22, 103, 0], [0.3, 0.1, -1]),
          scene: [seg([-22, 100, -32], [-22, 100, 32], 6), seg([22, 100, -32], [22, 100, 32], 6), seg([-22, 0, -32], [-22, 100, -32], 6), seg([22, 0, -32], [22, 100, -32], 6), seg([-22, 0, 32], [-22, 100, 32], 6), seg([22, 0, 32], [22, 100, 32], 6)],
        });
      };
      return renderViews([mk('Arms Locked Out', 'Setup', true), mk('Upper Arms Parallel', 'Eccentric', false)]);
    })(),
  },
  {
    id: 'diamond-push-up', name: 'Diamond Push-Up', group: 'Triceps', secondaryGroups: ['Chest', 'Shoulders'], equipment: 'Bodyweight',
    difficulty: 'Intermediate', type: 'Compound', location: 'Home', category: 'Push-up', aliases: ['Close-Grip Push-Up', 'Triangle Push-Up'],
    muscles: { primary: ['triceps'], secondary: ['chest', 'shoulders', 'abs'] },
    start: 'Get into a high plank with your hands directly under your chest, thumbs and index fingers touching to form a diamond. Legs are straight, body is in one line from head to heels.',
    steps: ['Lower your chest toward your hands by bending your elbows, keeping them close to your ribs.', 'Touch the chest lightly to the back of your hands or stop just short of it.', 'Press the floor away to straighten your elbows and return to the plank.'],
    technique: ['Keep the elbows pointing back at about 45 degrees, not out to the sides.', 'Squeeze the glutes and abs so the hips do not sag.', 'Drop to your knees if you cannot hold a straight body line.'],
    breathing: 'Inhale as you lower your body, exhale as you push up.',
    mistakes: ['Letting the hips sag or pike up.', 'Flaring the elbows wide.', 'Letting the hands drift far in front of the chest.', 'Cutting the range short at the bottom.'],
    safety: ['Place hands so wrists are comfortable; if the wrists complain, turn the fingers slightly outward.', 'Stop if you feel pain in the elbows or wrists.'],
    sets: 3, reps: '8-15', rest: 75, related: ['push-up', 'close-grip-bench-press', 'tricep-dips'],
    views: (() => {
      const mk = (label: string, ph: StickPose['phase'], neckY: number) => {
        const p = (Math.acos((neckY - 3) / 150) * 180) / Math.PI;
        const hip: V3 = [0, 3 + 84 * Math.cos(rad(p)), -122 + 84 * Math.sin(rad(p))];
        return F(label, ph, { hip, pitch: p, legL: { flex: -p, abd: 2, knee: 0 }, legR: { flex: -p, abd: 2, knee: 0 }, neck: 0 }, [0, 0], [0, 0], {
          armL: reach([-3, 3, 14], [-0.6, 0.3, -1]), armR: reach([3, 3, 14], [0.6, 0.3, -1]),
        });
      };
      return renderViews([mk('Arms Locked Out', 'Setup', 64), mk('Chest To Hands', 'Eccentric', 26)], { frontTilt: 0.45, sideShift: 41 });
    })(),
  },
  {
    id: 'tricep-kickback', name: 'Dumbbell Tricep Kickback', group: 'Triceps', secondaryGroups: ['Shoulders'], equipment: 'Dumbbell & Flat Bench',
    difficulty: 'Beginner', type: 'Isolation', location: 'Both', category: 'Kickback', aliases: ['Tricep Kickback', 'Bent-Over Triceps Extension'],
    muscles: { primary: ['triceps'], secondary: ['shoulders', 'upper_back'] },
    start: 'Hinge forward at the hips with a flat back, one hand on a bench for support. Hold a dumbbell in the other hand with your upper arm parallel to your torso and the elbow bent to 90 degrees.',
    steps: ['Keeping your upper arm fixed, extend your elbow to swing the dumbbell straight back.', 'Fully straighten your arm and squeeze the triceps for a moment.', 'Bend the elbow slowly to return to 90 degrees without dropping the upper arm.'],
    technique: ['Pin the elbow high, in line with or above your back, and keep it stationary.', 'Maintain a flat back and neutral neck.', 'Use a light weight and focus on the squeeze.'],
    breathing: 'Exhale as you kick the weight back; inhale on the return.',
    mistakes: ['Swinging the dumbbell using the shoulder rather than the elbow.', 'Letting the upper arm sag toward the floor.', 'Rounding the back.'],
    safety: ['Keep the back flat and supported by the free hand.', 'Use light weights, since the lever is long and the movement is easy to cheat.'],
    sets: 3, reps: '12-15 per arm', rest: 60, related: ['dumbbell-skull-crushers', 'single-arm-cable-tricep-extension', 'seated-overhead-dumbbell-tricep-extension'],
    views: (() => {
      const base: Base = { hip: [0, 80, -12], pitch: 62, legL: { ankle: [-14, ANKLE_H, 18], pole: [-0.1, 0, 1] }, legR: { ankle: [14, ANKLE_H, -16], pole: [0.1, 0, 1] } };
      const sc = (): SceneSeg[] => bench([0, 32, 24], [0, 32, 92], 26);
      const mk = (label: string, ph: StickPose['phase'], top: boolean) => F(label, ph, base, [0, 0], [258, top ? 258 : 358, 4], (l, r) => ({
        armL: reach([-12, 50, 50], [-0.6, -0.3, -0.5]), scene: [...sc(), ...dbSeg(r.wr)],
      }));
      return renderViews([mk('Elbow Bent 90 Degrees', 'Setup', false), mk('Arm Fully Extended', 'Concentric', true)], { frontTilt: 0.3 });
    })(),
  },
);

// ---------------------------------------------------------------- forearms
const WC_BASE: Base = { hip: [0, 44, 0], pitch: 68, legL: { flex: 90, abd: 3, knee: 90 }, legR: { flex: 90, abd: 3, knee: 90 } };
const wcScene = (): SceneSeg[] => [seg([0, 36, -8], [0, 36, 14], 28), seg([0, 0, -2], [0, 30, -2], 5)];
const wcFrame = (label: string, ph: StickPose['phase'], y: number): Frame =>
  F(label, ph, WC_BASE, [0, 0], [0, 0], { prop: 'barbell', scene: wcScene(), armL: reach([-12, y, 56], [-0.7, 0, -0.7]), armR: reach([12, y, 56], [0.7, 0, -0.7]) });

LIB.push(
  {
    id: 'barbell-wrist-curl', name: 'Barbell Wrist Curl', group: 'Forearms', secondaryGroups: [], equipment: 'Barbell & Flat Bench',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Seated Wrist Curl', 'Palms-Up Wrist Curl'],
    muscles: { primary: ['forearms'], secondary: ['biceps'] },
    start: 'Sit on a bench with your feet flat and lean forward. Rest your forearms along your thighs, palms facing up, with your wrists hanging off the knees holding a light barbell.',
    steps: ['Let the bar roll down toward your fingertips, opening your hands slightly.', 'Close your fingers and curl the bar up by flexing only your wrists.', 'Squeeze the forearms at the top, then lower the bar slowly back to the start.'],
    technique: ['Your forearms stay fixed against the thighs; only the wrists move.', 'Use a light load and complete the full range from fingertip roll to full curl.', 'Keep the movement slow, around two seconds up and three down.'],
    breathing: 'Exhale as you curl the bar up; inhale on the way down.',
    mistakes: ['Lifting the forearms off the thighs to heave the bar.', 'Using too heavy a bar with a tiny range.', 'Bouncing the bar at the bottom.'],
    safety: ['Start with a light weight to protect wrists and tendons.', 'Stop if you feel sharp pain in the wrist or elbow.'],
    sets: 3, reps: '12-20', rest: 45, related: ['reverse-wrist-curl', 'behind-the-back-wrist-curl', 'hammer-wrist-curl'],
    views: renderViews([wcFrame('Wrists Lowered', 'Setup', 38), wcFrame('Wrists Curled Up', 'Concentric', 58)], { frontTilt: 0.2 }),
  },
  {
    id: 'reverse-wrist-curl', name: 'Reverse Wrist Curl', group: 'Forearms', secondaryGroups: [], equipment: 'Barbell & Flat Bench',
    difficulty: 'Beginner', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Wrist Extension', 'Palms-Down Wrist Curl'],
    muscles: { primary: ['forearms'], secondary: [] },
    start: 'Sit on a bench and rest your forearms on your thighs, palms facing down, wrists just past the knees. Hold a very light barbell in an overhand grip.',
    steps: ['Let your hands drop slightly so the bar lowers below the line of your forearms.', 'Extend your wrists upward, raising the back of your hands toward the ceiling.', 'Pause at the top, then slowly lower the bar back down.'],
    technique: ['Use a lighter weight than the palms-up curl, because the wrist extensors are smaller.', 'Keep your forearms pinned to your thighs throughout.', 'Move through a smooth, controlled arc without jerking.'],
    breathing: 'Breathe out as you raise the bar; breathe in as you lower it.',
    mistakes: ['Choosing a load that forces a lift from the elbows.', 'Rushing the descent.', 'Letting the forearms slide forward off the thighs.'],
    safety: ['Go light to protect the wrists and elbows.', 'Avoid forcing a deep stretch at the bottom if the wrist feels tight.'],
    sets: 3, reps: '15-20', rest: 45, related: ['barbell-wrist-curl', 'reverse-curl', 'hammer-wrist-curl'],
    views: renderViews([wcFrame('Hands Lowered', 'Setup', 42), wcFrame('Wrists Extended', 'Concentric', 60)], { frontTilt: 0.2 }),
  },
  {
    id: 'behind-the-back-wrist-curl', name: 'Behind-The-Back Barbell Wrist Curl', group: 'Forearms', secondaryGroups: [], equipment: 'Barbell',
    difficulty: 'Intermediate', type: 'Isolation', location: 'Gym', category: 'Curl', aliases: ['Standing Behind-The-Back Wrist Curl'],
    muscles: { primary: ['forearms'], secondary: ['biceps', 'shoulders'] },
    start: 'Stand tall holding a barbell behind your thighs with an underhand grip, hands shoulder-width apart and arms straight.',
    steps: ['Let the bar roll to your fingertips, then close your hands.', 'Curl your wrists to lift the bar up and slightly back, keeping your arms straight.', 'Lower slowly back to the starting position.'],
    technique: ['Hold your arms close to the body and keep the elbows locked at your sides.', 'Keep your chest tall and avoid bending your knees to cheat.', 'Use a lighter load and a full range.'],
    breathing: 'Exhale on the wrist curl and inhale as the bar descends.',
    mistakes: ['Swinging the bar using the legs or hips.', 'Bending the elbows to lift the bar.', 'Allowing the shoulders to round forward.'],
    safety: ['Keep the load light so the grip does not slip.', 'Place the bar on a rack to unload rather than dropping it.'],
    sets: 3, reps: '12-15', rest: 45, related: ['barbell-wrist-curl', 'reverse-wrist-curl', 'standing-barbell-curl'],
    views: renderViews([
      F('Bar At Fingertips', 'Setup', STAND, [-6, -6, 4], [-6, -6, 4], { prop: 'barbell' }),
      F('Wrists Curled', 'Concentric', STAND, [-6, -24, 4], [-6, -24, 4], { prop: 'barbell' }),
    ]),
  },
);
