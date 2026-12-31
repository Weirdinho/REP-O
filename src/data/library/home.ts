/**
 * Home training region (workout-generator upgrade, Dec 2026): bodyweight, band, kettlebell and dumbbell movements that need no gym.
 * They fill the gaps that made home sessions repetitive: low-impact conditioning, bodyweight hinges, floor work for the upper back,
 * band rows, and genuinely hard variations for advanced people. Written by hand from standard exercise practice.
 */
import { renderViews, seg, STAND_HIP_Y, ANKLE_H, type Frame, type V3, type SceneSeg, type LegSpec, type ViewOptions } from '../rig/rig.ts';
import type { LibraryExercise } from './builder.ts';

const LIB: LibraryExercise[] = [];
export default LIB;

type Ph = Frame['phase'];
const BAND = '#B7F36B';
const rad = (d: number) => (d * Math.PI) / 180;
const wr = (x: number, y: number, z: number): Partial<Frame> => ({ armL: { wrist: [-x, y, z] }, armR: { wrist: [x, y, z] } });
const hang = (flex = 0, abd = 6): Partial<Frame> => ({ armL: { flex, abd }, armR: { flex, abd } });
const feetW = (w = 14, z = 0): Partial<Frame> => ({ legL: { ankle: [-w, ANKLE_H, z], pole: [-0.2, 0, 1] }, legR: { ankle: [w, ANKLE_H, z], pole: [0.2, 0, 1] } });
const stand = (label: string, phase: Ph, x: Partial<Frame> = {}): Frame => ({ label, phase, hip: [0, STAND_HIP_Y, 0], pitch: 0, neck: 0, ...feetW(), ...x });
/** Straight body line from the ankles to the shoulders, facing the floor. `angle` is the line's height above horizontal. */
const line = (label: string, phase: Ph, angle: number, wrist: V3, x: Partial<Frame> = {}, ankle: [number, number] = [4, -77]): Frame => {
  const c = Math.cos(rad(angle)), s = Math.sin(rad(angle));
  const hip: V3 = [0, ankle[0] + 84 * s, ankle[1] + 84 * c];
  const leg = (side: number): LegSpec => ({ ankle: [side * 9, ankle[0], ankle[1]], pole: [0, -1, 0.2] });
  return { label, phase, hip, pitch: 90 - angle, neck: -4, legL: leg(-1), legR: leg(1), ...wr(...wrist), ...x };
};
const hinge = (label: string, phase: Ph, pitch: number, arms: (sh: V3) => Partial<Frame>): Frame => {
  const hip: V3 = [0, 80, -20];
  const sh: V3 = [0, hip[1] + 58 * Math.cos(rad(pitch)), hip[2] + 58 * Math.sin(rad(pitch))];
  return { label, phase, hip, pitch, neck: 0, ...feetW(), ...arms(sh) };
};
/** Lying face up, hips raised by `lift` degrees of torso tilt, feet flat at `footZ`. */
const bridge = (label: string, phase: Ph, lift: number, footZ: number, x: Partial<Frame> = {}): Frame => ({
  label, phase, hip: [0, 8 + 66 * Math.sin(rad(lift)), 0], pitch: -90 - lift, neck: 0,
  legL: { ankle: [-13, ANKLE_H, footZ], pole: [-0.1, 1, 0] }, legR: { ankle: [13, ANKLE_H, footZ], pole: [0.1, 1, 0] }, armL: { flex: 0, abd: 16 }, armR: { flex: 0, abd: 16 }, ...x,
});
/** Lying face down with the chest slightly lifted. */
const prone = (label: string, phase: Ph, arms: Partial<Frame>, legUp: [number, number] = [4, 4]): Frame => ({
  label, phase, hip: [0, 8, -10], pitch: 84, neck: -6, legL: { ankle: [-11, legUp[0], -93], pole: [0, -1, 0] }, legR: { ankle: [11, legUp[1], -93], pole: [0, -1, 0] }, ...arms,
});
/** Split stance: front foot `front`, back foot `back` [y, z]. Side 1 puts the right foot in front. */
const split = (label: string, phase: Ph, hipY: number, x: Partial<Frame> = {}, back: [number, number] = [8, -42], side: 1 | -1 = 1): Frame => {
  const f: LegSpec = { ankle: [side * 10, ANKLE_H, 28], pole: [0, 0, 1] };
  const b: LegSpec = { ankle: [side * -10, back[0], back[1]], pole: [0, -0.6, 1] };
  return { label, phase, hip: [0, hipY, -4], pitch: 6, neck: 0, legL: side === 1 ? b : f, legR: side === 1 ? f : b, armL: { flex: 14, abd: 18, elbow: 70 }, armR: { flex: 14, abd: 18, elbow: 70 }, ...x };
};
const CHAIR = (z: number): SceneSeg[] => [seg([-16, 42, z - 14], [16, 42, z - 14], 5), seg([-16, 42, z + 14], [16, 42, z + 14], 5), seg([0, 42, z - 16], [0, 42, z + 16], 7), seg([-14, 0, z - 14], [-14, 42, z - 14], 3), seg([14, 0, z + 14], [14, 42, z + 14], 3)];
const WALL = (z: number): SceneSeg[] => [seg([0, 0, z], [0, 205, z], 6)];
const STEP: SceneSeg[] = [seg([-26, 14, 24], [26, 14, 24], 26)];
const band = (a: V3, b: V3): SceneSeg => seg(a, b, 1.6, BAND);
const LOW: ViewOptions = { frontTilt: 0.5 };

type Text = Pick<LibraryExercise, 'start' | 'steps' | 'technique' | 'breathing' | 'mistakes' | 'safety' | 'sets' | 'reps' | 'rest' | 'related'> & { aliases?: string[] };
const add = (
  id: string, name: string, group: LibraryExercise['group'], secondaryGroups: LibraryExercise['secondaryGroups'], equipment: string, difficulty: LibraryExercise['difficulty'],
  type: LibraryExercise['type'], category: string, primary: LibraryExercise['muscles']['primary'], secondary: LibraryExercise['muscles']['secondary'], t: Text, frames: Frame[], opts?: ViewOptions,
) => LIB.push({ id, name, group, secondaryGroups, equipment, difficulty, type, location: 'Both', category, muscles: { primary, secondary }, ...t, views: renderViews(frames, opts) });

