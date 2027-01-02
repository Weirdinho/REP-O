export type MuscleGroup =
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Biceps'
  | 'Triceps'
  | 'Forearms'
  | 'Abs & Core'
  | 'Quadriceps'
  | 'Hamstrings'
  | 'Glutes'
  | 'Calves'
  | 'Full Body';

/** Fine-grained muscles used by the anatomy highlighting system. */
export type MuscleId =
  | 'chest'
  | 'shoulders'
  | 'traps'
  | 'lats'
  | 'upper_back'
  | 'lower_back'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export type FitnessExperience = 'Beginner' | 'Intermediate' | 'Advanced';
export type FitnessGoal =
  | 'Muscle building'
  | 'Fat loss'
  | 'Strength'
  | 'Endurance'
  | 'General fitness'
  | 'Athletic performance';
export type WorkoutLocation = 'Gym' | 'Home' | 'Both';
export type TrainingSplit =
  | 'Push/Pull/Legs'
  | 'Upper/Lower'
  | 'Full Body'
  | 'Bro Split'
  | 'Strength Program'
  | 'Home Bodyweight'
  | 'Upper Body'
  | 'Lower Body'
  | 'Push'
  | 'Pull'
  | 'Legs'
  | 'Custom';

export type EquipmentProp =
  | 'none'
  | 'barbell'
  | 'dumbbell'
  | 'kettlebell'
  | 'pullup_bar'
  | 'bench'
  | 'cable'
  | 'mat';

export interface Point2D {
  x: number;
  y: number;
}

export interface StickPose {
  label: string; // e.g., "Starting Position", "Bottom Depth", "Lockout"
  phase: 'Setup' | 'Eccentric' | 'Pause' | 'Concentric';
  head: Point2D;
  neck: Point2D;
  shoulderL: Point2D;
  shoulderR: Point2D;
  elbowL: Point2D;
  elbowR: Point2D;
  wristL: Point2D;
  wristR: Point2D;
  hip: Point2D;
  kneeL: Point2D;
  kneeR: Point2D;
  ankleL: Point2D;
  ankleR: Point2D;
  equipment?: EquipmentProp;
  propAnchorA?: Point2D;
  propAnchorB?: Point2D;
  motionArrow?: { from: Point2D; to: Point2D };
  /** Static scenery drawn behind the figure (benches, boxes, supports): thick rounded line segments. */
  scenery?: Array<{ from: Point2D; to: Point2D; width: number; color?: string }>;
}

/**
 * A demonstration clip or animation for an exercise. REPWISE ships none today: every entry must be media we are licensed to
 * show (own production or a written licence), with its credit and licence recorded. When an exercise has no media the apps
 * show the illustrated figure and written steps instead.
 */
export interface ExerciseMedia {
  kind: 'video' | 'animation';
  /** https URL of the file or stream we host or are licensed to embed. */
  url: string;
  /** https URL of a still image shown before playback. */
  posterUrl?: string;
  durationSec?: number;
  /** Who made it, shown beside the clip. */
  credit: string;
  /** Licence or agreement under which it is shown, e.g. 'Owned by REPWISE', 'CC BY 4.0', 'Licensed: <agreement id>'. */
  license: string;
  /** Accessible description of what the clip shows (also used as the caption). */
  description: string;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  secondaryMuscles: MuscleGroup[];
  equipment: string;
  difficulty: FitnessExperience;
  exerciseType: 'Compound' | 'Isolation';
  location: WorkoutLocation;
  startingPosition: string;
  movementSequence: string[];
  correctTechnique: string[];
  breathingInstructions: string;
  commonMistakes: string[];
  safetyTips: string[];
  recommendedSets: number;
  recommendedReps: string;
  recommendedRestSec: number;
  relatedIds: string[];
  /** Optional licensed demonstration media. Absent = illustrated fallback. */
  media?: ExerciseMedia[];
  /** Front view (facing the viewer). */
  poses: StickPose[];
  /** The same positions seen from the side (x is depth). Together with `poses` they give the 3D figure its depth; without them it stays flat. */
  sidePoses?: StickPose[];
  /** Movement category (Press, Fly, Row, Pulldown, Curl, Squat, ...). Used for library filtering. */
  category?: string;
  /** Alternative names, searchable. */
  aliases?: string[];
  /** Muscles doing most of the work vs supporting muscles (drives the anatomy highlighting). */
  muscles?: { primary: MuscleId[]; secondary: MuscleId[] };
  /** Fine-muscle targeting added by the server (GET /exercises). `derived` = coarser, generated from older data. */
  anatomy?: {
    primary: import('../data/anatomy/muscles.ts').FineMuscleId[];
    secondary: import('../data/anatomy/muscles.ts').FineMuscleId[];
    stabilisers: import('../data/anatomy/muscles.ts').FineMuscleId[];
    basis: 'curated' | 'derived';
    note?: string;
  };
  highlightZones: Array<'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'quads' | 'hamstrings' | 'glutes' | 'calves'>;
}

