import type { FineMuscleId } from '../muscles.ts';
import type { CuratedEntry } from './index.ts';

/**
 * Curated fine-muscle targeting for the back, core and original (BASE) exercises.
 * Roles are qualitative (joint actions and commonly taught biomechanics), not measured activation.
 */
type M = FineMuscleId;
const m = (primary: M[], secondary: M[], stabilisers: M[]): CuratedEntry => ({ primary, secondary, stabilisers });

export const BACKCORE_MUSCLES: Record<string, CuratedEntry> = {
  // ------------------------------------------------------------ original (BASE) exercises
  // basis: flat horizontal press; sternal pec leads, front delts and triceps finish the lockout.
  'barbell-bench-press': m(['pec_mid'], ['pec_upper', 'pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'], ['rotator_cuff', 'serratus', 'forearm_flexors']),
  // basis: 30 degree incline shifts the work to the clavicular pec and front delts.
  'incline-dumbbell-press': m(['pec_upper', 'delt_front'], ['pec_mid', 'triceps_lateral', 'triceps_long'], ['serratus', 'rotator_cuff', 'forearm_flexors']),
  // basis: bodyweight horizontal press in a plank; the trunk holds a rigid line.
  'push-up': m(['pec_mid'], ['pec_upper', 'pec_lower', 'delt_front', 'triceps_lateral', 'serratus'], ['abs_upper', 'abs_lower', 'glute_max', 'erector_spinae', 'rotator_cuff']),
  // basis: vertical pull from a hang; shoulder extension and adduction (lats), elbow flexion and scapular depression assist.
  'pull-up': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear', 'brachioradialis'], ['forearm_flexors', 'abs_lower']),
  // basis: unsupported hinged row; lats and mid-back pull, spinal erectors hold the hinge.
  'bent-over-barbell-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'traps_lower', 'brachioradialis'], ['erector_spinae', 'glute_max', 'forearm_flexors']),
  // basis: standing overhead press; front and side delts drive, triceps lock out, upper traps/serratus rotate the blade.
  'dumbbell-overhead-press': m(['delt_front', 'delt_side'], ['triceps_lateral', 'triceps_long', 'traps_upper', 'serratus', 'pec_upper'], ['abs_upper', 'abs_lower', 'erector_spinae', 'rotator_cuff']),
  // basis: shoulder abduction to the side; side delt leads.
  'dumbbell-lateral-raise': m(['delt_side'], ['delt_front', 'traps_upper'], ['rotator_cuff', 'erector_spinae']),
  // basis: elbow flexion with a supinated start; biceps drive, elbow flexors assist.
  'dumbbell-bicep-curl': m(['biceps'], ['brachioradialis', 'forearm_flexors'], ['delt_front', 'abs_upper']),
  // basis: elbow extension against body weight; shoulder extension also loads the chest and front delts.
  'tricep-bench-dip': m(['triceps_lateral', 'triceps_long'], ['pec_lower', 'delt_front'], ['serratus', 'rotator_cuff', 'forearm_flexors']),
  // basis: overhead elbow extension; the long head crosses the shoulder and is stretched overhead.
  'overhead-tricep-extension': m(['triceps_long'], ['triceps_lateral'], ['rotator_cuff', 'abs_upper', 'forearm_flexors']),
  // basis: neutral-grip curl plus wrist work; elbow and wrist flexors are the movers.
  'hammer-wrist-curl': m(['biceps', 'brachioradialis', 'forearm_flexors'], ['forearm_extensors'], ['delt_front']),
  // basis: high plank with alternating hand lifts; the trunk resists rotation and the standing arm stabilises.
  'plank-shoulder-tap': m(['abs_upper', 'abs_lower', 'obliques'], ['delt_front', 'serratus', 'pec_mid'], ['glute_max', 'glute_med', 'rotator_cuff', 'erector_spinae']),
  // basis: an isometric plank and brace hold; abs hold the trunk against sag.
  'dead-bug-core': m(['abs_upper', 'abs_lower'], ['obliques', 'serratus', 'glute_max', 'delt_front'], ['erector_spinae', 'rectus_femoris']),
  // basis: knee and hip extension under a bar on the back; quads and glutes drive, trunk braces.
  'barbell-back-squat': m(['vastus_lateralis', 'vastus_medialis', 'glute_max'], ['rectus_femoris', 'hip_adductors', 'hamstrings_lateral', 'soleus'], ['erector_spinae', 'abs_upper', 'traps_upper']),
  // basis: single-leg knee and hip extension; glute med keeps the pelvis level.
  'dumbbell-split-lunge': m(['vastus_lateralis', 'vastus_medialis', 'glute_max'], ['rectus_femoris', 'hip_adductors', 'hamstrings_medial', 'soleus'], ['glute_med', 'abs_upper', 'erector_spinae', 'forearm_flexors', 'tibialis_anterior']),
  // basis: hip hinge with near-straight knees; hamstrings and glutes lengthen then extend the hip.
  'romanian-deadlift': m(['hamstrings_medial', 'hamstrings_lateral', 'glute_max'], ['erector_spinae', 'hip_adductors'], ['lats', 'traps_mid', 'forearm_flexors', 'abs_upper']),
  // basis: floor pull; hip and trunk extensors lead, quads push through the floor, upper back and grip hold the bar.
  'conventional-deadlift': m(['glute_max', 'erector_spinae', 'hamstrings_medial', 'hamstrings_lateral'], ['vastus_lateralis', 'vastus_medialis', 'rectus_femoris', 'hip_adductors'], ['traps_upper', 'traps_mid', 'lats', 'forearm_flexors', 'abs_upper']),
  // basis: bridge; hip extension against the bar with shins vertical at the top.
  'barbell-hip-thrust': m(['glute_max'], ['hamstrings_lateral', 'hamstrings_medial', 'hip_adductors', 'vastus_lateralis'], ['glute_med', 'abs_upper', 'erector_spinae']),
  // basis: straight-knee plantar flexion; gastrocnemius leads, soleus assists.
  'standing-calf-raise': m(['gastrocnemius'], ['soleus'], ['tibialis_anterior', 'forearm_flexors']),
  // basis: ballistic hip hinge; hip extensors drive, trunk and grip resist the swinging bell.
  'kettlebell-swing': m(['glute_max', 'hamstrings_medial', 'hamstrings_lateral'], ['erector_spinae', 'vastus_lateralis', 'delt_front'], ['abs_upper', 'obliques', 'lats', 'forearm_flexors']),
  // basis: front-loaded squat; upright torso, quads and glutes drive, trunk and upper back hold the weight.
  'goblet-squat': m(['vastus_lateralis', 'vastus_medialis', 'glute_max'], ['rectus_femoris', 'hip_adductors'], ['abs_upper', 'erector_spinae', 'rhomboids', 'biceps', 'forearm_flexors']),
  // basis: unloaded squat; same movers as a loaded squat with less trunk demand.
  'bodyweight-squat': m(['vastus_lateralis', 'vastus_medialis', 'glute_max'], ['rectus_femoris', 'hip_adductors', 'hamstrings_medial', 'soleus'], ['erector_spinae', 'abs_upper']),
  // basis: wide-stance lateral squat; the bent leg extends, the straight leg lengthens through the inner thigh.
  'cossack-squat': m(['glute_max', 'vastus_lateralis', 'hip_adductors'], ['vastus_medialis', 'rectus_femoris', 'hamstrings_medial', 'glute_med'], ['abs_upper', 'erector_spinae', 'tibialis_anterior', 'soleus']),

  // ------------------------------------------------------------ back: barbell and dumbbell rows
  // basis: strict floor-to-bar row from a horizontal torso; the torso is fixed, lats and mid-back pull.
  'pendlay-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'brachioradialis'], ['erector_spinae', 'hamstrings_lateral', 'forearm_flexors']),
  // basis: supinated grip pulls the elbows close and recruits the biceps more.
  'underhand-barbell-row': m(['lats', 'rhomboids'], ['biceps', 'traps_mid', 'delt_rear', 'brachioradialis'], ['erector_spinae', 'glute_max', 'forearm_flexors']),
  // basis: two-dumbbell hinged row; torso unsupported.
  'bent-over-dumbbell-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'brachioradialis'], ['erector_spinae', 'glute_max', 'forearm_flexors']),
  // basis: one hand and knee supported on a bench; lats pull toward the hip, trunk is partly supported.
  'single-arm-dumbbell-row': m(['lats', 'rhomboids'], ['traps_mid', 'delt_rear', 'biceps', 'brachioradialis'], ['forearm_flexors', 'obliques']),
  // basis: landmine row with a hinged torso; unsupported.
  't-bar-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'brachioradialis'], ['erector_spinae', 'glute_max', 'forearm_flexors']),
  // basis: staggered one-arm landmine row; torso unsupported and resists a little rotation.
  'meadows-row': m(['lats', 'rhomboids'], ['traps_mid', 'delt_rear', 'biceps', 'brachioradialis'], ['erector_spinae', 'obliques', 'forearm_flexors']),
  // basis: partial deadlift from pins; hip and back extensors lead, upper back and traps hold the bar at lockout.
  'rack-pull': m(['erector_spinae', 'glute_max', 'traps_upper'], ['hamstrings_lateral', 'hamstrings_medial', 'traps_mid', 'rhomboids', 'vastus_lateralis'], ['lats', 'forearm_flexors', 'abs_upper']),

  // ------------------------------------------------------------ back: cable, machine and bodyweight rows
  // basis: seated horizontal pull; torso is upright and unsupported so erectors hold position.
  'seated-cable-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'brachioradialis'], ['erector_spinae', 'forearm_flexors']),
  // basis: wide straight-bar grip with elbows flared; pulls shift to the mid-back and rear delts.
  'wide-grip-seated-cable-row': m(['rhomboids', 'traps_mid'], ['lats', 'delt_rear', 'biceps', 'rotator_cuff'], ['erector_spinae', 'forearm_flexors']),
  // basis: one-arm cable row; the trunk resists rotation toward the working side.
  'single-arm-cable-row': m(['lats', 'rhomboids'], ['traps_mid', 'delt_rear', 'biceps', 'brachioradialis'], ['obliques', 'erector_spinae', 'forearm_flexors']),
  // basis: chest pad supports the torso; lats and mid-back pull.
  'seated-machine-row': m(['lats', 'rhomboids'], ['traps_mid', 'delt_rear', 'biceps', 'brachioradialis'], ['forearm_flexors']),
  // basis: high handles, elbows wide and above the torso; mid-back and rear delts lead.
  'machine-high-row': m(['rhomboids', 'traps_mid', 'lats'], ['delt_rear', 'biceps', 'traps_lower'], ['forearm_flexors']),
  // basis: supported chest pad removes the trunk-holding job.
  'machine-chest-supported-row': m(['lats', 'rhomboids'], ['traps_mid', 'delt_rear', 'biceps', 'brachioradialis'], ['forearm_flexors']),
  // basis: lying on an incline bench; elbows travel back, mid-back and lats pull, no spinal holding.
  'chest-supported-dumbbell-row': m(['rhomboids', 'traps_mid', 'lats'], ['delt_rear', 'biceps', 'brachioradialis'], ['forearm_flexors']),
  // basis: bodyweight row under a bar; the body is held as a plank so abs, glutes and erectors hold the line.
  'inverted-row': m(['lats', 'rhomboids', 'traps_mid'], ['delt_rear', 'biceps', 'brachioradialis'], ['abs_upper', 'glute_max', 'erector_spinae', 'forearm_flexors']),

  // ------------------------------------------------------------ back: vertical pulls
  // basis: overhead pull to the upper chest; shoulder adduction and extension is the lats' action.
  'lat-pulldown': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_upper']),
  // basis: wide overhand grip; the largest lat stretch and a pull toward the upper chest.
  'wide-grip-lat-pulldown': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_upper']),
  // basis: narrow neutral V-handle; elbows pass close to the body, elbow flexors work more.
  'close-grip-lat-pulldown': m(['lats'], ['biceps', 'brachioradialis', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_upper']),
  // basis: palms-facing handles; elbow flexors including brachioradialis assist.
  'neutral-grip-lat-pulldown': m(['lats'], ['biceps', 'brachioradialis', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_upper']),
  // basis: supinated grip puts the biceps in a strong line of pull.
  'reverse-grip-lat-pulldown': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_upper']),
  // basis: shoulder extension with nearly straight arms; the lats work without much elbow flexion.
  'straight-arm-pulldown': m(['lats'], ['triceps_long', 'delt_rear', 'traps_lower'], ['abs_upper', 'serratus', 'forearm_flexors']),
  // basis: one-arm cable pulled in an arc down and across; lats lead, rear delt and triceps long head assist.
  'circular-cable-pulldown': m(['lats'], ['delt_rear', 'triceps_long', 'traps_lower'], ['obliques', 'abs_upper', 'forearm_flexors']),
  // basis: supinated hang pull; biceps work as strongly as in a curl, lats still lead.
  'chin-up': m(['lats', 'biceps'], ['rhomboids', 'traps_lower', 'delt_rear', 'brachioradialis'], ['forearm_flexors', 'abs_lower']),
  // basis: wide overhand hang; lats lead with less elbow-flexor help.
  'wide-grip-pull-up': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_lower']),
  // basis: parallel handles; the elbow flexors including brachioradialis assist.
  'neutral-grip-pull-up': m(['lats'], ['biceps', 'brachioradialis', 'rhomboids', 'traps_lower', 'delt_rear'], ['forearm_flexors', 'abs_lower']),
  // basis: machine or band takes part of body weight; same movers as a pull-up with less trunk control needed.
  'assisted-pull-up': m(['lats'], ['biceps', 'rhomboids', 'traps_lower', 'delt_rear', 'brachioradialis'], ['forearm_flexors']),

  // ------------------------------------------------------------ back: extensions
  // basis: trunk extension over a hip-height pad; erectors and glutes lift the torso, hamstrings assist hip extension.
  'hyperextension': m(['erector_spinae', 'glute_max'], ['hamstrings_lateral', 'hamstrings_medial'], ['traps_mid', 'hip_adductors']),
  // basis: lying extension; back muscles and glutes lift the limbs and chest.
  'superman': m(['erector_spinae', 'glute_max'], ['hamstrings_lateral', 'hamstrings_medial', 'traps_mid', 'rhomboids', 'delt_rear'], ['neck']),

  // ------------------------------------------------------------ core: crunch family
  // basis: spinal flexion lifting the shoulders; upper rectus abdominis leads.
  'crunch': m(['abs_upper'], ['abs_lower', 'obliques'], []),
  // basis: pelvis curls toward the ribs; lower abs lead and hip flexors assist.
  'reverse-crunch': m(['abs_lower'], ['hip_flexors', 'abs_upper', 'obliques'], []),
  // basis: alternating twisting crunch; obliques join the rectus abdominis.
  'bicycle-crunch': m(['abs_upper', 'obliques'], ['abs_lower', 'hip_flexors'], []),
  // basis: trunk curl through a large range; hip flexors assist once the lower back leaves the floor.
  'sit-up': m(['abs_upper'], ['hip_flexors', 'rectus_femoris', 'abs_lower', 'obliques'], []),
  // basis: incline raises the range and hip-flexor involvement; feet are anchored.
  'decline-sit-up': m(['abs_upper'], ['hip_flexors', 'rectus_femoris', 'abs_lower', 'obliques'], []),
  // basis: trunk and legs meet in a V; both abs regions and hip flexors work.
  'v-up': m(['abs_upper', 'abs_lower'], ['hip_flexors', 'rectus_femoris', 'obliques'], []),
  // basis: small alternating leg lifts; hip flexors move the legs, lower abs stop the pelvis tipping forward.
  'flutter-kicks': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'rectus_femoris'], ['obliques']),
  // basis: straight legs raised from the floor; hip flexors lift, lower abs tilt the pelvis.
  'lying-leg-raise': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'obliques', 'rectus_femoris'], []),
  // basis: crunch reaching toward raised feet; upper abs flex the trunk.
  'toe-touch-crunch': m(['abs_upper'], ['abs_lower', 'obliques', 'hip_flexors'], []),
  // basis: machine crunch with a fixed seat; abs flex the trunk against resistance.
  'machine-ab-crunch': m(['abs_upper'], ['abs_lower', 'obliques'], []),
  // basis: kneeling spinal flexion against a cable; abs flex while hips stay still.
  'cable-crunch': m(['abs_upper'], ['abs_lower', 'obliques'], ['serratus']),

  // ------------------------------------------------------------ core: holds and anti-extension
  // basis: posterior pelvic tilt hold with arms and legs extended; abs resist arching, so they act as primary movers of the hold.
  'hollow-body-hold': m(['abs_upper', 'abs_lower'], ['hip_flexors', 'obliques', 'rectus_femoris'], ['delt_front']),
  // basis: alternating limb lowers on the back; abs resist the lower back arching.
  'dead-bug': m(['abs_upper', 'abs_lower'], ['obliques', 'hip_flexors'], ['delt_front', 'serratus']),
  // basis: isometric hold on forearms; abs resist sagging of the trunk.
  'forearm-plank': m(['abs_upper', 'abs_lower'], ['obliques', 'serratus', 'delt_front', 'glute_max'], ['erector_spinae', 'rectus_femoris']),
  // basis: lateral isometric hold; obliques resist the hips dropping, glute med keeps the pelvis level.
  'side-plank': m(['obliques'], ['glute_med', 'erector_spinae'], ['serratus', 'delt_side', 'rotator_cuff']),
  // basis: dynamic plank with alternating knee drives; lower abs and hip flexors pull the knees in.
  'mountain-climber': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'obliques', 'rectus_femoris', 'delt_front', 'serratus'], ['triceps_lateral', 'pec_mid', 'erector_spinae']),
  // basis: moving between forearm and hand plank; trunk holds while the arms press.
  'plank-up-down': m(['abs_upper', 'abs_lower'], ['triceps_lateral', 'delt_front', 'pec_mid', 'obliques', 'serratus'], ['glute_max', 'erector_spinae']),
  // basis: rolling out resists spinal extension; abs lead, lats and serratus control the shoulder, erectors stop sag.
  'ab-wheel-rollout': m(['abs_upper', 'abs_lower'], ['obliques', 'delt_front', 'hip_flexors'], ['lats', 'serratus', 'erector_spinae']),
  // basis: opposite arm and leg extended on all fours; back extensors and glutes lift, abs stop the trunk twisting.
  'bird-dog': m(['erector_spinae', 'glute_max'], ['hamstrings_medial', 'delt_front', 'obliques'], ['abs_upper', 'abs_lower', 'glute_med', 'serratus', 'rotator_cuff']),

  // ------------------------------------------------------------ core: leg and knee raises
  // basis: hanging leg lift; hip flexors lift, lower abs tilt the pelvis, grip and lats hold the hang.
  'hanging-leg-raise': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'obliques', 'rectus_femoris'], ['forearm_flexors', 'lats']),
  // basis: bent-knee hanging version; a shorter lever than the straight-leg raise.
  'hanging-knee-raise': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'obliques'], ['forearm_flexors', 'lats']),
  // basis: forearm-supported version; padded back and arms mean little hold-on work.
  'captains-chair-knee-raise': m(['abs_lower', 'hip_flexors'], ['abs_upper', 'obliques'], []),

  // ------------------------------------------------------------ core: rotation and anti-rotation
  // basis: seated trunk rotation; obliques rotate while the V-sit holds posture.
  'russian-twist': m(['obliques'], ['abs_upper', 'abs_lower', 'hip_flexors'], ['erector_spinae']),
  // basis: adds a plate held in front; same trunk rotation with more load for obliques and shoulders.
  'weighted-russian-twist': m(['obliques'], ['abs_upper', 'abs_lower', 'hip_flexors', 'delt_front'], ['erector_spinae', 'forearm_flexors']),
  // basis: diagonal pull high to low; obliques rotate and flex the trunk, lats and hips assist.
  'woodchopper-high-to-low': m(['obliques'], ['abs_upper', 'lats', 'glute_max', 'delt_front'], ['erector_spinae', 'glute_med', 'forearm_flexors']),
  // basis: diagonal lift low to high; obliques rotate and extend, shoulders and hips assist.
  'woodchopper-low-to-high': m(['obliques'], ['abs_upper', 'delt_front', 'delt_side', 'glute_max'], ['erector_spinae', 'glute_med', 'forearm_flexors']),
  // basis: pressing a cable away from the chest; the trunk resists being pulled into rotation.
  'pallof-press': m(['obliques', 'abs_upper'], ['delt_front', 'serratus', 'pec_mid'], ['glute_med', 'glute_max', 'erector_spinae', 'forearm_flexors']),
  // basis: lateral trunk flexion against a dumbbell; obliques bend the trunk, back muscles control the return.
  'dumbbell-side-bend': m(['obliques'], ['erector_spinae', 'abs_upper'], ['forearm_flexors', 'glute_med']),
  // basis: lateral trunk flexion against a cable.
  'cable-side-bend': m(['obliques'], ['erector_spinae', 'abs_upper'], ['forearm_flexors', 'glute_med']),
  // basis: rotating a landmine arc side to side; obliques turn the trunk, hips and lats assist.
  'landmine-rotation': m(['obliques'], ['abs_upper', 'delt_front', 'lats', 'glute_max'], ['erector_spinae', 'glute_med', 'serratus', 'forearm_flexors']),
};