// ================================================================ CONDITIONING
add('march-in-place', 'March in Place', 'Full Body', ['Quadriceps', 'Abs & Core'], 'Bodyweight', 'Beginner', 'Compound', 'Conditioning', ['quads'], ['abs', 'calves', 'glutes'], {
  aliases: ['Marching', 'Low-Impact Cardio March'], start: 'Stand tall with feet hip-width apart, arms bent at your sides and eyes forward.',
  steps: ['Lift one knee towards hip height while the opposite arm swings forward.', 'Place that foot down softly and lift the other knee.', 'Keep alternating at a steady rhythm for the planned time.'],
  technique: ['Stay tall and avoid leaning back as the knee comes up.', 'Put each foot down quietly.', 'Move your arms to raise the pace without jumping.'],
  breathing: 'Breathe steadily; you should be able to speak in short sentences.', mistakes: ['Leaning back to lift the knee.', 'Stamping the feet down.'],
  safety: ['One foot stays on the floor the whole time, so this suits people avoiding jumps.', 'Hold a wall if your balance is unsteady.'], sets: 3, reps: '30-60 sec', rest: 30, related: ['high-knees', 'shadow-boxing', 'jumping-jack'],
}, [stand('Left Knee Up', 'Concentric', { legL: { flex: 80, knee: 85 }, armL: { flex: -18, abd: 8, elbow: 80 }, armR: { flex: 35, abd: 8, elbow: 80 } }), stand('Right Knee Up', 'Concentric', { legR: { flex: 80, knee: 85 }, armR: { flex: -18, abd: 8, elbow: 80 }, armL: { flex: 35, abd: 8, elbow: 80 } })]);
add('shadow-boxing', 'Shadow Boxing', 'Full Body', ['Shoulders', 'Abs & Core'], 'Bodyweight', 'Beginner', 'Compound', 'Conditioning', ['shoulders', 'abs'], ['obliques', 'triceps', 'calves'], {
  aliases: ['Air Boxing'], start: 'Stand with one foot slightly ahead of the other, knees soft, fists held near your chin and elbows close to your ribs.',
  steps: ['Punch straight ahead with one hand, turning your hips and shoulders into it.', 'Bring that hand back to your chin as the other hand punches.', 'Keep alternating at a brisk, controlled pace for the planned time.'],
  technique: ['Stop each punch just short of a locked elbow.', 'Turn from the hips, not only the shoulders.', 'Keep your knees soft and your heels light.'],
  breathing: 'Breathe out sharply with each punch.', mistakes: ['Snapping the elbows straight.', 'Dropping the hands between punches.'],
  safety: ['Slow down if your shoulders ache.', 'Check there is clear space at arm’s length around you.'], sets: 3, reps: '30-60 sec', rest: 30, related: ['march-in-place', 'high-knees', 'jumping-jack'],
}, [stand('Left Punch', 'Concentric', { twist: 25, armL: { flex: 88, abd: 4, elbow: 8 }, armR: { flex: 45, abd: 10, elbow: 130 } }), stand('Right Punch', 'Concentric', { twist: -25, armR: { flex: 88, abd: 4, elbow: 8 }, armL: { flex: 45, abd: 10, elbow: 130 } })]);
add('jumping-jack', 'Jumping Jack', 'Full Body', ['Calves', 'Shoulders'], 'Bodyweight', 'Beginner', 'Compound', 'Conditioning', ['calves', 'shoulders'], ['quads', 'glutes'], {
  aliases: ['Star Jump', 'Jumping Jacks'], start: 'Stand tall with your feet together and your arms by your sides.',
  steps: ['Jump your feet out wider than your shoulders while your arms swing overhead.', 'Jump your feet back together as your arms come down.', 'Repeat in a steady rhythm for the planned time.'],
  technique: ['Land on the balls of your feet with soft knees.', 'Keep your ribs down as the arms go up.'], breathing: 'Breathe in a regular rhythm, for example out on every second jump.',
  mistakes: ['Landing with straight knees.', 'Letting the arms stop at shoulder height.'], safety: ['Step out to one side at a time for a version without jumping.', 'Use a firm, even surface and wear shoes with some cushioning.'],
  sets: 3, reps: '30-45 sec', rest: 30, related: ['march-in-place', 'high-knees', 'skater-hop'],
}, [stand('Feet Together', 'Setup', { ...feetW(5), ...hang(0, 8) }), stand('Feet Wide, Arms Up', 'Concentric', { hip: [0, 80, 0], ...feetW(32), ...hang(0, 155) })]);
add('high-knees', 'High Knees', 'Full Body', ['Quadriceps', 'Abs & Core'], 'Bodyweight', 'Intermediate', 'Compound', 'Conditioning', ['quads', 'abs'], ['calves', 'hamstrings'], {
  aliases: ['Running in Place'], start: 'Stand tall with feet hip-width apart and arms bent, ready to run on the spot.',
  steps: ['Drive one knee up to hip height as you push off the other foot.', 'Switch legs quickly, landing on the balls of your feet.', 'Keep the pace even for the planned time.'],
  technique: ['Stay tall with your chest up.', 'Land softly under your hips.', 'Drive your arms in time with your legs.'], breathing: 'Breathe quickly but evenly; do not hold your breath.',
  mistakes: ['Leaning back as the knees rise.', 'Landing heavily on the heels.'], safety: ['Swap to March in Place if you need to avoid impact.', 'Stop if you feel sharp knee or shin pain.'], sets: 4, reps: '20-40 sec', rest: 30, related: ['march-in-place', 'mountain-climber', 'jumping-jack'],
}, [stand('Left Drive', 'Concentric', { hip: [0, 90, 0], legL: { flex: 95, knee: 95 }, legR: { ankle: [12, 6, -4], pole: [0, 0, 1] }, armL: { flex: -25, abd: 8, elbow: 90 }, armR: { flex: 45, abd: 8, elbow: 90 } }), stand('Right Drive', 'Concentric', { hip: [0, 90, 0], legR: { flex: 95, knee: 95 }, legL: { ankle: [-12, 6, -4], pole: [0, 0, 1] }, armR: { flex: -25, abd: 8, elbow: 90 }, armL: { flex: 45, abd: 8, elbow: 90 } })]);
const squatHands = (label: string, phase: Ph): Frame => ({ label, phase, hip: [0, 38, -22], pitch: 62, neck: -10, ...feetW(16, -10), ...wr(18, 2, 34) });
add('step-back-burpee', 'Step-Back Burpee', 'Full Body', ['Quadriceps', 'Chest', 'Abs & Core'], 'Bodyweight', 'Beginner', 'Compound', 'Conditioning', ['quads', 'abs'], ['shoulders', 'chest', 'glutes'], {
  aliases: ['Low-Impact Burpee', 'Squat Walkout'], start: 'Stand tall with feet shoulder-width apart and enough space behind you to stretch out.',
  steps: ['Bend your knees and place both hands on the floor in front of your feet.', 'Step one foot back, then the other, until you are in a high plank.', 'Step both feet back in towards your hands.', 'Stand up tall and repeat.'],
  technique: ['Brace your stomach before the feet leave the floor.', 'Keep your hips level in the plank.', 'Push through your whole foot to stand.'], breathing: 'Breathe in on the way down and out as you stand up.',
  mistakes: ['Letting the hips sag in the plank.', 'Rounding the back to reach the floor instead of bending the knees.'], safety: ['There is no jump, so it is easier on the joints than a full burpee.', 'Put your hands on a sturdy raised surface if your wrists or back complain.'],
  sets: 3, reps: '6-10', rest: 60, related: ['burpee', 'mountain-climber', 'march-in-place'],
}, [stand('Stand', 'Setup', hang(0, 8)), squatHands('Hands Down', 'Eccentric'), line('Step To Plank', 'Pause', 23, [18, 2, 53])]);
add('burpee', 'Burpee', 'Full Body', ['Chest', 'Quadriceps', 'Abs & Core'], 'Bodyweight', 'Intermediate', 'Compound', 'Conditioning', ['quads', 'chest', 'abs'], ['shoulders', 'triceps', 'glutes', 'calves'], {
  aliases: ['Burpees', 'Squat Thrust Jump'], start: 'Stand tall with feet shoulder-width apart and clear space around you.',
  steps: ['Drop into a squat and place your hands on the floor.', 'Jump your feet back into a high plank and lower into one push-up.', 'Press up and jump your feet back towards your hands.', 'Jump up with your arms overhead, then go straight into the next rep.'],
  technique: ['Keep your body in one line in the plank.', 'Land with soft knees every time.', 'Choose a pace you can hold for the whole set.'], breathing: 'Breathe out as you jump up; take a breath at the top if you need one.',
  mistakes: ['Letting the lower back sag when the feet land back.', 'Racing the first few reps and collapsing afterwards.'], safety: ['Use Step-Back Burpees if jumping bothers your knees, ankles or back.', 'Stop the set when your plank position breaks.'],
  sets: 3, reps: '6-12', rest: 75, related: ['step-back-burpee', 'mountain-climber', 'jump-squat'],
}, [squatHands('Hands Down', 'Eccentric'), line('Push-Up', 'Pause', 8, [22, 2, 53]), stand('Jump', 'Concentric', { hip: [0, 98, 0], legL: { ankle: [-12, 14, -2], pole: [0, 0, 1] }, legR: { ankle: [12, 14, -2], pole: [0, 0, 1] }, ...hang(150, 14) })]);
const skater = (label: string, s: 1 | -1): Frame => {
  const on: LegSpec = { ankle: [s * 30, ANKLE_H, 4], pole: [0, 0, 1] }, off: LegSpec = { ankle: [s * 44, 12, -30], pole: [0, -0.5, 1] };
  return { label, phase: 'Concentric', hip: [s * 20, 66, -8], pitch: 28, lean: s * -6, neck: 0, legR: s === 1 ? on : off, legL: s === 1 ? off : on, armL: { flex: s === 1 ? 55 : -30, abd: 10, elbow: 50 }, armR: { flex: s === 1 ? -30 : 55, abd: 10, elbow: 50 } };
};
add('skater-hop', 'Skater Hop', 'Full Body', ['Glutes', 'Quadriceps'], 'Bodyweight', 'Intermediate', 'Compound', 'Conditioning', ['glutes', 'quads'], ['calves', 'hamstrings', 'abs'], {
  aliases: ['Speed Skater', 'Lateral Bound'], start: 'Stand on one leg with a soft knee, chest slightly forward and the other foot off the floor behind you.',
  steps: ['Push off sideways and leap to the other foot.', 'Land softly on that leg and let the free leg sweep behind you.', 'Steady yourself for a moment, then push back the other way.'],
  technique: ['Land with your knee over your middle toes.', 'Sit your hips back slightly as you land.', 'Go for control first and distance second.'], breathing: 'Breathe out on each push.',
  mistakes: ['Letting the knee cave inwards on landing.', 'Bouncing off without control.'], safety: ['Step from side to side instead if you are avoiding impact.', 'Use a floor that is not slippery.'], sets: 3, reps: '20-40 sec', rest: 45, related: ['jump-squat', 'lateral-lunge', 'jumping-jack'],
}, [skater('Land Right', 1), skater('Land Left', -1)]);