export interface UserProfile {
  name: string;
  age: number;
  heightCm: number;
  weightKg: number;
  experience: FitnessExperience;
  goal: FitnessGoal;
  location: WorkoutLocation;
  availableEquipment: string[];
  daysPerWeek: number;
  sessionDurationMin: number;
  targetMuscles: MuscleGroup[];
  limitations: string;
  /** Optional goal body weight for progress tracking. */
  targetWeightKg?: number;
  onboardingCompleted: boolean;
  avatarUrl?: string;
  /** Chosen gallery avatar id; when missing, `resolveAvatarId` derives a default from the user id. */
  avatarId?: string;
  /** What the person sees and types. Everything is stored in kilograms and centimetres. */
  units?: import('../utils/units.ts').UnitPrefs;
  workoutPrefs?: import('../utils/preferences.ts').WorkoutPrefs;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'consumer' | 'admin' | 'content_manager';
  emailVerified: boolean;
  planTier: 'free' | 'pro';
  subscriptionStatus: 'active' | 'cancelled' | 'trial' | 'free';
  billingInterval?: 'monthly' | 'yearly';
  /** When trial or paid access ends. */
  proUntil?: string;
  /** Temporary sandbox profile filled with example data. */
  isSample?: boolean;
  canAccessAdmin?: boolean;
  profile: UserProfile;
  createdAt: string;
}

/** One set of a planned exercise. A missing value means the person left it open; 0 kg is a real answer. */
export interface SetTarget { reps?: number; weightKg?: number }

export interface PlannedExercise {
  supersetGroup?: number;
  exerciseId: string;
  exerciseName: string;
  targetMuscles: MuscleGroup[];
  sets: number;
  reps: string;
  restSec: number;
  suggestedWeightKg?: number;
  /** Different repetitions or weights per set, one entry per set. `sets`, `reps` and `suggestedWeightKg` are derived from it (utils/setPlan). */
  setTargets?: SetTarget[];
  notes?: string;
  /** Circuit stations only: a timed station (seconds) replaces `reps`. */
  durationSec?: number;
  /** Circuit stations only: distance target in metres (e.g. a 200 m run or a 250 m row). */
  distanceM?: number;
  /** Set by the workout generator: why it was chosen and how to do it. */
  why?: string;
  role?: string;
  /** Reps to leave in reserve. */
  rir?: number;
  /** Seconds down, pause, up (e.g. "3-1-1"). */
  tempo?: string;
  /** Household surface it uses, in words. */
  surface?: string;
}

export type WorkoutKind = 'strength' | 'circuit';
export type CircuitIntensity = 'easy' | 'moderate' | 'hard' | 'max';

/** Settings that make a plan a circuit: the exercises are done in order, round after round. */
export interface CircuitConfig {
  rounds: number;
  restBetweenExercisesSec: number;
  restBetweenRoundsSec: number;
  intensity: CircuitIntensity;
}

export interface WorkoutPlan {
  id: string;
  userId?: string;
  title: string;
  split: TrainingSplit;
  goal: FitnessGoal;
  experience: FitnessExperience;
  location: WorkoutLocation;
  durationMin: number;
  scheduledDays: string[];
  exercises: PlannedExercise[];
  /** Defaults to 'strength'. A circuit plan carries `circuit` settings. */
  kind?: WorkoutKind;
  circuit?: CircuitConfig;
  source: 'ai' | 'custom' | 'template';
  /** Present on plans made by the workout generator. */
  generation?: import('../utils/workoutGen/generate.ts').GenerationInfo;
  createdAt: string;
}

export type SetType = 'normal' | 'warmup' | 'drop' | 'backoff' | 'failure' | 'restpause';
/**
 * Every set type the API accepts and stores. `SetType` now includes 'restpause' (web UI chip); this alias is kept for
 * existing imports.
 */
export type LoggedSetType = SetType | 'restpause';

