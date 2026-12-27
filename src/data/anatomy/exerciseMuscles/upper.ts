import type { CuratedEntry } from './index.ts';
import type { FineMuscleId } from '../muscles.ts';

/**
 * Curated fine-muscle targeting for the chest, shoulders and arms library files.
 * Roles are qualitative and follow joint actions and line of pull (standard anatomy/biomechanics teaching):
 * primary = drives the movement or is the target; secondary = significant assistants; stabilisers = hold posture or joint position.
 * Not measured activation.
 */
type M = FineMuscleId;
const e = (primary: M[], secondary: M[], stabilisers: M[]): CuratedEntry => ({ primary, secondary, stabilisers });

export const UPPER_MUSCLES: Record<string, CuratedEntry> = {
  // basis: flat/level pressing = horizontal adduction + elbow extension; sternal (mid) fibres lead, whole pec major and triceps assist.
  'flat-dumbbell-press': e(['pec_mid'], ['pec_lower', 'pec_upper', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'rotator_cuff']),
  'smith-machine-bench-press': e(['pec_mid'], ['pec_lower', 'pec_upper', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus']),
  'machine-chest-press': e(['pec_mid'], ['pec_lower', 'pec_upper', 'delt_front', 'triceps_lateral', 'triceps_long'], []),
  'dumbbell-squeeze-press': e(['pec_mid'], ['pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'rotator_cuff']),
  // basis: floor stops the elbows at the torso, shortening range so the triceps share more of the work.
  'dumbbell-floor-press': e(['pec_mid', 'triceps_lateral'], ['pec_lower', 'triceps_long', 'delt_front'], ['serratus', 'rotator_cuff']),
  // basis: standing band/cable presses are pushing patterns with a free torso, so the trunk resists the pull.
  'resistance-band-chest-press': e(['pec_mid'], ['pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'abs_upper', 'obliques']),
  'cable-chest-press': e(['pec_mid'], ['pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'abs_upper', 'obliques']),

  // basis: raised bench puts the humerus path in line with the clavicular fibres; front delts and triceps assist more.
  'incline-barbell-bench-press': e(['pec_upper'], ['delt_front', 'pec_mid', 'triceps_lateral', 'triceps_long'], ['serratus', 'rotator_cuff']),
  'machine-incline-press': e(['pec_upper'], ['delt_front', 'pec_mid', 'triceps_lateral', 'triceps_long'], []),
  // basis: lowered head/downward press line follows the costal (lower) fibres; less front-delt involvement.
  'decline-barbell-bench-press': e(['pec_lower'], ['pec_mid', 'triceps_lateral', 'triceps_long', 'delt_front'], ['serratus', 'rotator_cuff']),
  'decline-dumbbell-press': e(['pec_lower'], ['pec_mid', 'triceps_lateral', 'triceps_long', 'delt_front'], ['serratus', 'rotator_cuff']),

  // basis: flyes are horizontal adduction with the elbow fixed; the path (level/down/up) shifts which pec fibres line up. Biceps cross the shoulder and hold the elbow bend.
  'mid-cable-fly': e(['pec_mid'], ['delt_front', 'pec_lower', 'pec_upper'], ['biceps', 'serratus', 'rotator_cuff']),
  // record: pulleys high, hands travel down to lower chest => lower/costal fibres (matches the library convention).
  'high-to-low-cable-fly': e(['pec_lower'], ['pec_mid', 'delt_front'], ['biceps', 'serratus', 'abs_upper', 'obliques']),
  // record: pulleys low, hands sweep up to upper chest => clavicular fibres.
  'low-to-high-cable-fly': e(['pec_upper'], ['pec_mid', 'delt_front'], ['biceps', 'serratus', 'abs_upper']),
  // record: pulleys high, hands pass the midline down to hip level => lower and mid chest, with hands crossing for full adduction.
  'cable-crossover': e(['pec_lower', 'pec_mid'], ['delt_front'], ['biceps', 'serratus', 'abs_upper', 'obliques']),
  'pec-deck-fly': e(['pec_mid'], ['delt_front', 'pec_lower'], ['serratus']),
  'dumbbell-fly': e(['pec_mid'], ['pec_lower', 'delt_front'], ['biceps', 'serratus', 'rotator_cuff']),
  'incline-dumbbell-fly': e(['pec_upper'], ['pec_mid', 'delt_front'], ['biceps', 'serratus', 'rotator_cuff']),

  // basis: pullover = shoulder extension from overhead; lats and lower/sternal pec fibres pull the arm down, triceps long head crosses the shoulder.
  'dumbbell-pullover': e(['lats', 'pec_lower'], ['pec_mid', 'triceps_long'], ['serratus', 'abs_upper']),
  'barbell-pullover': e(['lats', 'pec_lower'], ['pec_mid', 'triceps_long'], ['serratus', 'abs_upper']),

  // basis: forward-leaning dip is a downward-pressing path (like decline press) plus elbow extension.
  'chest-dip': e(['pec_lower', 'triceps_lateral'], ['pec_mid', 'triceps_long', 'delt_front'], ['serratus', 'abs_upper', 'rotator_cuff']),

  // basis: push-up angle changes the press line: hands raised ~ decline-style (lower chest), feet raised ~ incline-style (upper chest). Core and serratus hold the plank.
  'incline-push-up': e(['pec_lower'], ['pec_mid', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'abs_upper', 'obliques']),
  'decline-push-up': e(['pec_upper'], ['pec_mid', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'abs_upper', 'obliques', 'rotator_cuff']),
  'wide-grip-push-up': e(['pec_mid'], ['delt_front', 'triceps_lateral', 'pec_lower'], ['serratus', 'abs_upper', 'obliques']),
  'knee-push-up': e(['pec_mid'], ['pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'], ['serratus', 'abs_upper']),
  'archer-push-up': e(['pec_mid'], ['pec_lower', 'delt_front', 'triceps_lateral'], ['serratus', 'abs_upper', 'obliques']),

  // basis: overhead pressing = shoulder flexion/abduction + elbow extension; front delt leads, side delt, upper pec and triceps assist, traps/serratus rotate the blade.
  'barbell-overhead-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], ['serratus', 'traps_lower', 'rotator_cuff', 'abs_upper', 'obliques', 'erector_spinae']),
  'seated-barbell-shoulder-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], ['serratus', 'rotator_cuff']),
  'seated-dumbbell-shoulder-press': e(['delt_front', 'delt_side'], ['triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], ['serratus', 'rotator_cuff']),
  'arnold-press': e(['delt_front', 'delt_side'], ['triceps_lateral', 'triceps_long', 'biceps', 'traps_upper'], ['serratus', 'rotator_cuff']),
  'machine-shoulder-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], []),
  'smith-machine-shoulder-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], ['serratus']),
  // basis: leg drive adds hip/knee extension; the trunk must transmit force.
  'push-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'traps_upper', 'glute_max', 'vastus_lateralis', 'vastus_medialis'], ['serratus', 'abs_upper', 'obliques', 'erector_spinae']),
  // basis: angled one-arm press: front delt and upper pec drive it, serratus protracts the blade, trunk resists rotation.
  'landmine-press': e(['delt_front', 'pec_upper'], ['serratus', 'triceps_lateral', 'delt_side'], ['obliques', 'abs_upper', 'rotator_cuff']),
  // basis: floor seat removes back support, so trunk and hip flexors hold the upright position.
  'z-press': e(['delt_front'], ['delt_side', 'triceps_lateral', 'triceps_long', 'pec_upper', 'traps_upper'], ['abs_upper', 'obliques', 'erector_spinae', 'hip_flexors', 'serratus']),
  // basis: pike hands-and-feet position makes a bodyweight overhead-style press.
  'pike-push-up': e(['delt_front'], ['triceps_lateral', 'triceps_long', 'delt_side', 'pec_upper', 'traps_upper'], ['serratus', 'abs_upper', 'rotator_cuff']),

  // basis: raising the arm out to the side (abduction) is the lateral delt's main job; upper traps help above shoulder height.
  'cable-lateral-raise': e(['delt_side'], ['traps_upper'], ['rotator_cuff', 'serratus', 'obliques']),
  'seated-dumbbell-lateral-raise': e(['delt_side'], ['traps_upper'], ['rotator_cuff', 'serratus']),
  'machine-lateral-raise': e(['delt_side'], ['traps_upper'], []),

  // basis: shoulder flexion in front of the body: front delt leads, upper pec assists.
  'dumbbell-front-raise': e(['delt_front'], ['pec_upper', 'serratus'], ['traps_upper', 'rotator_cuff', 'erector_spinae']),
  'barbell-front-raise': e(['delt_front'], ['pec_upper', 'serratus'], ['traps_upper', 'rotator_cuff', 'erector_spinae', 'forearm_flexors']),
  'cable-front-raise': e(['delt_front'], ['pec_upper', 'serratus'], ['traps_upper', 'rotator_cuff', 'erector_spinae']),

  // basis: horizontal abduction/extension pulls the arm back and out: rear delt leads, scapular retractors and external rotators assist.
  'reverse-dumbbell-fly': e(['delt_rear'], ['rhomboids', 'traps_mid', 'rotator_cuff'], ['erector_spinae', 'forearm_flexors']),
  'cable-rear-delt-fly': e(['delt_rear'], ['rhomboids', 'traps_mid', 'rotator_cuff'], ['erector_spinae', 'forearm_flexors']),
  'reverse-pec-deck-fly': e(['delt_rear'], ['rhomboids', 'traps_mid', 'rotator_cuff'], []),
  'band-pull-apart': e(['delt_rear', 'rhomboids'], ['traps_mid', 'rotator_cuff'], ['forearm_flexors']),
  // basis: pull to the face = rear delt + external rotation + scapular retraction; elbows flex slightly.
  'face-pull': e(['delt_rear'], ['rhomboids', 'traps_mid', 'rotator_cuff'], ['traps_lower', 'biceps', 'erector_spinae']),
  // basis: prone Y path elevates the arm overhead; lower traps upwardly rotate the blade, side/rear delts lift the arm.
  'dumbbell-y-raise': e(['traps_lower', 'delt_side'], ['delt_rear', 'traps_mid', 'rhomboids', 'rotator_cuff'], ['erector_spinae']),
  // basis: external rotation then press: rear cuff leads the rotation, delts press.
  'cuban-press': e(['rotator_cuff', 'delt_side'], ['delt_front', 'delt_rear', 'traps_upper', 'triceps_lateral'], ['forearm_flexors', 'serratus']),

  // basis: upright row = shoulder abduction + scapular elevation, with elbow flexion in the pull.
  'barbell-upright-row': e(['delt_side', 'traps_upper'], ['delt_front', 'biceps'], ['forearm_flexors', 'rotator_cuff', 'erector_spinae']),
  'cable-upright-row': e(['delt_side', 'traps_upper'], ['delt_front', 'biceps'], ['forearm_flexors', 'rotator_cuff']),
  // basis: shrug = scapular elevation; upper traps with help from mid traps/rhomboids; grip holds the load.
  'dumbbell-shrug': e(['traps_upper'], ['traps_mid', 'rhomboids'], ['forearm_flexors']),
  'barbell-shrug': e(['traps_upper'], ['traps_mid', 'rhomboids'], ['forearm_flexors', 'erector_spinae']),

  // basis: elbow flexion; biceps lead, brachioradialis assists; grip muscles hold the bar; the front delt keeps the elbow in place.
  'standing-barbell-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors', 'delt_front', 'erector_spinae']),
  'ez-bar-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'alternating-dumbbell-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors', 'delt_front', 'obliques']),
  'resistance-band-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'cable-bicep-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  // basis: bar dragged up the torso with elbows going back; shoulder extension shifts work toward the long head and rear delt helps.
  'drag-curl': e(['biceps'], ['brachioradialis', 'delt_rear'], ['forearm_flexors', 'erector_spinae']),
  // basis: supported arm positions change where the biceps is stretched but it stays the prime mover.
  'incline-dumbbell-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors', 'delt_front']),
  'bayesian-cable-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors', 'delt_front']),
  'preacher-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'dumbbell-preacher-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'machine-preacher-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'concentration-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  'spider-curl': e(['biceps'], ['brachioradialis'], ['forearm_flexors']),
  // basis: neutral grip puts the brachioradialis in a stronger line of pull alongside the biceps.
  'hammer-curl': e(['biceps', 'brachioradialis'], [], ['forearm_flexors', 'delt_front']),
  'cross-body-hammer-curl': e(['biceps', 'brachioradialis'], [], ['forearm_flexors', 'delt_front']),
  'preacher-hammer-curl': e(['biceps', 'brachioradialis'], [], ['forearm_flexors']),
  // basis: palms-down grip weakens the biceps and shifts load to brachioradialis and wrist extensors.
  'reverse-curl': e(['brachioradialis', 'biceps'], ['forearm_extensors'], ['forearm_flexors', 'delt_front']),
  'zottman-curl': e(['biceps'], ['brachioradialis', 'forearm_extensors'], ['forearm_flexors']),

  // basis: lying extensions with the arms angled back keep the long head stretched; elbow extension by all heads.
  'skull-crushers': e(['triceps_long', 'triceps_lateral'], [], ['lats', 'forearm_extensors']),
  'ez-bar-skull-crushers': e(['triceps_long', 'triceps_lateral'], [], ['lats', 'forearm_extensors']),
  'dumbbell-skull-crushers': e(['triceps_long', 'triceps_lateral'], [], ['lats', 'forearm_extensors']),
  // basis: close-grip/triceps-biased presses: elbow extension dominates, chest and front delts assist.
  'close-grip-bench-press': e(['triceps_lateral', 'triceps_long'], ['pec_mid', 'delt_front', 'pec_lower'], ['serratus', 'rotator_cuff']),
  'jm-press': e(['triceps_lateral', 'triceps_long'], ['pec_mid', 'delt_front'], ['serratus', 'forearm_extensors']),
  // basis: pushdowns keep the upper arm beside the torso (shoulder neutral), so the single-joint elbow extension favours the lateral/medial heads; lats pin the elbows.
  'tricep-pushdown': e(['triceps_lateral'], ['triceps_long'], ['lats', 'abs_upper']),
  'rope-tricep-pushdown': e(['triceps_lateral'], ['triceps_long'], ['lats', 'abs_upper']),
  'straight-bar-tricep-pushdown': e(['triceps_lateral'], ['triceps_long'], ['lats', 'abs_upper']),
  'reverse-grip-tricep-pushdown': e(['triceps_lateral'], ['triceps_long'], ['lats', 'abs_upper']),
  'single-arm-cable-tricep-extension': e(['triceps_lateral'], ['triceps_long'], ['lats', 'obliques']),
  // basis: arm overhead stretches the long head (it crosses the shoulder), so it leads.
  'overhead-cable-tricep-extension': e(['triceps_long'], ['triceps_lateral'], ['serratus', 'abs_upper', 'obliques']),
  'seated-overhead-dumbbell-tricep-extension': e(['triceps_long'], ['triceps_lateral'], ['serratus', 'traps_lower']),
  // basis: bodyweight pressing with a narrow/upright path: triceps drive, chest and front delts assist.
  'tricep-dips': e(['triceps_lateral', 'triceps_long'], ['pec_lower', 'delt_front'], ['serratus', 'abs_upper', 'rotator_cuff']),
  'diamond-push-up': e(['triceps_lateral', 'triceps_long'], ['pec_mid', 'delt_front', 'pec_lower'], ['serratus', 'abs_upper', 'obliques']),
  // basis: elbow extension with the arm held back; the rear delt holds the upper arm in line.
  'tricep-kickback': e(['triceps_lateral', 'triceps_long'], ['delt_rear'], ['rhomboids', 'erector_spinae']),

  // basis: wrist flexion (palms up) = forearm flexors; wrist extension (palms down) = forearm extensors.
  'barbell-wrist-curl': e(['forearm_flexors'], [], []),
  'behind-the-back-wrist-curl': e(['forearm_flexors'], [], ['delt_rear']),
  'reverse-wrist-curl': e(['forearm_extensors'], [], []),
};

export const UPPER_MUSCLE_NOTES: Record<string, string> = {
  'flat-dumbbell-press': 'Flat pressing loads the whole chest, with the middle (sternal) fibres leading; front delts and triceps also assist.',
  'smith-machine-bench-press': 'The fixed bar path lets you push hard through the middle chest, with front delts and triceps also assisting.',
  'machine-chest-press': 'A supported, guided press that emphasises the middle chest while front delts and triceps help finish the rep.',
  'dumbbell-squeeze-press': 'Pressing the dumbbells together keeps tension on the inner chest; triceps and front delts also load as the arms straighten.',
  'dumbbell-floor-press': 'The floor shortens the bottom range, so the middle chest and triceps share the work.',
  'resistance-band-chest-press': 'Emphasises the middle chest as the arms push forward, while the core resists being pulled backward.',
  'cable-chest-press': 'Emphasises the middle chest through a free-moving push, with front delts, triceps and the trunk also working.',
  'incline-barbell-bench-press': 'Incline angle shifts emphasis to the clavicular (upper) chest fibres; front delts and triceps assist.',
  'machine-incline-press': 'The inclined path emphasises the upper chest, with front delts and triceps also assisting.',
  'decline-barbell-bench-press': 'Pressing down toward the lower chest emphasises the lower chest fibres, with triceps and some mid chest also loading.',
  'decline-dumbbell-press': 'The declined bench emphasises the lower chest, with triceps and front delts also helping the press.',
  'mid-cable-fly': 'A level hugging arc emphasises the middle chest, with the front delts helping and the biceps holding the elbow bend.',
  'high-to-low-cable-fly': 'Pulling the handles down from high pulleys emphasises the lower chest fibres; the mid chest and front delts also assist.',
  'low-to-high-cable-fly': 'Sweeping the handles up from low pulleys emphasises the upper chest fibres, with front delts also assisting.',
  'cable-crossover': 'Drawing the hands down and across emphasises the lower and mid chest, with front delts helping.',
  'pec-deck-fly': 'A guided level arc that emphasises the middle chest with little need to balance the weight.',
  'dumbbell-fly': 'A wide arc across the body emphasises the middle chest, with front delts also assisting and the biceps stabilising.',
  'incline-dumbbell-fly': 'The incline angle shifts the stretch and squeeze toward the upper chest fibres.',
  'dumbbell-pullover': 'Arcing the weight overhead and back emphasises the lats and the lower chest; the triceps long head also helps.',
  'barbell-pullover': 'Moving the bar overhead and back emphasises the lats and the lower chest, with the triceps long head also helping.',
  'chest-dip': 'Leaning forward emphasises the lower chest and triceps; front delts and mid chest also assist.',
  'incline-push-up': 'Raised hands tilt the push downward, emphasising the lower chest, with triceps and front delts also helping.',
  'decline-push-up': 'Raised feet tilt the push upward, emphasising the upper chest and front delts, with triceps also loading.',
  'wide-grip-push-up': 'A wider hand position emphasises the middle chest, with front delts and triceps also helping.',
  'knee-push-up': 'A lighter push-up that emphasises the middle chest, with triceps and front delts also assisting.',
  'archer-push-up': 'Shifting load to one side emphasises the chest of the bent arm, while the extended arm and core keep you steady.',
  'barbell-overhead-press': 'Emphasises the front delts, with side delts, upper chest and triceps also loading; the trunk braces to keep you upright.',
  'seated-barbell-shoulder-press': 'Emphasises the front delts, with side delts and triceps also loading while the back pad supports the torso.',
  'seated-dumbbell-shoulder-press': 'Emphasises the front and side delts, with triceps also helping and each arm working independently.',
  'arnold-press': 'The rotating path emphasises the front and side delts, with triceps and biceps also assisting.',
  'machine-shoulder-press': 'A guided press that emphasises the front delts, with side delts and triceps also helping.',
  'smith-machine-shoulder-press': 'A fixed bar path emphasises the front delts, with side delts and triceps also assisting.',
  'push-press': 'Leg drive starts the bar so the delts and triceps can finish it; the legs and trunk also work.',
  'landmine-press': 'The angled press emphasises the front delts and upper chest, with serratus helping and the trunk resisting twisting.',
  'z-press': 'Pressing from the floor removes leg drive, emphasising the front delts while the trunk works hard to stay upright.',
  'pike-push-up': 'Pushing with the hips high emphasises the front delts, with triceps and side delts also loading.',
  'cable-lateral-raise': 'Lifting the arm out to the side emphasises the side delt, with constant cable tension through the range.',
  'seated-dumbbell-lateral-raise': 'Sitting reduces body swing, so the lift emphasises the side delts, with the upper traps also helping.',
  'machine-lateral-raise': 'A guided side raise that emphasises the side delts with little need to stabilise.',
  'dumbbell-front-raise': 'Lifting the weight forward emphasises the front delts; the upper chest also helps.',
  'barbell-front-raise': 'Lifting the bar forward emphasises the front delts, with the upper chest also helping and the grip working.',
  'cable-front-raise': 'Raising the bar forward against a cable emphasises the front delts, with the upper chest also helping.',
  'reverse-dumbbell-fly': 'Opening the arms from a bent-over position emphasises the rear delts, with the mid-back also working.',
  'cable-rear-delt-fly': 'Pulling crossed cables apart emphasises the rear delts, with the upper back also helping.',
  'reverse-pec-deck-fly': 'A supported reverse fly that emphasises the rear delts, with the mid-back also helping.',
  'face-pull': 'Pulling toward the face emphasises the rear delts, while the upper back and rotator cuff also work to rotate and hold the shoulder.',
  'barbell-upright-row': 'Pulling the bar up the body emphasises the side delts and upper traps, with front delts and biceps also helping.',
  'cable-upright-row': 'Pulling the bar up under cable tension emphasises the side delts and upper traps, with biceps also assisting.',
  'dumbbell-shrug': 'Lifting the shoulders toward the ears emphasises the upper traps; the grip also works to hold the weights.',
  'barbell-shrug': 'Lifting the shoulders emphasises the upper traps, with the grip and lower back also holding the bar.',
  'band-pull-apart': 'Pulling the band apart emphasises the rear delts and mid-back, with the rotator cuff also helping.',
  'cuban-press': 'Rotating the arms outward before pressing emphasises the rotator cuff and side delts, with the other delts also loading.',
  'dumbbell-y-raise': 'Raising the arms into a Y emphasises the lower traps and side delts, with the rear delts and mid-back also helping.',
  'standing-barbell-curl': 'Bending the elbow with an underhand grip emphasises the biceps, with the forearms also helping.',
  'ez-bar-curl': 'The angled grip is gentler on the wrists while the curl emphasises the biceps.',
  'alternating-dumbbell-curl': 'Curling one arm at a time emphasises the biceps while you turn the palm up.',
  'hammer-curl': 'A neutral grip emphasises the biceps and brachioradialis (the top of the forearm).',
  'cross-body-hammer-curl': 'Curling across the body with a neutral grip emphasises the biceps and brachioradialis.',
  'zottman-curl': 'Curling palms up and lowering palms down emphasises the biceps going up and also loads the forearms coming down.',
  'reverse-curl': 'An overhand grip emphasises the brachioradialis and also loads the biceps and wrist extensors.',
  'drag-curl': 'Dragging the bar up the torso emphasises the biceps while limiting the front delts\' help.',
  'resistance-band-curl': 'Emphasises the biceps with tension that builds toward the top of the curl.',
  'cable-bicep-curl': 'Constant cable tension emphasises the biceps through the whole curl.',
  'incline-dumbbell-curl': 'Arms hanging behind the torso emphasise the biceps in a stretched position.',
  'preacher-curl': 'The pad pins the upper arm, so the biceps does the work with little help from momentum.',
  'dumbbell-preacher-curl': 'The pad pins the upper arm, so the biceps works one side at a time with little momentum.',
  'preacher-hammer-curl': 'A neutral grip on the preacher pad emphasises the biceps and brachioradialis.',
  'machine-preacher-curl': 'A guided, supported curl that emphasises the biceps.',
  'concentration-curl': 'Bracing the arm on the thigh lets the curl emphasise the biceps with little cheating.',
  'bayesian-cable-curl': 'Curling with the arm behind the body emphasises the biceps in a stretched position.',
  'spider-curl': 'Hanging the arms in front of an incline pad emphasises the biceps with little swing.',
  'skull-crushers': 'Lowering the bar toward the head emphasises the triceps, especially the long head, while the lats help hold the arms steady.',
  'ez-bar-skull-crushers': 'Lowering the EZ bar toward the head emphasises the triceps, especially the long head, with a more comfortable grip.',
  'dumbbell-skull-crushers': 'Lowering the dumbbells beside the head emphasises the triceps, especially the long head, one arm at a time.',
  'close-grip-bench-press': 'A narrower grip emphasises the triceps, while the chest and front delts also assist the press.',
  'jm-press': 'A hybrid of press and extension that emphasises the triceps, with the chest and front delts also assisting.',
  'tricep-pushdown': 'Pushing down with elbows pinned emphasises the triceps, mainly the outer and inner heads.',
  'rope-tricep-pushdown': 'Pushing down and splitting the rope emphasises the triceps, mainly the outer and inner heads, with the long head also helping.',
  'straight-bar-tricep-pushdown': 'Pushing the bar down with elbows pinned emphasises the triceps, with the long head also helping.',
  'reverse-grip-tricep-pushdown': 'An underhand grip emphasises the triceps, mainly the inner and outer heads, with the long head also loading.',
  'single-arm-cable-tricep-extension': 'Pushing one arm at a time emphasises the triceps, mainly the outer and inner heads, with the trunk resisting twist.',
  'overhead-cable-tricep-extension': 'Arms overhead stretch the long head, so the extension emphasises it; the other triceps heads also assist.',
  'seated-overhead-dumbbell-tricep-extension': 'Overhead position stretches the long head, so this emphasises it, with the other triceps heads also assisting.',
  'tricep-dips': 'An upright dip emphasises the triceps, with the lower chest and front delts also helping.',
  'diamond-push-up': 'Hands close together emphasise the triceps, with the chest and front delts also loading.',
  'tricep-kickback': 'Straightening the elbow with the arm held back emphasises the triceps, with the rear delt holding the arm in place.',
  'barbell-wrist-curl': 'Curling the wrists up emphasises the forearm flexors that bend the wrist and fingers.',
  'behind-the-back-wrist-curl': 'Curling the wrists with the bar behind you emphasises the forearm flexors.',
  'reverse-wrist-curl': 'Lifting the wrists with palms down emphasises the forearm extensors on the top of the forearm.',
};