// ================================================================ LEGS
add('bodyweight-split-squat', 'Bodyweight Split Squat', 'Quadriceps', ['Glutes', 'Hamstrings'], 'Bodyweight', 'Beginner', 'Compound', 'Lunge', ['quads', 'glutes'], ['hamstrings', 'calves'], {
  aliases: ['Static Lunge'], start: 'Take a long step forward and stay there, front foot flat and back heel lifted, with your body tall.',
  steps: ['Bend both knees and lower straight down until the back knee is just above the floor.', 'Pause briefly without resting on the floor.', 'Push through the front foot to rise, keeping your feet in place.'],
  technique: ['Go straight down like a lift, not forward.', 'Keep the front heel on the floor.', 'Finish all the reps on one side before you swap.'], breathing: 'Breathe in as you lower and out as you rise.',
  mistakes: ['Standing with both feet on one line and losing balance.', 'Pushing off the back foot.'], safety: ['Rest a hand on a wall for balance if you need to.', 'Lower only as far as your knees are comfortable.'], sets: 3, reps: '8-12 per side', rest: 60, related: ['bodyweight-reverse-lunge', 'chair-split-squat', 'forward-lunge'],
}, [split('Tall', 'Setup', 76), split('Low', 'Eccentric', 46)]);
add('bodyweight-reverse-lunge', 'Bodyweight Reverse Lunge', 'Quadriceps', ['Glutes', 'Hamstrings'], 'Bodyweight', 'Beginner', 'Compound', 'Lunge', ['quads', 'glutes'], ['hamstrings', 'calves', 'abs'], {
  aliases: ['Step-Back Lunge'], start: 'Stand tall with feet hip-width apart and hands on your hips or held in front of your chest.',
  steps: ['Step one foot back and lower until both knees are bent to about a right angle.', 'Keep most of your weight on the front foot.', 'Push through the front heel to bring the back foot forward and stand.'],
  technique: ['Step far enough back that your front shin stays close to upright.', 'Keep your hips square to the front.', 'Land the back foot softly.'], breathing: 'Breathe in as you step back and out as you stand.',
  mistakes: ['Taking a short step that pushes the front knee far forward.', 'Dropping the back knee onto the floor.'], safety: ['Stepping backwards is usually easier on the knees than stepping forwards.', 'Shorten the range if you feel knee discomfort.'], sets: 3, reps: '8-12 per side', rest: 60, related: ['bodyweight-split-squat', 'forward-lunge', 'reverse-lunge'],
}, [stand('Stand', 'Setup', { armL: { flex: 14, abd: 18, elbow: 70 }, armR: { flex: 14, abd: 18, elbow: 70 } }), split('Step Back', 'Eccentric', 46)]);
add('chair-split-squat', 'Rear-Foot-Raised Split Squat', 'Quadriceps', ['Glutes', 'Hamstrings'], 'Bodyweight & Chair', 'Intermediate', 'Compound', 'Lunge', ['quads', 'glutes'], ['hamstrings', 'calves', 'abs'], {
  aliases: ['Bodyweight Bulgarian Split Squat'], start: 'Stand a long step in front of a sturdy chair with the top of one foot resting on the seat behind you.',
  steps: ['Bend the front knee and lower your hips straight down.', 'Stop when the front thigh is close to parallel with the floor.', 'Drive through the front foot to rise.'],
  technique: ['Keep about nine-tenths of your weight on the front leg.', 'Lean your chest forward a little to share the work with your glutes.', 'Take three seconds to lower.'], breathing: 'Breathe in on the way down and out on the way up.',
  mistakes: ['Pushing off the back foot.', 'Standing so close to the chair that the front heel lifts.'], safety: ['Push the chair against a wall so it cannot slide.', 'Set up near something you can hold for balance.'], sets: 3, reps: '8-12 per side', rest: 75, related: ['bodyweight-split-squat', 'bulgarian-split-squat', 'shrimp-squat'],
}, [split('Tall', 'Setup', 78, { scene: CHAIR(-58) }, [48, -54]), split('Low', 'Eccentric', 50, { scene: CHAIR(-58) }, [48, -54])]);
add('bodyweight-step-up', 'Bodyweight Step-Up', 'Quadriceps', ['Glutes', 'Calves'], 'Bodyweight & Step', 'Beginner', 'Compound', 'Step-up', ['quads', 'glutes'], ['hamstrings', 'calves'], {
  aliases: ['Stair Step-Up'], start: 'Stand facing a stair or a solid step with one whole foot placed on it.',
  steps: ['Lean slightly forward and push through the raised foot to stand up on the step.', 'Touch the other foot down lightly at the top.', 'Lower the same foot slowly back to the floor and repeat.'],
  technique: ['Let the top leg do the work instead of springing off the floor.', 'Keep your knee in line with your toes.'], breathing: 'Breathe out as you step up and in as you lower.',
  mistakes: ['Bouncing off the bottom foot.', 'Letting the knee fall inwards.'], safety: ['Use the bottom stair with a handrail nearby, or a step that cannot slide or tip.', 'Pick a lower step if the knee feels uncomfortable.'], sets: 3, reps: '8-12 per side', rest: 60, related: ['bodyweight-reverse-lunge', 'dumbbell-step-up', 'bodyweight-split-squat'],
}, [stand('Foot On Step', 'Setup', { hip: [0, 82, -4], legR: { ankle: [10, 28, 24], pole: [0, 0, 1] }, legL: { ankle: [-10, ANKLE_H, -12], pole: [0, 0, 1] }, ...hang(10, 8), scene: STEP }), stand('Stand On Step', 'Concentric', { hip: [0, 110, 20], legR: { ankle: [10, 28, 22], pole: [0, 0, 1] }, legL: { ankle: [-10, 30, 20], pole: [0, 0, 1] }, ...hang(0, 8), scene: STEP })]);
add('jump-lunge', 'Jumping Lunge', 'Quadriceps', ['Glutes', 'Calves'], 'Bodyweight', 'Advanced', 'Compound', 'Jump', ['quads', 'glutes'], ['hamstrings', 'calves', 'abs'], {
  aliases: ['Split Jump', 'Alternating Jump Lunge'], start: 'Start at the bottom of a lunge with your chest tall and arms bent.',
  steps: ['Drive through both feet and jump straight up.', 'Swap your legs in the air.', 'Land softly in a lunge on the other side and sink with control before the next jump.'],
  technique: ['Land quietly with the front knee over the foot.', 'Keep your body tall in the air.', 'Stop when height or control drops.'], breathing: 'Breathe out on each jump and in as you land.',
  mistakes: ['Landing with a stiff front leg.', 'Rushing the next jump before you are stable.'], safety: ['Only use this once lunges and jump squats feel solid.', 'Avoid it with knee, ankle or hip pain.'], sets: 3, reps: '6-10 per side', rest: 90, related: ['jump-squat', 'forward-lunge', 'chair-split-squat'],
}, [split('Right Lunge', 'Eccentric', 48), split('In The Air', 'Concentric', 104, { legL: { ankle: [-10, 28, -16], pole: [0, 0, 1] }, legR: { ankle: [10, 28, 14], pole: [0, 0, 1] }, ...hang(40, 10) }), split('Left Lunge', 'Eccentric', 48, {}, [8, -42], -1)]);
add('shrimp-squat', 'Shrimp Squat', 'Quadriceps', ['Glutes', 'Hamstrings'], 'Bodyweight', 'Advanced', 'Compound', 'Squat', ['quads', 'glutes'], ['hamstrings', 'calves', 'abs'], {
  aliases: ['Skater Squat', 'Airborne Lunge'], start: 'Stand on one leg with the other knee bent behind you and your arms reaching forward for balance.',
  steps: ['Sit down on the standing leg, letting the back knee travel towards the floor behind you.', 'Touch the back knee down lightly.', 'Drive through the whole foot to stand without the back foot helping.'],
  technique: ['Lean your chest forward so your weight stays over the middle of the foot.', 'Take about three seconds to lower.', 'Place a cushion under the knee to limit the depth.'], breathing: 'Breathe in on the way down and out as you drive up.',
  mistakes: ['Dropping the last few centimetres.', 'Letting the standing knee cave in.'], safety: ['Build up with Rear-Foot-Raised Split Squats first.', 'Skip it if you have knee pain or poor balance.'], sets: 3, reps: '4-8 per side', rest: 120, related: ['pistol-squat', 'chair-split-squat', 'assisted-pistol-squat'],
}, [stand('One Leg', 'Setup', { legR: { ankle: [12, 42, -40], pole: [0, -1, 0.4] }, ...hang(60, 6) }), { label: 'Back Knee Down', phase: 'Eccentric', hip: [0, 44, -20], pitch: 42, neck: -8, legL: { ankle: [-10, ANKLE_H, 4], pole: [0, 0, 1] }, legR: { ankle: [12, 22, -58], pole: [0, -1, 0.2] }, ...hang(110, 6) }]);
add('standing-side-leg-raise', 'Standing Side Leg Raise', 'Glutes', ['Quadriceps'], 'Bodyweight', 'Beginner', 'Isolation', 'Abduction', ['glutes'], ['obliques'], {
  aliases: ['Standing Hip Abduction'], start: 'Stand tall beside a wall with your fingertips on it for balance and your weight on one leg.',
  steps: ['Lift the free leg out to the side, keeping your toes pointing forward.', 'Pause for a second when your hip starts to hitch.', 'Lower slowly without letting the foot rest.'],
  technique: ['Keep your body upright instead of leaning away.', 'Lead with the heel.'], breathing: 'Breathe out as the leg lifts and in as it lowers.', mistakes: ['Swinging the leg.', 'Turning the toes to the ceiling.'],
  safety: ['Keep a hand on the wall if you feel unsteady.', 'Small and controlled beats high and fast.'], sets: 2, reps: '12-20 per side', rest: 45, related: ['donkey-kick', 'glute-bridge', 'frog-pump'],
}, [stand('Stand Tall', 'Setup', hang(0, 10)), stand('Leg Out', 'Concentric', { legR: { flex: 0, abd: 36 }, ...hang(0, 14) })]);

