import type { MuscleId } from '../../types/repwise';

/**
 * Fine-grained muscle taxonomy for the anatomical body map, the per-exercise targeting data and the
 * training-volume heatmap. It refines the 15 coarse `MuscleId`s the app already used, so older data keeps working.
 *
 * Honesty note: the regions below are what can be drawn and distinguished on a 2D body map. Targeting data says
 * which muscles an exercise is *commonly described as* loading; it is not measured activation and carries no
 * percentages. Deep muscles (e.g. vastus intermedius, brachialis, transversus abdominis) are folded into the nearest
 * visible region and listed in `note`.
 */
export type FineMuscleId =
  // chest
  | 'pec_upper' | 'pec_mid' | 'pec_lower'
  // shoulders
  | 'delt_front' | 'delt_side' | 'delt_rear'
  // arms
  | 'biceps' | 'triceps_long' | 'triceps_lateral' | 'forearm_flexors' | 'forearm_extensors' | 'brachioradialis'
  // back
  | 'traps_upper' | 'traps_mid' | 'traps_lower' | 'lats' | 'rhomboids' | 'rotator_cuff' | 'erector_spinae'
  // core
  | 'abs_upper' | 'abs_lower' | 'obliques' | 'serratus'
  // hips
  | 'glute_max' | 'glute_med' | 'hip_adductors' | 'hip_flexors'
  // legs
  | 'rectus_femoris' | 'vastus_lateralis' | 'vastus_medialis' | 'hamstrings_lateral' | 'hamstrings_medial'
  | 'gastrocnemius' | 'soleus' | 'tibialis_anterior'
  // neck
  | 'neck';

export type BodyView = 'front' | 'back';

export type MuscleRegionGroup = 'Chest' | 'Shoulders' | 'Arms' | 'Back' | 'Core' | 'Hips' | 'Legs' | 'Neck';

export interface FineMuscle {
  id: FineMuscleId;
  label: string;
  group: MuscleRegionGroup;
  /** Coarse id from the older system (used for migration and for the stick-figure overlay). */
  coarse: MuscleId;
  /** Views in which the muscle is drawn (most are visible in one view only). */
  views: BodyView[];
  /** One plain sentence for the info panel. Describes function, not measured activation. */
  blurb: string;
  /** Present when deeper muscles are folded into this region. */
  note?: string;
}