export interface LoggedSet {
  setNumber: number;
  /** Warm-up sets are logged but excluded from volume and personal records. Defaults to 'normal'. */
  type?: SetType;
  /** Rate of perceived exertion 1-10 (optional). */
  rpe?: number;
  /** Reps in reserve 0-10 (optional, older workouts do not have it). */
  rir?: number;
  /** Tempo as four parts "eccentric-pause-concentric-pause", each 0-9 or X (e.g. "3-1-1-0"). Optional. */
  tempo?: string;
  /** Rest actually taken before this set, in seconds (0-1800). Optional. */
  actualRestSec?: number;
  reps: number;
  weightKg: number;
  completed: boolean;
  /** Circuit workouts: which round this set belongs to (setNumber equals the round). */
  round?: number;
  /** Timed stations: seconds actually held or worked. */
  durationSec?: number;
  distanceM?: number;
}

export interface LoggedExercise {
  /** Exercises sharing a group number are performed as a superset / circuit. */
  supersetGroup?: number;
  exerciseId: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  sets: LoggedSet[];
  /** The person's own note on this exercise for this workout (cues, seat height, how it felt). */
  note?: string;
}

export interface PersonalRecord {
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  estimated1RM: number;
  achievedAt: string;
  /** The first weight ever logged for this exercise: a starting point that beat nothing, so it earns no record XP. */
  first?: boolean;
}

export interface WorkoutSession {
  id: string;
  userId: string;
  planId?: string;
  title: string;
  /** 'strength' (default) or 'circuit'. Supersets are strength sessions with supersetGroup set. */
  kind?: WorkoutKind;
  circuit?: { plannedRounds: number; completedRounds: number; intensity?: CircuitIntensity };
  durationSec: number;
  totalVolumeKg: number;
  totalSets: number;
  totalReps: number;
  exercises: LoggedExercise[];
  notes: string;
  newPRs: PersonalRecord[];
  completedAt: string;
}

export interface BodyMeasurement {
  id: string;
  userId: string;
  date: string;
  weightKg: number;
  chestCm?: number;
  waistCm?: number;
  armCm?: number;
  thighCm?: number;
  bodyFatPct?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  /** Set by the server when the reply used Pro-only nutrition data. */
  nutrition?: boolean;
  /** The reply was cut short and is saved as received. */
  partial?: boolean;
}

export interface AIConversation {
  id: string;
  userId: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
}

export type ContentCategory =
  | 'Exercise tutorials'
  | 'Gym mistakes'
  | 'Muscle-building tips'
  | 'Home workouts'
  | 'Beginner guides'
  | 'Training techniques'
  | 'Workout challenges';

export interface ContentScene {
  sceneNumber: number;
  narration: string;
  onScreenText: string;
  poseLabel: string;
  exerciseId?: string;
  animationInstructions: string;
  durationSec: number;
  transition: 'Cut' | 'Crossfade' | 'Slide Up' | 'Zoom In';
  captionTiming: string;
}

export interface ContentVideo {
  id: string;
  title: string;
  category: ContentCategory;
  creator: string;
  description: string;
  targetMuscles: MuscleGroup[];
  relatedExerciseIds: string[];
  durationSec: number;
  views: number;
  likes: number;
  completionRate: number;
  appConversions: number;
  isPro?: boolean;
  ctaLabel: string;
  scenes: ContentScene[];
  publishedAt: string;
}

export interface ContentProject {
  id: string;
  title: string;
  topic: string;
  targetAudience: FitnessExperience | 'All Levels';
  targetMuscleGroup: MuscleGroup;
  durationSec: number;
  category: ContentCategory;
  language: string;
  objective: string;
  cta: string;
  voiceStyle: 'Coach Energetic' | 'Calm Technical' | 'Studio Narrative' | 'High-Impact Short';
  soundEffects: boolean;
  status: 'Draft' | 'In Review' | 'Approved' | 'Published' | 'Archived';
  script: {
    hook: string;
    intro: string;
    explanation: string;
    steps: string[];
    tips: string[];
    mistakes: string[];
    closing: string;
    ctaLine: string;
  };
  scenes: ContentScene[];
  analytics: {
    views: number;
    engagementRate: number;
    completionRate: number;
    clicks: number;
    conversions: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PricingConfig {
  usdMonthly: number;
  usdYearly: number;
  ngnMonthly: number;
  ngnYearly: number;
  trialDays: number;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userName: string;
  provider: 'stripe' | 'paystack';
  amount: number;
  currency: 'USD' | 'NGN';
  status: 'succeeded' | 'pending' | 'refunded';
  planLabel: string;
  createdAt: string;
}

export interface PlatformSettings {
  pricing: PricingConfig;
  integrations: {
    geminiConfigured: boolean;
    stripeConfigured: boolean;
    paystackConfigured: boolean;
    ttsConfigured: boolean;
    videoRendererConfigured: boolean;
    googleAuthConfigured: boolean;
    emailConfigured: boolean;
    databaseMode: 'mongodb';
  };
  brandTagline: string;
  maintenanceMode: boolean;
}