// ================================================================ HINGE, GLUTES AND HAMSTRINGS
add('bodyweight-good-morning', 'Bodyweight Good Morning', 'Hamstrings', ['Glutes', 'Back'], 'Bodyweight', 'Beginner', 'Compound', 'Hinge', ['hamstrings', 'glutes'], ['lower_back'], {
  aliases: ['Bodyweight Hip Hinge'], start: 'Stand with feet hip-width apart, knees soft and hands resting on your hips.',
  steps: ['Push your hips straight back and let your chest tip forward.', 'Stop when you feel a stretch behind your thighs or your back wants to round.', 'Squeeze your glutes and bring your hips forward to stand.'],
  technique: ['Imagine closing a car door with your hips.', 'Keep a long, flat back.', 'Keep the same soft knee bend throughout.'], breathing: 'Breathe in as you hinge and out as you stand.',
  mistakes: ['Turning it into a squat by bending the knees.', 'Rounding the back to go lower.'], safety: ['Shorten the range if you feel your lower back rather than your hamstrings.', 'Learn this before adding weight to any hinge.'], sets: 3, reps: '12-15', rest: 45, related: ['bodyweight-single-leg-rdl', 'glute-bridge', 'band-good-morning'],
}, [stand('Stand Tall', 'Setup', { armL: { wrist: [-14, 92, 4], pole: [-1, 0, -0.4] }, armR: { wrist: [14, 92, 4], pole: [1, 0, -0.4] } }), hinge('Hips Back', 'Eccentric', 68, () => ({ armL: { wrist: [-14, 86, -8], pole: [-1, 0.2, -0.4] }, armR: { wrist: [14, 86, -8], pole: [1, 0.2, -0.4] } }))]);
add('bodyweight-single-leg-rdl', 'Bodyweight Single-Leg Hinge', 'Hamstrings', ['Glutes', 'Back'], 'Bodyweight', 'Intermediate', 'Compound', 'Hinge', ['hamstrings', 'glutes'], ['lower_back', 'calves', 'abs'], {
  aliases: ['Bodyweight Single-Leg Romanian Deadlift', 'Single-Leg Good Morning'], start: 'Stand on one leg with a soft knee and your arms relaxed in front of you.',
  steps: ['Tip forward from the hip as the free leg reaches straight back.', 'Go until your body and back leg make one long line, or your hamstring stops you.', 'Drive the standing hip forward to come back up.'],
  technique: ['Keep both hip bones facing the floor.', 'Reach the back heel away from you.', 'Move slowly: three seconds down, one second up.'], breathing: 'Breathe in on the way down and out on the way up.',
  mistakes: ['Opening the hip towards the side.', 'Rounding the back to touch the floor.'], safety: ['Stand near a wall and touch it when you wobble.', 'Shorten the range if your lower back feels it.'], sets: 3, reps: '8-12 per side', rest: 60, related: ['bodyweight-good-morning', 'single-leg-romanian-deadlift', 'single-leg-glute-bridge'],
}, [stand('One Leg', 'Setup', { ...hang(6, 6), legR: { ankle: [12, 8, -10], pole: [0, 0, 1] } }), { label: 'Long Line', phase: 'Eccentric', hip: [0, 82, -8], pitch: 80, neck: -6, legL: { ankle: [-10, ANKLE_H, 0], pole: [0, 0, 1] }, legR: { flex: -80, abd: 4 }, ...hang(80, 6) }]);
add('glute-bridge-march', 'Glute Bridge March', 'Glutes', ['Hamstrings', 'Abs & Core'], 'Bodyweight', 'Intermediate', 'Compound', 'Bridge', ['glutes', 'hamstrings'], ['abs', 'lower_back'], {
  aliases: ['Marching Bridge'], start: 'Lie on your back with your knees bent and feet flat, then lift your hips into a glute bridge.',
  steps: ['Keep your hips up and lift one foot until that knee is above your hip.', 'Put the foot down with control.', 'Lift the other foot, keeping your hips level throughout.'],
  technique: ['Do not let the hips drop or twist when a foot leaves the floor.', 'Push the working heel into the floor.', 'Keep your ribs down.'], breathing: 'Breathe out as each knee lifts.',
  mistakes: ['Hips sinking as the set goes on.', 'Arching the lower back to stay up.'], safety: ['Lower your hips for a rest when they start to drop.', 'Go back to the normal bridge if your hamstrings cramp.'], sets: 3, reps: '8-12 per side', rest: 60, related: ['glute-bridge', 'single-leg-glute-bridge', 'hamstring-walkout'],
}, [bridge('Bridge', 'Setup', 27, 42), bridge('March', 'Concentric', 27, 42, { legR: { ankle: [12, 62, 38], pole: [0, 1, 0.2] } })], LOW);
add('hamstring-walkout', 'Hamstring Walkout', 'Hamstrings', ['Glutes'], 'Bodyweight', 'Intermediate', 'Isolation', 'Leg Curl', ['hamstrings'], ['glutes', 'lower_back'], {
  aliases: ['Glute Bridge Walkout'], start: 'Lie on your back in a raised glute bridge with your heels close to your hips and toes lifted.',
  steps: ['Walk your heels away from you in small steps while your hips stay up.', 'Stop when your legs are nearly straight and your hamstrings are working hard.', 'Walk back in with small steps to finish the rep.'],
  technique: ['Keep your hips as high as you can the whole way.', 'Use four or five small steps each way.', 'Dig the heels down.'], breathing: 'Breathe steadily; avoid holding your breath at full length.',
  mistakes: ['Letting the hips drop to the floor as the feet move out.', 'Taking two big steps.'], safety: ['Walk out less far if your hamstrings cramp.', 'Stop if you feel it in your lower back.'], sets: 3, reps: '5-8', rest: 75, related: ['glute-bridge-march', 'nordic-hamstring-curl', 'single-leg-glute-bridge'],
}, [bridge('Heels Close', 'Setup', 27, 40), bridge('Heels Away', 'Eccentric', 16, 74)], { frontTilt: 0.3 });
add('dumbbell-glute-bridge', 'Dumbbell Glute Bridge', 'Glutes', ['Hamstrings'], 'Dumbbell', 'Beginner', 'Compound', 'Bridge', ['glutes'], ['hamstrings', 'abs'], {
  aliases: ['Weighted Glute Bridge', 'Floor Hip Thrust'], start: 'Lie on your back with knees bent and feet flat, holding a dumbbell across the crease of your hips.',
  steps: ['Push through your heels and lift your hips until your body is straight from shoulders to knees.', 'Squeeze your glutes for a second.', 'Lower slowly until you almost touch the floor.'],
  technique: ['Keep your chin tucked and ribs down.', 'Hold the dumbbell still with both hands.', 'Finish with your glutes, not by arching your back.'], breathing: 'Breathe out as you lift and in as you lower.',
  mistakes: ['Overarching at the top.', 'Feet so far away that the hamstrings take over.'], safety: ['Put a folded towel under the dumbbell for comfort.', 'Sit up and roll the weight off to finish; do not drop it.'], sets: 3, reps: '10-15', rest: 75, related: ['glute-bridge', 'dumbbell-hip-thrust', 'single-leg-glute-bridge'],
}, [bridge('Hips Down', 'Setup', 1, 42, { ...wr(10, 18, 2), prop: 'dumbbell' }), bridge('Hips Up', 'Concentric', 27, 42, { ...wr(10, 47, 2), prop: 'dumbbell' })], LOW);

