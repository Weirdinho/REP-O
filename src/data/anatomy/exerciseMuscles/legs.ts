import type { CuratedEntry } from './index.ts';
import type { FineMuscleId } from '../muscles.ts';

/**
 * Fine-muscle targeting for the quads.ts and posterior.ts library exercises. Roles are qualitative and follow the joint
 * actions of each movement (standard anatomy/biomechanics teaching); they are not measured activation.
 */

type M = FineMuscleId;
const QUADS: M[] = ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'];
const HAMS: M[] = ['hamstrings_lateral', 'hamstrings_medial'];
const ABS: M[] = ['abs_upper', 'abs_lower'];
const e = (primary: M[], secondary: M[], stabilisers: M[]): CuratedEntry => ({ primary, secondary, stabilisers });

export const LEG_MUSCLES: Record<string, CuratedEntry> = {
  // ------------------------------------------------------------------ squats
  // Front squat: knee extension + hip extension drive it (primary); hamstrings/adductors/glute med assist the hip; torso braced by trunk.
  'front-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'glute_med'], ['erector_spinae', ...ABS, 'traps_upper']),
  // Dumbbell front squat: same pattern, weights on front delts; upright torso.
  'dumbbell-front-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'glute_med'], ['erector_spinae', ...ABS, 'forearm_flexors']),
  // Smith squat: guided bar removes balance demand, so fewer hip-stabiliser roles.
  'smith-machine-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['erector_spinae', 'abs_upper']),
  // Box squat: sitting back brings the hips more into play (glute max/hamstrings/adductors).
  'box-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'glute_med'], ['erector_spinae', ...ABS]),
  // Zercher: bar in the elbow crease forces an upright, braced torso and holds on with the arms.
  'zercher-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'erector_spinae'], [...ABS, 'biceps', 'traps_upper']),
  'dumbbell-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['erector_spinae', 'abs_upper', 'forearm_flexors']),
  // Heel elevation shifts the knee further forward: more quad, a little less glute.
  'heel-elevated-goblet-squat': e(QUADS, ['glute_max', 'hip_adductors', ...HAMS], ['erector_spinae', ...ABS]),
  'cyclist-squat': e(QUADS, ['glute_max', 'hip_adductors'], ['erector_spinae', 'abs_upper', 'tibialis_anterior']),
  // Sumo stances: wide, turned-out feet bring the inner thigh in with the glutes and quads.
  'dumbbell-sumo-squat': e(['hip_adductors', 'glute_max', 'vastus_lateralis', 'vastus_medialis'], ['rectus_femoris', ...HAMS, 'glute_med'], ['erector_spinae', 'abs_upper', 'forearm_flexors']),
  'sumo-goblet-squat': e(['hip_adductors', 'glute_max', 'vastus_lateralis', 'vastus_medialis'], ['rectus_femoris', ...HAMS, 'glute_med'], ['erector_spinae', ...ABS]),

  // ------------------------------------------------------------------ lunges and split squats
  // Lunges: front leg knee + hip extension; glute med/adductors keep the pelvis level on a narrow base.
  'forward-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_lower', 'gastrocnemius']),
  'reverse-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_lower', 'forearm_flexors']),
  'goblet-reverse-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_upper', 'abs_lower']),
  'walking-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_lower', 'forearm_flexors', 'gastrocnemius']),
  // Rear foot elevated: back-leg hip flexors are stretched; front leg does the work.
  'bulgarian-split-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_lower', 'hip_flexors']),
  'dumbbell-step-up': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'soleus'], ['glute_med', 'abs_lower', 'forearm_flexors']),
  // Side-on step: the hip abductors and adductors work harder to control the frontal-plane pelvis.
  'lateral-step-up': e([...QUADS, 'glute_max'], ['glute_med', 'hip_adductors', ...HAMS], ['obliques', 'abs_lower', 'forearm_flexors']),
  // Side lunge: the straight-leg adductors stretch and the bent leg's glute/quads drive the return.
  'lateral-lunge': e(['hip_adductors', 'glute_max', 'vastus_lateralis', 'vastus_medialis'], ['rectus_femoris', ...HAMS, 'glute_med'], ['erector_spinae', 'abs_upper', 'obliques']),
  // Curtsy: crossing behind loads the front glute med/max in the frontal plane.
  'curtsy-lunge': e(['glute_max', 'glute_med', 'vastus_lateralis', 'vastus_medialis'], ['rectus_femoris', 'hip_adductors', ...HAMS], ['obliques', 'abs_upper']),
  // Single-leg squats: big knee and hip extension demand plus balance.
  'pistol-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'soleus'], ['glute_med', 'abs_upper', 'tibialis_anterior', 'hip_flexors']),
  'assisted-pistol-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'tibialis_anterior', 'hip_flexors']),
  // Sissy squat: hips stay extended with the knee travelling far forward, so the rectus femoris is stretched across both joints.
  'sissy-squat': e(QUADS, ['tibialis_anterior'], ['glute_max', ...ABS, 'gastrocnemius', 'soleus']),
  // Wall sit: isometric knee extension; back is supported by the wall.
  'wall-sit': e(QUADS, ['glute_max', 'hip_adductors'], ['soleus']),
  'jump-squat': e([...QUADS, 'glute_max'], [...HAMS, 'gastrocnemius', 'soleus'], ['erector_spinae', ...ABS, 'tibialis_anterior']),

  // ------------------------------------------------------------------ machines
  // Seated, the hip is flexed so the rectus femoris is pre-stretched and tends to be emphasised.
  'leg-extension': e(QUADS, [], []),
  'single-leg-leg-extension': e(QUADS, [], []),
  // Supported press: back on the pad, so no erector/ab stabilisers; foot height and width shift glute/hamstring/adductor input.
  'leg-press': e(QUADS, ['glute_max', 'hip_adductors', ...HAMS], []),
  'wide-stance-leg-press': e(QUADS, ['glute_max', 'hip_adductors', ...HAMS], []),
  'narrow-stance-leg-press': e(QUADS, ['glute_max'], []),
  'single-leg-leg-press': e(QUADS, ['glute_max', ...HAMS], ['glute_med', 'hip_adductors']),
  'hack-squat': e(QUADS, ['glute_max', 'hip_adductors'], []),
  // Bar held behind the legs: a squat-deadlift hybrid with an upright torso, so hip and back work are larger than on the machine.
  'barbell-hack-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors', 'erector_spinae'], ['forearm_flexors', 'traps_upper', 'lats', ...ABS]),
  'hip-abductor-machine': e(['glute_med'], ['glute_max'], []),
  'hip-adductor-machine': e(['hip_adductors'], [], []),
  'cable-hip-abduction': e(['glute_med'], ['glute_max'], ['obliques', 'abs_lower']),
  'cable-hip-adduction': e(['hip_adductors'], [], ['glute_med', 'obliques']),

  // ------------------------------------------------------------------ hinges and deadlifts
  // Straight-leg hinge: hip extensors (hamstrings, glute max) load as they lengthen; erectors hold the spine neutral.
  'stiff-leg-deadlift': e([...HAMS, 'glute_max'], ['erector_spinae'], ['lats', 'forearm_flexors', 'traps_upper']),
  'dumbbell-romanian-deadlift': e([...HAMS, 'glute_max'], ['erector_spinae'], ['lats', 'forearm_flexors', 'traps_upper']),
  'smith-machine-romanian-deadlift': e([...HAMS, 'glute_max'], ['erector_spinae'], ['lats', 'forearm_flexors']),
  'good-morning': e(['erector_spinae', ...HAMS, 'glute_max'], ['hip_adductors'], [...ABS, 'traps_upper']),
  // Sumo pull: wide stance, upright torso, more knee extension and inner-thigh work than a conventional pull.
  'sumo-deadlift': e(['glute_max', 'hip_adductors', 'vastus_lateralis', 'vastus_medialis'], ['rectus_femoris', ...HAMS, 'erector_spinae', 'glute_med'], ['lats', 'traps_upper', 'forearm_flexors', ...ABS]),
  // Trap bar: weight at the sides allows a more upright torso, so more knee extension than a conventional pull.
  'trap-bar-deadlift': e([...QUADS, 'glute_max'], [...HAMS, 'erector_spinae', 'hip_adductors'], ['lats', 'traps_upper', 'forearm_flexors', ...ABS]),
  'kettlebell-deadlift': e(['glute_max', ...HAMS], [...QUADS, 'erector_spinae'], ['forearm_flexors', 'lats', 'abs_upper']),
  'cable-pull-through': e(['glute_max', ...HAMS], ['erector_spinae'], [...ABS, 'lats']),
  'single-leg-romanian-deadlift': e(['glute_max', ...HAMS], ['erector_spinae', 'hip_adductors'], ['glute_med', 'obliques', 'forearm_flexors']),

  // ------------------------------------------------------------------ leg curls
  'seated-leg-curl': e(HAMS, ['gastrocnemius'], []),
  'lying-leg-curl': e(HAMS, ['gastrocnemius'], []),
  'single-leg-lying-leg-curl': e(HAMS, ['gastrocnemius'], ['abs_lower']),
  'standing-leg-curl': e(HAMS, ['gastrocnemius'], ['glute_max', 'glute_med', 'erector_spinae']),
  // Nordic: hamstrings resist the fall at the knee; glutes and trunk keep the body in a straight line.
  'nordic-hamstring-curl': e(HAMS, ['gastrocnemius', 'glute_max'], ['erector_spinae', ...ABS]),
  'glute-ham-raise': e([...HAMS, 'glute_max'], ['gastrocnemius', 'erector_spinae'], [...ABS, 'hip_adductors']),

  // ------------------------------------------------------------------ hip thrusts and bridges
  'dumbbell-hip-thrust': e(['glute_max'], HAMS, ['glute_med', 'abs_lower', 'erector_spinae']),
  'single-leg-hip-thrust': e(['glute_max'], HAMS, ['glute_med', 'abs_lower', 'erector_spinae']),
  'smith-machine-hip-thrust': e(['glute_max'], HAMS, ['glute_med', 'abs_lower']),
  'glute-bridge': e(['glute_max'], HAMS, ['glute_med', 'abs_lower']),
  'single-leg-glute-bridge': e(['glute_max'], HAMS, ['glute_med', 'abs_lower', 'obliques']),
  'barbell-glute-bridge': e(['glute_max'], HAMS, ['glute_med', 'abs_lower']),
  // Frog pump: knees out puts the hips in external rotation, bringing the outer glutes in a little more.
  'frog-pump': e(['glute_max'], ['glute_med', ...HAMS], ['abs_lower']),
  'cable-glute-kickback': e(['glute_max'], HAMS, ['glute_med', 'erector_spinae', 'abs_lower']),
  'donkey-kick': e(['glute_max'], HAMS, ['glute_med', 'erector_spinae', ...ABS]),
  // Hips swing up from face-down: glutes lead, hamstrings and erectors finish the lift; grip holds the body on the pad.
  'reverse-hyperextension': e(['glute_max'], [...HAMS, 'erector_spinae'], ['forearm_flexors', 'abs_lower']),

  // ------------------------------------------------------------------ calf raises
  // Straight knees keep the gastrocnemius lengthened across the knee, so it leads; the soleus helps.
  'single-leg-calf-raise': e(['gastrocnemius'], ['soleus'], ['glute_med', 'tibialis_anterior']),
  'smith-machine-calf-raise': e(['gastrocnemius'], ['soleus'], ['traps_upper', 'erector_spinae']),
  'donkey-calf-raise': e(['gastrocnemius'], ['soleus'], ['erector_spinae']),
  // Bent knees slacken the gastrocnemius, so the soleus does most of the lift.
  'seated-calf-raise': e(['soleus'], ['gastrocnemius'], []),
  'seated-dumbbell-calf-raise': e(['soleus'], ['gastrocnemius'], []),
  'leg-press-calf-raise': e(['gastrocnemius'], ['soleus'], []),
};

