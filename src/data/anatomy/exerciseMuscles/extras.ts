import type { CuratedEntry } from './index.ts';
import type { FineMuscleId } from '../muscles.ts';

/** Fine-muscle targeting for the extras.ts library exercises (grip, kettlebell, band and calf/hamstring variations). Qualitative, not measured activation. */
type M = FineMuscleId;
const QUADS: M[] = ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'];
const HAMS: M[] = ['hamstrings_lateral', 'hamstrings_medial'];
const e = (primary: M[], secondary: M[], stabilisers: M[]): CuratedEntry => ({ primary, secondary, stabilisers });

export const EXTRA_MUSCLES: Record<string, CuratedEntry> = {
  'farmers-hold': e(['forearm_flexors', 'brachioradialis'], ['forearm_extensors', 'traps_upper'], ['erector_spinae', 'abs_upper', 'obliques']),
  'dead-hang': e(['forearm_flexors', 'brachioradialis'], ['lats', 'forearm_extensors'], ['rotator_cuff', 'traps_lower', 'abs_upper']),
  'plate-pinch-hold': e(['forearm_flexors'], ['forearm_extensors', 'brachioradialis'], ['traps_upper']),
  'dumbbell-reverse-curl': e(['brachioradialis', 'forearm_extensors'], ['biceps'], ['forearm_flexors', 'abs_upper']),
  'barbell-reverse-curl': e(['brachioradialis', 'forearm_extensors'], ['biceps'], ['forearm_flexors', 'abs_upper', 'erector_spinae']),
  'kettlebell-romanian-deadlift': e([...HAMS, 'glute_max'], ['erector_spinae', 'hip_adductors'], ['forearm_flexors', 'traps_upper', 'abs_upper']),
  'band-good-morning': e([...HAMS, 'glute_max'], ['erector_spinae'], ['abs_upper', 'traps_upper']),
  'bodyweight-calf-raise': e(['gastrocnemius', 'soleus'], [], ['tibialis_anterior']),
  'barbell-standing-calf-raise': e(['gastrocnemius', 'soleus'], [], ['traps_upper', 'erector_spinae', 'abs_upper']),
  'kettlebell-calf-raise': e(['gastrocnemius', 'soleus'], [], ['forearm_flexors', 'abs_upper']),
  'dumbbell-thruster': e([...QUADS, 'glute_max', 'delt_front'], [...HAMS, 'triceps_lateral', 'delt_side'], ['abs_upper', 'erector_spinae', 'traps_upper']),
  'kettlebell-overhead-press': e(['delt_front', 'delt_side'], ['triceps_lateral', 'traps_upper', 'serratus'], ['abs_upper', 'obliques', 'forearm_flexors']),
  'band-overhead-press': e(['delt_front', 'delt_side'], ['triceps_lateral', 'traps_upper'], ['abs_upper', 'serratus']),
  'band-triceps-pushdown': e(['triceps_lateral', 'triceps_long'], [], ['forearm_flexors', 'abs_upper']),
  'band-squat': e([...QUADS, 'glute_max'], [...HAMS, 'hip_adductors'], ['erector_spinae', 'abs_upper']),
};

export const EXTRA_MUSCLE_NOTES: Record<string, string> = {
  'farmers-hold': 'A static grip load: the forearm flexors and brachioradialis work to hold the handles while the traps and trunk keep you upright.',
  'dead-hang': 'Hanging from a bar loads the grip muscles of the forearm, with the lats and shoulder stabilisers keeping the shoulder joint set.',
  'plate-pinch-hold': 'Pinching the plate edges loads the finger and thumb flexors in the forearm, with the traps holding the shoulders steady.',
  'dumbbell-reverse-curl': 'The overhand grip shifts the work from the biceps toward the brachioradialis and forearm extensors.',
  'barbell-reverse-curl': 'The overhand grip shifts the work from the biceps toward the brachioradialis and forearm extensors, while the trunk resists swinging.',
  'kettlebell-romanian-deadlift': 'Hip hinge: the hamstrings and glutes lengthen under load on the way down and extend the hips on the way up, with the back muscles holding the spine flat.',
  'band-good-morning': 'Hip hinge against band tension: hamstrings and glutes drive hip extension while the spinal erectors hold the back straight.',
  'bodyweight-calf-raise': 'Ankle extension: the gastrocnemius and soleus lift the heels.',
  'barbell-standing-calf-raise': 'Ankle extension with the knees straight, which emphasises the gastrocnemius; soleus assists and the trunk bears the bar.',
  'kettlebell-calf-raise': 'Ankle extension with the knees straight; the front-loaded bell asks the trunk and grip to hold it in place.',
  'dumbbell-thruster': 'A squat flowing into a press: legs and glutes drive the lift, the shoulders and triceps finish it overhead.',
  'kettlebell-overhead-press': 'The shoulder muscles press the bell overhead while the trunk resists leaning toward the load.',
  'band-overhead-press': 'The shoulder muscles press against band tension, which rises toward the top of the rep.',
  'band-triceps-pushdown': 'Elbow extension against band tension isolates the triceps; the elbows stay still at your sides.',
  'band-squat': 'A squat with added band resistance: knee and hip extension drive the stand-up and the trunk keeps the torso tall.',
};