// ================================================================ PUSH
add('wall-push-up', 'Wall Push-Up', 'Chest', ['Triceps', 'Shoulders'], 'Bodyweight & Wall', 'Beginner', 'Compound', 'Push-up', ['chest'], ['triceps', 'shoulders', 'abs'], {
  aliases: ['Standing Push-Up'], start: 'Stand at arm’s length from a wall with your palms flat on it at chest height and your body straight.',
  steps: ['Bend your elbows and bring your chest towards the wall.', 'Pause just before your nose touches it.', 'Push back until your arms are straight.'],
  technique: ['Keep a straight line from head to heels.', 'Angle your elbows about halfway between your sides and shoulders.', 'Move your feet further back to make it harder.'], breathing: 'Breathe in towards the wall and out as you push away.',
  mistakes: ['Leading with the hips or the head.', 'Shrugging the shoulders.'], safety: ['Use a solid wall and shoes or bare feet that will not slip.', 'Lower your hands slightly if your shoulders feel pinched.'], sets: 3, reps: '10-15', rest: 45, related: ['incline-push-up', 'knee-push-up', 'push-up'],
}, [line('Arms Straight', 'Setup', 73, [18, 134, 50], { scene: WALL(54) }, [2, -52]), line('Chest To Wall', 'Eccentric', 60, [22, 134, 50], { scene: WALL(54) }, [2, -52])]);
add('explosive-push-up', 'Explosive Push-Up', 'Chest', ['Triceps', 'Shoulders'], 'Bodyweight', 'Advanced', 'Compound', 'Push-up', ['chest', 'triceps'], ['shoulders', 'abs'], {
  aliases: ['Plyometric Push-Up', 'Hand-Release Power Push-Up'], start: 'Set up in a high plank with your hands slightly wider than your shoulders and your body braced.',
  steps: ['Lower with control until your chest is close to the floor.', 'Push as hard and fast as you can so your hands leave the floor.', 'Land with soft elbows and go straight into the next controlled rep.'],
  technique: ['Aim for speed; every rep should look as fast as the first.', 'Keep hips and shoulders rising together.', 'End the set when your hands stop leaving the floor.'], breathing: 'Breathe in on the way down and out sharply as you push.',
  mistakes: ['Landing with locked elbows.', 'Letting the hips sag.'], safety: ['You should manage about 20 strict push-ups before using this.', 'Skip it with wrist, elbow or shoulder pain.'], sets: 4, reps: '4-8', rest: 120, related: ['push-up', 'archer-push-up', 'decline-push-up'],
}, [line('Chest Low', 'Eccentric', 8, [22, 2, 53]), line('Hands Leave Floor', 'Concentric', 28, [20, 12, 56])]);
add('pseudo-planche-push-up', 'Pseudo Planche Push-Up', 'Chest', ['Shoulders', 'Triceps'], 'Bodyweight', 'Advanced', 'Compound', 'Push-up', ['chest', 'shoulders'], ['triceps', 'abs'], {
  aliases: ['Lean-Forward Push-Up'], start: 'Start in a high plank, then turn your fingers slightly out and lean forward until your shoulders are well ahead of your hands.',
  steps: ['Hold the forward lean and lower your chest between your hands.', 'Keep your elbows close to your ribs.', 'Push up without letting your shoulders drift back.'],
  technique: ['Hold the same lean for the whole set.', 'Round your upper back slightly at the top.', 'Squeeze your glutes to stop the hips sagging.'], breathing: 'Breathe in as you lower and out as you press.',
  mistakes: ['Losing the lean on the way up.', 'Letting the elbows flare.'], safety: ['Warm up your wrists well, and use push-up handles if you have them.', 'Reduce the lean if you feel the front of your shoulder.'], sets: 3, reps: '5-10', rest: 120, related: ['decline-push-up', 'archer-push-up', 'explosive-push-up'],
}, [line('Lean Forward', 'Setup', 22, [20, 2, 28]), line('Low', 'Eccentric', 9, [20, 2, 34])]);
const PIKE = (label: string, phase: Ph, hipY: number): Frame => ({ label, phase, hip: [0, hipY, -8], pitch: 158, neck: 0, legL: { ankle: [-9, 46, -58], pole: [0, -0.3, 1] }, legR: { ankle: [9, 46, -58], pole: [0, -0.3, 1] }, ...wr(20, 2, 20), scene: CHAIR(-60) });
add('elevated-pike-push-up', 'Feet-Raised Pike Push-Up', 'Shoulders', ['Triceps', 'Chest'], 'Bodyweight & Chair', 'Advanced', 'Compound', 'Push-up', ['shoulders', 'triceps'], ['chest', 'traps', 'abs'], {
  aliases: ['Elevated Pike Press', 'Box Pike Push-Up'], start: 'Place your feet on a sturdy chair and walk your hands in until your hips are high above your shoulders.',
  steps: ['Bend your elbows and lower the top of your head towards the floor, slightly ahead of your hands.', 'Stop just above the floor.', 'Press until your arms are straight with your hips still high.'],
  technique: ['Keep your body bent at the hips like an upside-down V.', 'Aim your elbows back, not straight out.', 'Take three seconds to lower.'], breathing: 'Breathe in on the way down and out as you press.',
  mistakes: ['Letting the hips drop into a decline push-up.', 'Dropping onto the head.'], safety: ['Push the chair against a wall and put a cushion under your head.', 'Master the floor version for clean sets of ten first.'], sets: 3, reps: '5-10', rest: 120, related: ['pike-push-up', 'wall-handstand-hold', 'decline-push-up'],
}, [PIKE('Hips High', 'Setup', 112), PIKE('Head Low', 'Eccentric', 90)]);
const HAND = (label: string, phase: Ph, x: Partial<Frame> = {}): Frame => ({ label, phase, hip: [0, 117, -6], pitch: 182, neck: 0, legL: { flex: 178, abd: 4 }, legR: { flex: 178, abd: 4 }, ...wr(19, 2, 0), scene: WALL(-16), ...x });
add('wall-handstand-hold', 'Wall Handstand Hold', 'Shoulders', ['Triceps', 'Abs & Core'], 'Bodyweight & Wall', 'Advanced', 'Compound', 'Handstand', ['shoulders', 'triceps'], ['traps', 'abs'], {
  aliases: ['Handstand Hold'], start: 'Face away from a solid wall, put your hands on the floor about a hand’s length from it and kick or walk your feet up onto it.',
  steps: ['Stack your hips over your shoulders and your shoulders over your hands.', 'Push the floor away and hold with straight arms.', 'Come down one foot at a time before you tire.'],
  technique: ['Push tall through your shoulders.', 'Squeeze your glutes and keep your ribs in.', 'Look at the floor between your hands.'], breathing: 'Take short, steady breaths while you hold.',
  mistakes: ['Arching the back into a banana shape.', 'Holding until the arms give way.'], safety: ['Make sure there is clear space around you and always leave enough strength to come down.', 'Avoid it with high blood pressure, eye problems, or neck, wrist or shoulder pain.'], sets: 4, reps: '15-40 sec', rest: 120, related: ['elevated-pike-push-up', 'pike-push-up', 'hollow-body-hold'],
}, [HAND('Stack', 'Setup'), HAND('Push Tall', 'Pause', { hip: [0, 119, -6] })]);