export const LEG_MUSCLE_NOTES: Record<string, string> = {
  'front-squat': 'The front-rack bar keeps the torso upright, so the quads and glutes share the load, with the hamstrings and inner thighs assisting and the trunk bracing hard.',
  'dumbbell-front-squat': 'Dumbbells on the shoulders keep the torso tall, so the quads and glutes drive the squat while the trunk resists folding forward.',
  'smith-machine-squat': 'The guided bar takes away balance work, so the quads and glutes do the lifting with the hamstrings and adductors assisting.',
  'box-squat': 'Sitting back to a box shifts more work to the hips, so the glutes, hamstrings and adductors join the quads, with the trunk bracing.',
  'zercher-squat': 'Carrying the bar in the elbows forces an upright, braced torso, so the quads and glutes squat while the upper back, abs and arms hold the load.',
  'dumbbell-squat': 'A deep knee bend with weights at your sides loads the quads and glutes together; the hamstrings and inner thighs assist and your grip works to hold on.',
  'heel-elevated-goblet-squat': 'Raised heels let the knees travel further forward, which tends to shift the focus to the quads, with the glutes and inner thighs assisting.',
  'cyclist-squat': 'A narrow stance with raised heels keeps the torso upright and the knees forward, which commonly puts the emphasis on the quads.',
  'dumbbell-sumo-squat': 'A wide, turned-out stance brings the inner thighs and glutes in alongside the quads as you squat between your legs.',
  'sumo-goblet-squat': 'A wide stance with the weight held at the chest loads the inner thighs, glutes and quads together while the trunk stays upright.',
  'forward-lunge': 'Stepping forward and driving back up works the quads and glutes of the front leg, while the hip stabilisers keep the pelvis level.',
  'reverse-lunge': 'Stepping back puts the work on the front leg\'s quads and glutes, and the hip stabilisers keep the pelvis level on the narrow base.',
  'goblet-reverse-lunge': 'The weight at your chest encourages an upright trunk as the front leg\'s quads and glutes do the work and the abs brace.',
  'walking-lunge': 'Each step loads the quads and glutes of the leading leg, with the hamstrings assisting and the hip stabilisers working to keep you steady.',
  'bulgarian-split-squat': 'With the rear foot raised, the front leg\'s quads and glutes do most of the work while the glute med and inner thigh steady the pelvis.',
  'dumbbell-step-up': 'Driving up onto a box loads the quads and glutes of the stepping leg, with the hamstrings and calf assisting and the hip stabilisers steadying you.',
  'lateral-step-up': 'Stepping up side-on loads the quads and glutes, and the outer and inner hip muscles work harder to keep the pelvis level.',
  'lateral-lunge': 'Sitting back into one side lengthens the straight leg\'s inner thigh while the bent leg\'s glute and quads drive you back to the middle.',
  'curtsy-lunge': 'Crossing a leg behind loads the front leg\'s glutes (especially the outer glute) and quads, with the inner thigh assisting.',
  'pistol-squat': 'A single-leg deep squat loads the quads and glutes of the standing leg heavily, with the hip stabilisers and shin muscles working to balance.',
  'assisted-pistol-squat': 'Holding a support lets you squat deeply on one leg, loading the quads and glutes while the hip muscles keep you balanced.',
  'sissy-squat': 'Leaning back while the knees travel far forward stretches and loads the quads (the rectus femoris in particular), with the glutes and trunk holding a straight line.',
  'wall-sit': 'Holding a seated position against the wall keeps the quads working isometrically, with the glutes and inner thighs assisting.',
  'jump-squat': 'Squatting and then jumping loads the quads and glutes, with the calves and hamstrings assisting and the trunk bracing on landing.',
  'leg-extension': 'Straightening the knee against the pad isolates the quads; the seated hip position tends to bias the rectus femoris and little else assists.',
  'single-leg-leg-extension': 'Straightening one knee against the pad isolates that leg\'s quads, with little help from other muscles.',
  'leg-press': 'Pressing the platform away loads the quads mainly, with the glutes, hamstrings and inner thighs assisting while the machine supports your back.',
  'wide-stance-leg-press': 'A wider, higher foot position tends to bring the glutes and inner thighs in more alongside the quads.',
  'narrow-stance-leg-press': 'Feet close together on a lower platform tends to keep the focus on the quads, with the glutes assisting.',
  'single-leg-leg-press': 'Pressing with one leg loads that leg\'s quads, with the glutes and hamstrings assisting and the hip muscles resisting twisting.',
  'hack-squat': 'The back-supported angled squat loads the quads mainly, with the glutes and inner thighs assisting and no balance demand.',
  'barbell-hack-squat': 'Lifting a bar held behind the legs works like a squat and deadlift together: quads and glutes drive it, with the back and grip holding on.',
  'hip-abductor-machine': 'Pressing the legs apart works the outer hip muscles (glute medius), with the glute max assisting a little.',
  'hip-adductor-machine': 'Squeezing the legs together works the inner thigh muscles almost on their own.',
  'cable-hip-abduction': 'Lifting the leg out to the side against the cable works the outer hip, with the trunk muscles keeping you upright.',
  'cable-hip-adduction': 'Pulling the leg across the body against the cable works the inner thigh, while the standing leg\'s outer hip keeps you steady.',
  'stiff-leg-deadlift': 'Hinging at the hips with nearly straight legs loads the hamstrings and glutes as they lengthen, while the lower back holds the spine firm and the lats and grip hold the bar.',
  'dumbbell-romanian-deadlift': 'Pushing the hips back with soft knees stretches and loads the hamstrings and glutes; the lower back holds position and the grip and lats hold the weights.',
  'smith-machine-romanian-deadlift': 'A guided bar lets you focus on pushing the hips back, loading the hamstrings and glutes with the lower back holding a neutral spine.',
  'good-morning': 'Hinging forward with the bar on your back works the lower back, hamstrings and glutes together, with the abs bracing.',
  'sumo-deadlift': 'A wide stance and upright torso bring the inner thighs, glutes and quads into the pull, with the lower back, hamstrings and upper back assisting.',
  'trap-bar-deadlift': 'The bar around you lets the torso stay more upright, so the quads and glutes drive the lift with the hamstrings and back assisting.',
  'kettlebell-deadlift': 'A hip hinge to lift the kettlebell loads the glutes and hamstrings, with the quads and lower back assisting and the grip holding on.',
  'cable-pull-through': 'Hinging away from the cable and snapping the hips forward works the glutes and hamstrings, with the lower back and core bracing.',
  'single-leg-romanian-deadlift': 'Hinging on one leg loads the glute and hamstring of the standing leg, while the hip stabilisers and trunk work to keep you balanced.',
  'seated-leg-curl': 'Bending the knee against the roller works the hamstrings, with the calves assisting.',
  'lying-leg-curl': 'Curling the heels toward the glutes while lying face down works the hamstrings, with the calves assisting.',
  'single-leg-lying-leg-curl': 'Curling one heel toward the glute works that leg\'s hamstrings, with the calf assisting and the trunk keeping the hips down.',
  'standing-leg-curl': 'Bending one knee while standing works the hamstrings, while the standing-side hip and lower back muscles hold you steady.',
  'nordic-hamstring-curl': 'Lowering the body forward under control makes the hamstrings work hard at the knee, with the glutes and trunk holding the body straight.',
  'glute-ham-raise': 'Lifting the torso by bending the knees and extending the hips works the hamstrings and glutes together, with the calves and lower back assisting.',
  'dumbbell-hip-thrust': 'Driving the hips up against the weight loads the glutes mainly, with the hamstrings assisting.',
  'single-leg-hip-thrust': 'Thrusting the hips up on one leg loads that glute, with the hamstrings assisting and the outer hip and core keeping the pelvis level.',
  'smith-machine-hip-thrust': 'A guided bar lets you drive the hips up against load, working the glutes mainly with the hamstrings assisting.',
  'glute-bridge': 'Lifting the hips from the floor works the glutes mainly, with the hamstrings assisting.',
  'single-leg-glute-bridge': 'Bridging on one leg loads that glute and hamstring, while the outer hip and trunk keep the pelvis from dropping.',
  'barbell-glute-bridge': 'Pressing the hips up under a barbell loads the glutes mainly, with the hamstrings assisting.',
  'frog-pump': 'Bridging with the soles together and knees out works the glutes, with the outer hip muscles and hamstrings assisting.',
  'cable-glute-kickback': 'Kicking the leg back against the cable works the glute mainly, with the hamstrings assisting while the standing-side hip and trunk steady you.',
  'donkey-kick': 'Driving one heel up from all fours works the glutes, with the hamstrings assisting and the trunk and hip keeping the body steady.',
  'reverse-hyperextension': 'Swinging the legs up from face-down works the glutes first, with the hamstrings and lower back assisting.',
  'single-leg-calf-raise': 'Rising onto the ball of one foot with a straight knee works the calf (the gastrocnemius mostly, with the soleus assisting) while the hip and shin muscles steady you.',
  'smith-machine-calf-raise': 'Rising onto the toes under a bar with straight knees works the calves, mainly the gastrocnemius, with the soleus assisting.',
  'donkey-calf-raise': 'Rising onto the toes with the knees straight and hips hinged works the calves, mainly the gastrocnemius, with the soleus assisting.',
  'seated-calf-raise': 'With the knees bent, the soleus does most of the lifting, with the gastrocnemius helping less.',
  'seated-dumbbell-calf-raise': 'Raising the heels with the knees bent works the soleus mainly, with the gastrocnemius helping less.',
  'leg-press-calf-raise': 'Pressing the platform with the toes and straight legs works the calves, mainly the gastrocnemius, with the soleus assisting.',
};