export const BACKCORE_MUSCLE_NOTES: Record<string, string> = {
  'barbell-bench-press': 'A flat press mainly loads the middle of the chest, with front delts and triceps helping to finish the rep.',
  'incline-dumbbell-press': 'The incline angle usually shifts more of the work to the upper chest and front delts, with triceps assisting.',
  'push-up': 'The chest does most of the pressing, with front delts, triceps and serratus helping while the trunk stays rigid.',
  'pull-up': 'Pulling your body up from a hang mostly works the lats, with biceps, mid-back and rear delts assisting.',
  'bent-over-barbell-row': 'The lats and mid-back pull the bar to the torso while the lower back holds the bent-over position.',
  'dumbbell-overhead-press': 'Front and side delts press the weights overhead, with triceps and upper traps helping and the trunk bracing.',
  'dumbbell-lateral-raise': 'Lifting the arms out to the side is mainly side-delt work, with upper traps and front delts helping a little.',
  'dumbbell-bicep-curl': 'Bending the elbow against the dumbbell mainly works the biceps, with forearm muscles assisting.',
  'tricep-bench-dip': 'Straightening the elbows targets the triceps, with the lower chest and front delts helping as you push the body up.',
  'overhead-tricep-extension': 'Holding the arms overhead puts the long head of the triceps in a stretched position, so it is likely the main worker.',
  'hammer-wrist-curl': 'A neutral grip curl shares work between biceps, brachioradialis and wrist flexors, so the forearms are involved too.',
  'plank-shoulder-tap': 'The abs and obliques work to stop the hips twisting as one hand leaves the floor, with the shoulders supporting.',
  'dead-bug-core': 'Holding a braced plank asks the abs to keep the trunk straight, with obliques, glutes and shoulders helping.',
  'barbell-back-squat': 'Quads and glutes drive the standing up, with the trunk and upper back bracing the bar.',
  'dumbbell-split-lunge': 'One leg does most of the work, with the quads and glute driving up and the glute med steadying the pelvis.',
  'romanian-deadlift': 'Hinging the hips back stretches and loads the hamstrings and glutes, with the lower back holding a flat spine.',
  'conventional-deadlift': 'The glutes, hamstrings and lower back lift the weight from the floor, with quads helping and the upper back and grip holding the bar.',
  'barbell-hip-thrust': 'Driving the hips up works the glutes most, with hamstrings and inner thighs assisting.',
  'standing-calf-raise': 'Rising onto the toes with straight knees mainly works the calf, with the deeper soleus helping.',
  'kettlebell-swing': 'A powerful hip extension from the glutes and hamstrings swings the bell, with the trunk and grip controlling it.',
  'goblet-squat': 'Quads and glutes drive the squat while the weight held in front makes the trunk and upper back work to stay upright.',
  'bodyweight-squat': 'Quads and glutes move the body up and down, with the trunk keeping you upright.',
  'cossack-squat': 'Sinking to one side works the glutes, quads and inner thigh of the bent leg while the straight leg gets stretched.',
  'pendlay-row': 'Each rep restarts from the floor so the lats and mid-back pull the bar while the back stays held flat.',
  'underhand-barbell-row': 'An underhand grip tends to bring the elbows closer and give the biceps more of a role alongside the lats.',
  'bent-over-dumbbell-row': 'The lats and mid-back pull the dumbbells up while the lower back holds the hinged position.',
  'single-arm-dumbbell-row': 'With one hand on the bench the lats and mid-back pull the dumbbell toward the hip, with biceps assisting.',
  't-bar-row': 'A hinged landmine row works the lats and mid-back, with biceps and rear delts assisting and the lower back holding the position.',
  'meadows-row': 'Pulling a landmine bar from a staggered stance works the lats and mid-back, with the trunk resisting a little twist.',
  'rack-pull': 'A partial deadlift from pins loads the lower back, glutes and upper traps hardest, with hamstrings helping and grip holding the bar.',
  'seated-cable-row': 'Pulling the handle to the torso works the lats and mid-back, with biceps and rear delts assisting and the lower back holding you upright.',
  'wide-grip-seated-cable-row': 'A wide grip with flared elbows tends to shift work toward the mid-back and rear delts, with the lats helping.',
  'single-arm-cable-row': 'One arm pulls at a time, so the lats and mid-back work while the obliques help keep the trunk from twisting.',
  'seated-machine-row': 'Pulling the handles back works the lats and mid-back, with biceps and rear delts helping and the chest pad steadying you.',
  'machine-high-row': 'High handles and wide elbows tend to emphasise the mid-back and lats, with rear delts and biceps assisting.',
  'machine-chest-supported-row': 'The chest pad supports the torso, so the lats and mid-back can do the pulling without the lower back having to hold you.',
  'chest-supported-dumbbell-row': 'Lying on the bench lets the mid-back and lats pull the dumbbells up without the lower back doing any holding.',
  'inverted-row': 'Pulling the chest to a bar works the lats and mid-back, with the abs, glutes and lower back holding the body straight.',
  'lat-pulldown': 'Pulling the bar down to the upper chest mainly works the lats, with biceps, mid-back and rear delts assisting.',
  'wide-grip-lat-pulldown': 'A wide grip and a pull toward the upper chest emphasise the lats, with biceps and mid-back assisting.',
  'close-grip-lat-pulldown': 'A closer grip lets the elbows travel lower and brings the elbow flexors in more, while the lats still lead.',
  'neutral-grip-lat-pulldown': 'Palms-facing handles favour a natural elbow path, so the lats lead with biceps and forearm muscles assisting.',
  'reverse-grip-lat-pulldown': 'An underhand grip tends to give the biceps a stronger role beside the lats.',
  'straight-arm-pulldown': 'Pushing the bar down with nearly straight arms isolates the lats, with the triceps long head and rear delts helping.',
  'circular-cable-pulldown': 'Sweeping the handle down and across works the lats, with the rear delt and triceps long head assisting.',
  'chin-up': 'An underhand grip pulls the biceps in as co-workers with the lats, so arms feel this more than a standard pull-up.',
  'wide-grip-pull-up': 'A wider overhand grip leaves the lats doing most of the pull, with the biceps and mid-back helping.',
  'neutral-grip-pull-up': 'Palms-facing handles let the lats lead, with biceps and forearm elbow flexors assisting.',
  'assisted-pull-up': 'The assistance reduces the load, but the lats still do the pulling, with biceps and mid-back helping.',
  'hyperextension': 'Raising the torso over a pad works the lower back and glutes, with hamstrings assisting.',
  'superman': 'Lifting the arms and legs off the floor works the lower back and glutes, with mid-back and hamstrings helping.',
  'crunch': 'Curling the shoulders off the floor mainly works the upper abs, with obliques and lower abs assisting.',
  'reverse-crunch': 'Curling the hips toward the ribs works the lower abs, with hip flexors helping.',
  'bicycle-crunch': 'Twisting the trunk toward each knee works the abs and obliques together.',
  'sit-up': 'Sitting all the way up mainly works the upper abs, with hip flexors helping as you rise.',
  'decline-sit-up': 'The decline makes the range bigger, so the abs and hip flexors both work harder to sit up.',
  'v-up': 'Lifting trunk and legs together asks both abs regions to work, with hip flexors assisting.',
  'flutter-kicks': 'Small alternating leg lifts load the hip flexors and lower abs, which hold the lower back from arching.',
  'lying-leg-raise': 'Raising straight legs works the hip flexors and lower abs, with the upper abs and obliques assisting.',
  'toe-touch-crunch': 'Reaching toward raised feet is upper-ab work, with the lower abs, obliques and hip flexors helping.',
  'machine-ab-crunch': 'The seat is fixed, so the abs can curl the trunk against the machine resistance with obliques assisting.',
  'cable-crunch': 'Curling down against the cable works the upper abs, with obliques and lower abs helping.',
  'hollow-body-hold': 'Holding a flattened low back with arms and legs extended makes the abs work to resist arching, with hip flexors helping.',
  'dead-bug': 'The abs work to keep the low back flat while the arms and legs move away from the body.',
  'forearm-plank': 'The abs work to keep the trunk from sagging, with obliques, serratus and glutes helping and the lower back bracing.',
  'side-plank': 'The obliques resist the hips dropping sideways, with the glute med and shoulder stabilisers helping.',
  'mountain-climber': 'Driving the knees in works the lower abs and hip flexors while the shoulders and trunk hold the plank.',
  'plank-up-down': 'The abs hold the trunk straight while triceps, shoulders and chest press you between forearms and hands.',
  'ab-wheel-rollout': 'The abs resist the body extending as the wheel rolls out, with lats, serratus and the lower back controlling the shoulders and spine.',
  'bird-dog': 'Reaching an arm and the opposite leg works the back extensors and glutes, with the abs and hips keeping the trunk still.',
  'hanging-leg-raise': 'Lifting straight legs from a hang works the lower abs and hip flexors, with grip and lats holding you on the bar.',
  'hanging-knee-raise': 'Bending the knees makes the raise easier, but the lower abs and hip flexors still do the lifting while grip holds you up.',
  'captains-chair-knee-raise': 'Supported by the pads, the lower abs and hip flexors can lift the knees without much grip work.',
  'russian-twist': 'Turning the trunk side to side mainly works the obliques, with abs and hip flexors holding the seated position.',
  'weighted-russian-twist': 'Adding a plate makes the obliques work harder to rotate the trunk, with abs and shoulders helping.',
  'woodchopper-high-to-low': 'Pulling the cable diagonally down works the obliques, with lats, glutes and abs assisting the rotation.',
  'woodchopper-low-to-high': 'Lifting the cable diagonally up works the obliques, with shoulders, glutes and abs assisting the rotation.',
  'pallof-press': 'The obliques and abs work to resist the cable twisting you as the handle is pressed away.',
  'dumbbell-side-bend': 'Bending sideways against the dumbbell mainly works the obliques, with the lower back helping control the return.',
  'cable-side-bend': 'Bending sideways against the cable mainly works the obliques, with the lower back helping control the return.',
  'landmine-rotation': 'Swinging the landmine bar side to side works the obliques, with shoulders, lats and hips assisting.',
};