// ================================================================ UPPER BACK WITHOUT EQUIPMENT
add('reverse-snow-angel', 'Reverse Snow Angel', 'Back', ['Shoulders'], 'Bodyweight', 'Beginner', 'Isolation', 'Prone Raise', ['upper_back', 'shoulders'], ['traps', 'lower_back'], {
  aliases: ['Prone Snow Angel'], start: 'Lie face down with your forehead just off the floor, arms by your sides and palms facing down.',
  steps: ['Lift your hands and chest slightly off the floor.', 'Sweep your arms out and overhead in a wide arc without touching the floor.', 'Sweep them back to your hips the same way.'],
  technique: ['Squeeze your shoulder blades together as the arms pass your shoulders.', 'Keep your neck long and eyes down.', 'Move slowly; five seconds each way is plenty.'], breathing: 'Breathe out as the arms go up and in as they return.',
  mistakes: ['Lifting the head to look forward.', 'Rushing through the arc.'], safety: ['Rest your hands on the floor between reps if your shoulders tire.', 'Put a folded towel under your hips if your lower back feels it.'], sets: 3, reps: '8-12', rest: 45, related: ['prone-y-raise', 'swimmer', 'superman'],
}, [prone('Hands By Hips', 'Setup', wr(26, 16, -4)), prone('Arms Wide', 'Concentric', wr(74, 18, 48)), prone('Arms Overhead', 'Pause', wr(26, 18, 104))], { frontTilt: 0.28 });
add('prone-y-raise', 'Prone Y Raise', 'Back', ['Shoulders'], 'Bodyweight', 'Beginner', 'Isolation', 'Prone Raise', ['upper_back', 'traps'], ['shoulders'], {
  aliases: ['Floor Y Raise'], start: 'Lie face down with your arms stretched overhead in a Y shape and your thumbs pointing up.',
  steps: ['Pull your shoulder blades down and together.', 'Lift your arms a few centimetres off the floor.', 'Hold for two seconds, then lower slowly.'],
  technique: ['Lead with the thumbs.', 'Keep your ribs and hips on the floor.', 'Small and strict works best.'], breathing: 'Breathe out as you lift and in as you lower.', mistakes: ['Shrugging towards the ears.', 'Arching the lower back to get higher.'],
  safety: ['Bend your elbows to make it easier on stiff shoulders.', 'Stop if you feel pinching at the top of the shoulder.'], sets: 3, reps: '10-15', rest: 45, related: ['reverse-snow-angel', 'swimmer', 'dumbbell-y-raise'],
}, [prone('Arms Down', 'Setup', wr(46, 4, 92)), prone('Arms Up', 'Concentric', wr(46, 26, 88))], { frontTilt: 0.28 });
add('swimmer', 'Swimmer', 'Back', ['Glutes', 'Shoulders'], 'Bodyweight', 'Intermediate', 'Compound', 'Prone Raise', ['lower_back', 'upper_back'], ['glutes', 'shoulders', 'hamstrings'], {
  aliases: ['Alternating Superman', 'Swimmers'], start: 'Lie face down with your arms stretched overhead and legs straight, all slightly off the floor.',
  steps: ['Lift your right arm and left leg higher.', 'Swap to the left arm and right leg in a smooth flutter.', 'Keep alternating for the planned time without resting on the floor.'],
  technique: ['Reach long rather than high.', 'Keep your neck in line with your spine.', 'Brace your stomach gently against the floor.'], breathing: 'Breathe steadily, in for four beats and out for four.',
  mistakes: ['Rocking from side to side.', 'Throwing the head back.'], safety: ['Lower the height if your lower back feels tight.', 'Skip it with current lower-back pain.'], sets: 3, reps: '20-40 sec', rest: 45, related: ['superman', 'reverse-snow-angel', 'bird-dog'],
}, [prone('Right Arm, Left Leg', 'Concentric', { armL: { wrist: [-22, 10, 104] }, armR: { wrist: [22, 32, 98] } }, [24, 6]), prone('Left Arm, Right Leg', 'Concentric', { armL: { wrist: [-22, 32, 98] }, armR: { wrist: [22, 10, 104] } }, [6, 24])], { frontTilt: 0.28 });

