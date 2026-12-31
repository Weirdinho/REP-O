import type { CuratedEntry } from './index.ts';
import type { FineMuscleId } from '../muscles.ts';

/** Fine-muscle targeting for the home training library (library/home.ts). Qualitative, not measured activation. */
type M = FineMuscleId;
const QUADS: M[] = ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'];
const HAMS: M[] = ['hamstrings_lateral', 'hamstrings_medial'];
const MID: M[] = ['traps_mid', 'rhomboids'];
const e = (primary: M[], secondary: M[], stabilisers: M[], note: string) => ({ entry: { primary, secondary, stabilisers } as CuratedEntry, note });

const DATA: Record<string, ReturnType<typeof e>> = {
  'march-in-place': e(['rectus_femoris'], ['glute_med', 'soleus', 'abs_lower'], ['obliques', 'erector_spinae'], 'Lifting each knee uses the hip flexors and front thigh while the standing hip and calf keep you balanced.'),
  'shadow-boxing': e(['delt_front', 'obliques'], ['triceps_lateral', 'serratus', 'abs_upper'], ['soleus', 'erector_spinae'], 'The shoulders and triceps throw each punch and the obliques turn the trunk.'),
  'jumping-jack': e(['gastrocnemius', 'delt_side'], ['soleus', 'glute_med', ...QUADS], ['abs_upper'], 'The calves drive the small jumps while the outer hips and shoulders open and close the limbs.'),
  'high-knees': e(['rectus_femoris', 'abs_lower'], ['gastrocnemius', 'soleus', ...HAMS], ['obliques', 'glute_med'], 'Fast knee drive works the front of the thigh and lower abs, with the calves absorbing each landing.'),
  'step-back-burpee': e([...QUADS, 'abs_upper'], ['glute_max', 'delt_front', 'pec_mid'], ['obliques', 'erector_spinae', 'serratus'], 'The legs lower and lift you while the abs hold the plank position.'),
  burpee: e([...QUADS, 'pec_mid'], ['glute_max', 'triceps_lateral', 'delt_front', 'gastrocnemius'], ['abs_upper', 'obliques', 'serratus'], 'A squat, a push-up and a jump: the legs, chest and trunk share the work.'),
  'skater-hop': e(['glute_med', 'glute_max', 'vastus_lateralis'], ['gastrocnemius', ...HAMS, 'hip_adductors'], ['abs_upper', 'obliques'], 'Pushing off and landing sideways loads the outer hip and thigh of the working leg.'),
  'bodyweight-split-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_upper'], 'The front leg does most of the work through knee and hip extension.'),
  'bodyweight-reverse-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_upper'], 'Stepping back loads the front thigh and glute with less forward knee travel than a forward lunge.'),
  'chair-split-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'abs_upper', 'soleus'], 'Raising the back foot moves most of your body weight onto the front thigh and glute.'),
  'bodyweight-step-up': e([...QUADS, 'glute_max'], [...HAMS, 'soleus'], ['glute_med', 'abs_upper'], 'The leg on the step lifts your whole body through knee and hip extension.'),
  'jump-lunge': e([...QUADS, 'glute_max'], [...HAMS, 'gastrocnemius'], ['glute_med', 'abs_upper', 'obliques'], 'Both legs produce force quickly to jump, then the front thigh and glute control the landing.'),
  'shrimp-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['glute_med', 'soleus', 'erector_spinae'], 'One leg lowers and lifts your body, with the outer hip working hard to keep it steady.'),
  'standing-side-leg-raise': e(['glute_med'], ['glute_max'], ['obliques', 'abs_upper'], 'Moving the leg out to the side works the outer glute; the standing hip steadies you.'),
  'bodyweight-good-morning': e([...HAMS, 'glute_max'], ['erector_spinae'], ['abs_upper'], 'A hip hinge: the hamstrings and glutes lengthen on the way down and bring the hips forward again.'),
  'bodyweight-single-leg-rdl': e([...HAMS, 'glute_max'], ['glute_med', 'erector_spinae'], ['abs_upper', 'obliques', 'soleus'], 'A one-leg hinge that loads the hamstrings and glutes and challenges hip balance.'),
  'glute-bridge-march': e(['glute_max', ...HAMS], ['glute_med', 'abs_lower'], ['erector_spinae', 'obliques'], 'Each time a foot lifts, the other glute and hamstring hold the hips up alone.'),
  'hamstring-walkout': e(HAMS, ['glute_max'], ['erector_spinae', 'abs_upper'], 'Walking the feet away lengthens the hamstrings under load while the glutes hold the hips up.'),
  'dumbbell-glute-bridge': e(['glute_max'], HAMS, ['abs_upper', 'erector_spinae'], 'The glutes drive the hips up against the dumbbell, with the hamstrings assisting.'),
  'wall-push-up': e(['pec_mid', 'pec_upper'], ['triceps_lateral', 'delt_front'], ['serratus', 'abs_upper'], 'A light push-up angle: the chest and triceps press with only part of your body weight.'),
  'explosive-push-up': e(['pec_mid', 'pec_upper', 'triceps_lateral'], ['delt_front', 'triceps_long'], ['serratus', 'abs_upper', 'obliques'], 'The chest and triceps push fast enough for the hands to leave the floor.'),
  'pseudo-planche-push-up': e(['pec_upper', 'delt_front'], ['triceps_lateral', 'pec_mid'], ['serratus', 'abs_upper', 'forearm_flexors'], 'Leaning forward shifts body weight onto the front shoulders and upper chest.'),
  'elevated-pike-push-up': e(['delt_front', 'triceps_lateral'], ['delt_side', 'pec_upper', 'traps_upper'], ['serratus', 'abs_upper'], 'With the feet raised, the shoulders press close to your full upper-body weight.'),
  'wall-handstand-hold': e(['delt_front', 'delt_side'], ['triceps_lateral', 'triceps_long', 'traps_upper'], ['serratus', 'abs_upper', 'forearm_flexors'], 'The shoulders, triceps and traps hold your body weight overhead.'),
  'reverse-snow-angel': e([...MID, 'delt_rear'], ['traps_lower', 'rotator_cuff'], ['erector_spinae'], 'The mid-back and rear shoulders hold the arms off the floor through a wide arc.'),
  'prone-y-raise': e(['traps_lower', 'traps_mid'], ['delt_rear', 'rhomboids'], ['erector_spinae'], 'Lifting the arms in a Y targets the lower traps, which draw the shoulder blades down.'),
  swimmer: e(['erector_spinae', 'traps_mid'], ['glute_max', 'delt_rear', ...HAMS], ['abs_upper', 'neck'], 'Lifting the opposite arm and leg works the spinal muscles, glutes and upper back.'),
  'hollow-rock': e(['abs_upper', 'abs_lower'], ['obliques', 'rectus_femoris'], ['serratus'], 'The abs keep the trunk locked in one curved shape while your body rocks.'),
  'scapular-pull-up': e(['lats', 'traps_lower'], ['rhomboids', 'forearm_flexors'], ['rotator_cuff', 'abs_upper'], 'Drawing the shoulders down in a hang trains the first part of a pull-up.'),
  'band-bent-over-row': e(['lats', ...MID], ['biceps', 'delt_rear', 'brachioradialis'], ['erector_spinae', 'abs_upper'], 'Pulling the elbows back works the lats and mid-back against band tension.'),
  'band-lat-pulldown': e(['lats'], ['biceps', 'rhomboids', 'brachioradialis'], ['abs_upper', 'rotator_cuff'], 'Pulling the elbows down from overhead works the lats, with the biceps assisting.'),
  'band-romanian-deadlift': e([...HAMS, 'glute_max'], ['erector_spinae'], ['forearm_flexors', 'abs_upper'], 'A hip hinge against a band that gets heavier as you stand.'),
  'band-lateral-raise': e(['delt_side'], ['delt_front', 'traps_upper'], ['abs_upper', 'forearm_extensors'], 'Lifting the arms to the side isolates the side of the shoulder; the band is hardest at the top.'),
  'kettlebell-row': e(['lats', ...MID], ['biceps', 'delt_rear', 'brachioradialis'], ['erector_spinae', 'obliques', 'forearm_flexors'], 'A one-arm row for the lats and mid-back while the trunk resists twisting.'),
  'kettlebell-floor-press': e(['pec_mid', 'triceps_lateral'], ['delt_front', 'triceps_long'], ['forearm_flexors', 'obliques', 'rotator_cuff'], 'The floor limits the range, so the chest and triceps press with less stretch on the shoulder.'),
  'renegade-row': e(['lats', 'abs_upper'], [...MID, 'biceps', 'obliques'], ['delt_front', 'serratus', 'glute_max'], 'The lats row the weight while the abs and obliques stop the body from turning.'),
};
export const HOME_MUSCLES: Record<string, CuratedEntry> = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, v.entry]));
export const HOME_MUSCLE_NOTES: Record<string, string> = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, v.note]));