export const FINE_MUSCLES: FineMuscle[] = [
  { id: 'pec_upper', label: 'Upper chest (clavicular pec)', group: 'Chest', coarse: 'chest', views: ['front'], blurb: 'Upper fibres of pectoralis major. Brings the arm up and across the body; emphasised by incline pressing and low-to-high flyes.' },
  { id: 'pec_mid', label: 'Mid chest (sternal pec)', group: 'Chest', coarse: 'chest', views: ['front'], blurb: 'The large central part of pectoralis major. Presses and brings the arm across the body; emphasised by flat pressing and level flyes.' },
  { id: 'pec_lower', label: 'Lower chest (costal pec)', group: 'Chest', coarse: 'chest', views: ['front'], blurb: 'Lower fibres of pectoralis major. Pulls the arm down and across; emphasised by decline pressing, dips and high-to-low flyes.' },
  { id: 'delt_front', label: 'Front delts', group: 'Shoulders', coarse: 'shoulders', views: ['front'], blurb: 'Anterior deltoid. Lifts the arm forward and assists every pressing movement.' },
  { id: 'delt_side', label: 'Side delts', group: 'Shoulders', coarse: 'shoulders', views: ['front', 'back'], blurb: 'Lateral deltoid. Lifts the arm out to the side and gives the shoulder its width.' },
  { id: 'delt_rear', label: 'Rear delts', group: 'Shoulders', coarse: 'shoulders', views: ['back'], blurb: 'Posterior deltoid. Pulls the arm backward and out; works in rows, face pulls and reverse flyes.' },
  { id: 'biceps', label: 'Biceps', group: 'Arms', coarse: 'biceps', views: ['front'], blurb: 'Biceps brachii. Bends the elbow and turns the palm up; helps in every pulling movement.', note: 'Includes brachialis, which lies underneath and also bends the elbow.' },
  { id: 'triceps_long', label: 'Triceps (long head)', group: 'Arms', coarse: 'triceps', views: ['back'], blurb: 'Largest triceps head. Straightens the elbow and, because it crosses the shoulder, is loaded in overhead extensions.' },
  { id: 'triceps_lateral', label: 'Triceps (lateral and medial heads)', group: 'Arms', coarse: 'triceps', views: ['back', 'front'], blurb: 'Outer and deeper triceps heads. Straighten the elbow in pressing and pushdowns.' },
  { id: 'forearm_flexors', label: 'Forearm flexors', group: 'Arms', coarse: 'forearms', views: ['front'], blurb: 'Bend the wrist and fingers: grip strength in curls, rows and carries.' },
  { id: 'forearm_extensors', label: 'Forearm extensors', group: 'Arms', coarse: 'forearms', views: ['back'], blurb: 'Extend the wrist and fingers; stabilise the wrist under load.' },
  { id: 'brachioradialis', label: 'Brachioradialis', group: 'Arms', coarse: 'forearms', views: ['front', 'back'], blurb: 'Forearm muscle that helps bend the elbow, most with a neutral (hammer) grip.' },
  { id: 'traps_upper', label: 'Upper traps', group: 'Back', coarse: 'traps', views: ['front', 'back'], blurb: 'Upper trapezius. Elevates the shoulder blades (shrugs) and helps hold the load in carries.' },
  { id: 'traps_mid', label: 'Mid traps', group: 'Back', coarse: 'traps', views: ['back'], blurb: 'Middle trapezius. Pulls the shoulder blades together in rows.' },
  { id: 'traps_lower', label: 'Lower traps', group: 'Back', coarse: 'traps', views: ['back'], blurb: 'Lower trapezius. Pulls the shoulder blades down and helps overhead movement.' },
  { id: 'lats', label: 'Lats', group: 'Back', coarse: 'lats', views: ['back'], blurb: 'Latissimus dorsi. Pulls the arm down and back: pulldowns, pull-ups and rows.', note: 'Includes teres major, which works with the lats.' },
  { id: 'rhomboids', label: 'Rhomboids and mid-back', group: 'Back', coarse: 'upper_back', views: ['back'], blurb: 'Pull the shoulder blades together and hold them in place during rows.' },
  { id: 'rotator_cuff', label: 'Rotator cuff (rear)', group: 'Back', coarse: 'upper_back', views: ['back'], blurb: 'Infraspinatus and teres minor. Rotate and steady the shoulder joint.', note: 'Supraspinatus and subscapularis lie deeper and are not drawn separately.' },
  { id: 'erector_spinae', label: 'Lower back (erectors)', group: 'Back', coarse: 'lower_back', views: ['back'], blurb: 'Erector spinae. Keep the spine braced and extend the trunk in deadlifts, squats and rows.' },
  { id: 'abs_upper', label: 'Upper abs', group: 'Core', coarse: 'abs', views: ['front'], blurb: 'Upper rectus abdominis. Flexes the trunk (crunches) and braces the torso.' },
  { id: 'abs_lower', label: 'Lower abs', group: 'Core', coarse: 'abs', views: ['front'], blurb: 'Lower rectus abdominis. Tilts the pelvis and flexes the trunk (leg raises).', note: 'Includes transversus abdominis, the deep bracing muscle.' },
  { id: 'obliques', label: 'Obliques', group: 'Core', coarse: 'obliques', views: ['front'], blurb: 'Rotate and side-bend the trunk and resist unwanted twisting.' },
  { id: 'serratus', label: 'Serratus anterior', group: 'Core', coarse: 'obliques', views: ['front'], blurb: 'Holds the shoulder blade against the ribcage; works in presses and push-ups.' },
  { id: 'glute_max', label: 'Glute max', group: 'Hips', coarse: 'glutes', views: ['back'], blurb: 'Gluteus maximus. Extends the hip: squats, hip thrusts, deadlifts and lunges.' },
  { id: 'glute_med', label: 'Glute med and hip abductors', group: 'Hips', coarse: 'glutes', views: ['back'], blurb: 'Gluteus medius and minimus. Move the leg out to the side and keep the pelvis level.' },
  { id: 'hip_adductors', label: 'Adductors (inner thigh)', group: 'Hips', coarse: 'quads', views: ['front', 'back'], blurb: 'Pull the leg toward the midline; help in deep squats, sumo stances and lunges.' },
  { id: 'hip_flexors', label: 'Hip flexors', group: 'Hips', coarse: 'quads', views: ['front'], blurb: 'Lift the knee toward the chest (leg raises, mountain climbers).', note: 'Iliopsoas is deep; the drawn region is the visible upper thigh.' },
  { id: 'rectus_femoris', label: 'Rectus femoris', group: 'Legs', coarse: 'quads', views: ['front'], blurb: 'The quad muscle that also crosses the hip. Extends the knee and flexes the hip.', note: 'Includes vastus intermedius, which lies underneath.' },
  { id: 'vastus_lateralis', label: 'Outer quad (vastus lateralis)', group: 'Legs', coarse: 'quads', views: ['front'], blurb: 'Outer thigh. Extends the knee in squats, leg presses and lunges.' },
  { id: 'vastus_medialis', label: 'Inner quad (vastus medialis)', group: 'Legs', coarse: 'quads', views: ['front'], blurb: 'Teardrop above the knee. Extends the knee, most in the last degrees of straightening.' },
  { id: 'hamstrings_lateral', label: 'Outer hamstring (biceps femoris)', group: 'Legs', coarse: 'hamstrings', views: ['back'], blurb: 'Bends the knee and extends the hip: curls, Romanian deadlifts, good mornings.' },
  { id: 'hamstrings_medial', label: 'Inner hamstrings', group: 'Legs', coarse: 'hamstrings', views: ['back'], blurb: 'Semitendinosus and semimembranosus. Bend the knee and extend the hip.' },
  { id: 'gastrocnemius', label: 'Calves (gastrocnemius)', group: 'Legs', coarse: 'calves', views: ['back'], blurb: 'The visible calf. Points the foot down; loaded most with straight-knee calf raises.' },
  { id: 'soleus', label: 'Soleus', group: 'Legs', coarse: 'calves', views: ['back'], blurb: 'Deeper calf muscle; loaded most with bent-knee (seated) calf raises.' },
  { id: 'tibialis_anterior', label: 'Shins (tibialis anterior)', group: 'Legs', coarse: 'calves', views: ['front'], blurb: 'Lifts the front of the foot; steadies the ankle in squats and lunges.' },
  { id: 'neck', label: 'Neck', group: 'Neck', coarse: 'traps', views: ['front', 'back'], blurb: 'Holds the head in line with the spine; works as a stabiliser in heavy lifts.' },
];