// ================================================================ CORE
const hollow = (label: string, phase: Ph, tip: number): Frame => ({ label, phase, hip: [0, 9, 0], pitch: -68 + tip, neck: 8, legL: { flex: 104 - tip, abd: 3 }, legR: { flex: 104 - tip, abd: 3 }, ...hang(168, 6) });
add('hollow-rock', 'Hollow Rock', 'Abs & Core', ['Quadriceps'], 'Bodyweight', 'Advanced', 'Compound', 'Plank', ['abs'], ['obliques', 'quads'], {
  aliases: ['Hollow Body Rock'], start: 'Lie on your back and lift your arms, shoulders and straight legs into a shallow banana shape with your lower back pressed down.',
  steps: ['Hold the shape and rock gently towards your feet.', 'Rock back towards your shoulders without changing the shape.', 'Keep the rocking small and even for the planned time.'],
  technique: ['Your body moves as one piece.', 'Keep your lower back pressed into the floor side of the curve.', 'Bring your arms forward if you lose the shape.'], breathing: 'Take short breaths while keeping your stomach tight.',
  mistakes: ['Swinging the legs to create momentum.', 'Letting the lower back arch.'], safety: ['Only rock once you can hold the hollow position for 40 seconds.', 'Use a mat, and stop if your lower back lifts or aches.'], sets: 3, reps: '15-30 sec', rest: 60, related: ['hollow-body-hold', 'v-up', 'ab-wheel-rollout'],
}, [hollow('Rock Forward', 'Concentric', 9), hollow('Rock Back', 'Eccentric', -6)], LOW);

// ================================================================ PULL-UP BAR
add('scapular-pull-up', 'Scapular Pull-Up', 'Back', ['Forearms', 'Shoulders'], 'Bodyweight & Pull-up Bar', 'Beginner', 'Isolation', 'Pull-up', ['lats', 'upper_back'], ['forearms', 'traps'], {
  aliases: ['Scap Pull-Up', 'Active Hang Reps'], start: 'Hang from a pull-up bar with straight arms and an overhand grip about shoulder-width apart.',
  steps: ['Without bending your elbows, pull your shoulders down away from your ears so your body rises slightly.', 'Hold for a second.', 'Lower back into the hang slowly.'],
  technique: ['The movement is only a few centimetres.', 'Keep your arms straight throughout.', 'Rest your toes on a stool to take some weight off if you need to.'], breathing: 'Breathe out as you pull down and in as you release.',
  mistakes: ['Bending the elbows.', 'Swinging.'], safety: ['Check the bar is firmly fixed before hanging.', 'Step down instead of dropping.'], sets: 3, reps: '6-10', rest: 75, related: ['dead-hang', 'chin-up', 'pull-up'],
}, [{ label: 'Hang', phase: 'Setup', hip: [0, 90, 0], pitch: 0, neck: 0, ...wr(20, 208, 0), legL: { flex: 4 }, legR: { flex: 4 }, prop: 'pullup_bar', scene: [seg([-28, 208, 0], [28, 208, 0], 5)] }, { label: 'Shoulders Down', phase: 'Concentric', hip: [0, 99, 0], pitch: -5, neck: 0, ...wr(20, 208, 0), legL: { flex: 6 }, legR: { flex: 6 }, prop: 'pullup_bar', scene: [seg([-28, 208, 0], [28, 208, 0], 5)] }]);

// ================================================================ BANDS
add('band-bent-over-row', 'Band Bent-Over Row', 'Back', ['Biceps', 'Shoulders'], 'Resistance Band', 'Beginner', 'Compound', 'Row', ['lats', 'upper_back'], ['biceps', 'lower_back', 'forearms'], {
  aliases: ['Resistance Band Row', 'Standing Band Row'], start: 'Stand on the middle of a band with feet hip-width apart, hinge forward with a flat back and hold one end in each hand.',
  steps: ['Pull your elbows back past your ribs.', 'Squeeze your shoulder blades together for a second.', 'Straighten your arms slowly against the band.'],
  technique: ['Keep your body still; only the arms move.', 'Pull towards your hips, not your shoulders.', 'Widen your feet or grip lower on the band to make it harder.'], breathing: 'Breathe out as you pull and in as you release.',
  mistakes: ['Standing up as you pull.', 'Letting the band snap your arms down.'], safety: ['Check the band for nicks and stand on it firmly with both feet.', 'Stand taller if your lower back tires.'], sets: 3, reps: '10-15', rest: 60, related: ['band-lat-pulldown', 'band-pull-apart', 'bent-over-dumbbell-row'],
}, [hinge('Arms Long', 'Setup', 55, (sh) => ({ ...wr(16, sh[1] - 56, sh[2] + 4), scene: [band([-14, 2, 0], [-16, sh[1] - 56, sh[2] + 4]), band([14, 2, 0], [16, sh[1] - 56, sh[2] + 4])] })), hinge('Elbows Back', 'Concentric', 55, (sh) => ({ armL: { wrist: [-20, sh[1] - 34, sh[2] - 20], pole: [-0.3, 0.6, -1] }, armR: { wrist: [20, sh[1] - 34, sh[2] - 20], pole: [0.3, 0.6, -1] }, scene: [band([-14, 2, 0], [-20, sh[1] - 34, sh[2] - 20]), band([14, 2, 0], [20, sh[1] - 34, sh[2] - 20])] }))]);
const PULLDOWN = (label: string, phase: Ph, w: V3, pole?: V3): Frame => ({ label, phase, hip: [0, 82, -26], pitch: 28, neck: 0, ...feetW(14, -16), armL: { wrist: [-w[0], w[1], w[2]], ...(pole ? { pole: [-pole[0], pole[1], pole[2]] as V3 } : {}) }, armR: { wrist: w, ...(pole ? { pole } : {}) }, scene: [band([0, 206, 48], [-w[0], w[1], w[2]]), band([0, 206, 48], w), seg([0, 0, 52], [0, 208, 52], 6)] });
add('band-lat-pulldown', 'Band Lat Pulldown', 'Back', ['Biceps'], 'Resistance Band & Door Anchor', 'Beginner', 'Compound', 'Pulldown', ['lats'], ['biceps', 'upper_back', 'forearms'], {
  aliases: ['Door Anchor Pulldown', 'Banded Pulldown'], start: 'Fix a band over the top of a closed door with a door anchor, step back, hinge slightly and hold the ends with arms reaching up.',
  steps: ['Pull your elbows down towards your back pockets.', 'Pause when your hands reach your chest.', 'Let your arms rise slowly until they are straight.'],
  technique: ['Start by drawing your shoulders down.', 'Keep your ribs in and body still.', 'Step further back for more resistance.'], breathing: 'Breathe out as you pull down and in as the arms rise.',
  mistakes: ['Leaning back to use body weight.', 'Letting the shoulders shrug at the top.'], safety: ['Use a proper door anchor on the hinge side, on a door that closes towards you, and lock it.', 'Tug the band before each set and keep your face out of its path.'], sets: 3, reps: '10-15', rest: 60, related: ['band-bent-over-row', 'lat-pulldown', 'pull-up'],
}, [PULLDOWN('Arms High', 'Setup', [16, 180, 34]), PULLDOWN('Elbows Down', 'Concentric', [18, 128, 22], [0.6, -1, -0.4])]);
add('band-romanian-deadlift', 'Band Romanian Deadlift', 'Hamstrings', ['Glutes', 'Back'], 'Resistance Band', 'Beginner', 'Compound', 'Hinge', ['hamstrings', 'glutes'], ['lower_back', 'forearms'], {
  aliases: ['Banded RDL'], start: 'Stand on the middle of a band with feet hip-width apart and hold the ends in front of your thighs.',
  steps: ['Push your hips back with soft knees and let your hands travel down your shins.', 'Stop when your hamstrings are stretched and your back is still flat.', 'Drive your hips forward against the band to stand.'],
  technique: ['Keep your hands close to your legs.', 'Squeeze your glutes hard at the top, where the band pulls most.'], breathing: 'Breathe in on the way down and out as you stand.',
  mistakes: ['Squatting instead of hinging.', 'Rounding the back.'], safety: ['Make sure the band is flat under both feet so it cannot slip.', 'Check it for nicks first.'], sets: 3, reps: '12-15', rest: 60, related: ['band-good-morning', 'dumbbell-romanian-deadlift', 'bodyweight-good-morning'],
}, [stand('Stand Tall', 'Setup', { ...wr(14, 84, 8), scene: [band([-14, 2, 0], [-14, 84, 8]), band([14, 2, 0], [14, 84, 8])] }), hinge('Hips Back', 'Eccentric', 65, () => ({ ...wr(14, 46, 30), scene: [band([-14, 2, 0], [-14, 46, 30]), band([14, 2, 0], [14, 46, 30])] }))]);
add('band-lateral-raise', 'Band Lateral Raise', 'Shoulders', [], 'Resistance Band', 'Beginner', 'Isolation', 'Raise', ['shoulders'], ['traps'], {
  aliases: ['Banded Side Raise'], start: 'Stand on the middle of a light band with an end in each hand by your sides.',
  steps: ['Lift your arms out to the sides with a slight bend at the elbows.', 'Stop when your hands reach shoulder height.', 'Lower slowly against the band.'],
  technique: ['Lead with your elbows.', 'Keep your shoulders away from your ears.'], breathing: 'Breathe out as you lift and in as you lower.', mistakes: ['Leaning or swinging to lift.', 'Going far above shoulder height.'],
  safety: ['Choose a lighter band if you cannot pause at the top.', 'Stand on the band with both feet.'], sets: 3, reps: '12-20', rest: 45, related: ['dumbbell-lateral-raise', 'band-overhead-press', 'band-pull-apart'],
}, [stand('Arms Down', 'Setup', { ...wr(22, 84, 4), scene: [band([-12, 2, 0], [-22, 84, 4]), band([12, 2, 0], [22, 84, 4])] }), stand('Arms Out', 'Concentric', { ...wr(76, 140, 4), scene: [band([-12, 2, 0], [-76, 140, 4]), band([12, 2, 0], [76, 140, 4])] })]);