export const FINE_MUSCLE_IDS: FineMuscleId[] = FINE_MUSCLES.map((m) => m.id);
export const FINE_MUSCLE_BY_ID: Record<FineMuscleId, FineMuscle> = Object.fromEntries(FINE_MUSCLES.map((m) => [m.id, m])) as Record<FineMuscleId, FineMuscle>;

/** Every fine muscle that belongs to each coarse id (used to migrate older coarse-only exercise data). */
export function finesForCoarse(coarse: MuscleId): FineMuscleId[] {
  return FINE_MUSCLES.filter((m) => m.coarse === coarse).map((m) => m.id);
}

export type MuscleRole = 'primary' | 'secondary' | 'stabiliser';

/**
 * Exercise-specific targeting in fine muscles. Roles are qualitative (commonly described involvement); there are no
 * activation percentages. `basis` says where the mapping comes from so it can be reviewed or corrected.
 */
export interface ExerciseMuscleMap {
  primary: FineMuscleId[];
  secondary: FineMuscleId[];
  stabilisers: FineMuscleId[];
  /** 'curated' = written for this exercise; 'derived' = generated from the older coarse data (coarser, flagged in the UI). */
  basis: 'curated' | 'derived';
}

/**
 * Configurable contribution weights for the volume heatmap. A set counts fully toward each primary muscle, partly toward
 * secondary muscles and only slightly toward stabilisers. These are transparent modelling choices (shown to users), not
 * measured muscle activation. Secondary 0.5 matches the common 'half a set' convention used for weekly-volume counting.
 */
export const DEFAULT_CONTRIBUTION_WEIGHTS: Record<MuscleRole, number> = { primary: 1, secondary: 0.5, stabiliser: 0.2 };