// ================================================================ KETTLEBELL AND DUMBBELL
add('kettlebell-row', 'Kettlebell Row', 'Back', ['Biceps', 'Forearms'], 'Kettlebell', 'Beginner', 'Compound', 'Row', ['lats', 'upper_back'], ['biceps', 'forearms', 'lower_back'], {
  aliases: ['Single-Arm Kettlebell Row'], start: 'Take a staggered stance, hinge forward with a flat back and hold a kettlebell in one hand with the arm hanging straight.',
  steps: ['Pull the kettlebell towards your hip.', 'Squeeze your shoulder blade back for a second.', 'Lower until your arm is straight.'],
  technique: ['Keep your shoulders level with the floor.', 'Rest the free hand on your thigh for support.', 'Pull with the elbow, not the hand.'], breathing: 'Breathe out as you row and in as you lower.',
  mistakes: ['Twisting the body to lift the weight.', 'Rounding the back.'], safety: ['Keep your stomach braced for the whole set.', 'Put the bell down by bending your knees.'], sets: 3, reps: '8-12 per side', rest: 75, related: ['single-arm-dumbbell-row', 'bent-over-dumbbell-row', 'band-bent-over-row'],
}, [hinge('Arm Long', 'Setup', 58, (sh) => ({ armR: { wrist: [17, sh[1] - 56, sh[2] + 2] }, armL: { wrist: [-14, 58, 6], pole: [-1, 0, -0.4] }, prop: 'kettlebell', propA: [17, sh[1] - 62, sh[2] + 2], propB: [17, sh[1] - 62, sh[2] + 2] })), hinge('Row To Hip', 'Concentric', 58, (sh) => ({ armR: { wrist: [20, sh[1] - 32, sh[2] - 22], pole: [0.2, 0.8, -1] }, armL: { wrist: [-14, 58, 6], pole: [-1, 0, -0.4] }, prop: 'kettlebell', propA: [20, sh[1] - 38, sh[2] - 22], propB: [20, sh[1] - 38, sh[2] - 22] }))]);
add('kettlebell-floor-press', 'Kettlebell Floor Press', 'Chest', ['Triceps', 'Shoulders'], 'Kettlebell', 'Beginner', 'Compound', 'Press', ['chest', 'triceps'], ['shoulders', 'forearms'], {
  aliases: ['Single-Arm Kettlebell Floor Press'], start: 'Lie on your back with knees bent and hold a kettlebell above one shoulder with the bell resting on your forearm.',
  steps: ['Lower your elbow until the upper arm touches the floor gently.', 'Pause for a second.', 'Press the bell back up until your arm is straight.'],
  technique: ['Keep your wrist straight.', 'Hold your elbow about halfway between your side and shoulder.', 'Brace so your body does not roll.'], breathing: 'Breathe in as you lower and out as you press.',
  mistakes: ['Bouncing the elbow off the floor.', 'Letting the wrist bend back.'], safety: ['Roll to your side and use both hands to pick the bell up and put it down.', 'Never hold the bell over your face.'], sets: 3, reps: '8-12 per side', rest: 75, related: ['dumbbell-floor-press', 'push-up', 'kettlebell-overhead-press'],
}, [bridge('Arm Straight', 'Setup', 1, 44, { armR: { wrist: [18, 66, -56] }, prop: 'kettlebell', propA: [18, 74, -56], propB: [18, 74, -56] }), bridge('Elbow Down', 'Eccentric', 1, 44, { armR: { wrist: [38, 36, -50], pole: [1, -1, 0.4] }, prop: 'kettlebell', propA: [38, 44, -50], propB: [38, 44, -50] })], LOW);
add('renegade-row', 'Renegade Row', 'Back', ['Abs & Core', 'Biceps'], 'Dumbbell', 'Advanced', 'Compound', 'Row', ['lats', 'abs'], ['upper_back', 'biceps', 'obliques', 'shoulders'], {
  aliases: ['Plank Row'], start: 'Set up in a high plank with your hands on two dumbbells and your feet wider than your hips.',
  steps: ['Brace hard and row one dumbbell to your hip.', 'Lower it with control without shifting your hips.', 'Row the other side and keep alternating.'],
  technique: ['Keep both hip bones facing the floor.', 'Push the floor away with the supporting arm.', 'Widen your feet if you twist.'], breathing: 'Breathe out with each row and in as you lower.',
  mistakes: ['Rocking the hips to lift the weight.', 'Letting the lower back sag.'], safety: ['Use hexagonal dumbbells so they cannot roll.', 'Skip it with wrist or lower-back pain.'], sets: 3, reps: '6-10 per side', rest: 90, related: ['bent-over-dumbbell-row', 'plank-shoulder-tap', 'single-arm-dumbbell-row'],
}, [line('Plank On Dumbbells', 'Setup', 24, [18, 6, 53], { prop: 'dumbbell' }), line('Row', 'Concentric', 24, [18, 6, 53], { armR: { wrist: [22, 42, 16], pole: [0.2, 1, -0.6] }, prop: 'dumbbell' })]);
