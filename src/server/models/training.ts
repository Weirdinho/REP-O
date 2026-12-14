import mongoose from 'mongoose';
import {
  EXPERIENCE_LEVELS,
  FITNESS_GOALS,
  LOCATIONS,
  MUSCLE_GROUPS,
  SPLITS,
  expiresAtField,
  idField,
  subSchema,
} from './shared.ts';

const exerciseSchema = new mongoose.Schema(
  {
    _id: idField('ex'),
    name: { type: String, required: true, trim: true, maxlength: 100 },
    muscleGroup: { type: String, enum: MUSCLE_GROUPS, required: true },
    secondaryMuscles: { type: [{ type: String, enum: MUSCLE_GROUPS }], default: [] },
    equipment: { type: String, required: true, trim: true, maxlength: 100 },
    difficulty: { type: String, enum: EXPERIENCE_LEVELS, default: 'Beginner' },
    exerciseType: { type: String, enum: ['Compound', 'Isolation'], default: 'Compound' },
    location: { type: String, enum: LOCATIONS, default: 'Both' },
    isPro: { type: Boolean, default: false },
    startingPosition: String,
    movementSequence: [String],
    correctTechnique: [String],
    breathingInstructions: String,
    commonMistakes: [String],
    safetyTips: [String],
    recommendedSets: { type: Number, min: 1, max: 10, default: 3 },
    recommendedReps: { type: String, default: '10-12' },
    recommendedRestSec: { type: Number, min: 0, max: 600, default: 75 },
    relatedIds: [{ type: String, ref: 'Exercise' }],
    /** Stick-figure keyframes (nested geometry, stored as authored). */
    poses: { type: [mongoose.Schema.Types.Mixed], default: [] },
    highlightZones: [String],
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: false, minimize: false }
);
// Case-insensitive uniqueness: "Push-Up" and "push-up" are the same exercise.
exerciseSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const ExerciseModel = mongoose.model('Exercise', exerciseSchema);

const plannedExerciseSchema = subSchema({
  exerciseId: { type: String, ref: 'Exercise', required: true },
  exerciseName: { type: String, required: true },
  targetMuscles: [String],
  sets: { type: Number, required: true, min: 1, max: 20 },
  reps: { type: String, required: true, maxlength: 30 },
  restSec: { type: Number, required: true, min: 0, max: 900 },
  suggestedWeightKg: { type: Number, min: 0, max: 1000 },
  notes: { type: String, maxlength: 500 },
});

const workoutPlanSchema = new mongoose.Schema(
  {
    _id: idField('plan'),
    userId: { type: String, ref: 'User' },
    /** Platform program templates shown in the admin portal and on the landing page. */
    isTemplate: { type: Boolean, default: false, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    split: { type: String, enum: SPLITS, default: 'Full Body' },
    goal: { type: String, enum: FITNESS_GOALS, default: 'General fitness' },
    experience: { type: String, enum: EXPERIENCE_LEVELS, default: 'Beginner' },
    location: { type: String, enum: LOCATIONS, default: 'Both' },
    durationMin: { type: Number, min: 5, max: 240, default: 45 },
    scheduledDays: { type: [String], default: ['Mon', 'Wed', 'Fri'] },
    exercises: {
      type: [plannedExerciseSchema],
      validate: [(v: unknown[]) => v.length > 0 && v.length <= 30, 'A plan needs between 1 and 30 exercises.'],
    },
    source: { type: String, enum: ['ai', 'custom', 'template'], default: 'custom' },
    createdAt: { type: Date, default: Date.now },
    expiresAt: expiresAtField,
  },
  { versionKey: false }
);
workoutPlanSchema.index({ userId: 1, createdAt: -1 });

export const WorkoutPlanModel = mongoose.model('WorkoutPlan', workoutPlanSchema);

const loggedSetSchema = subSchema({
  setNumber: { type: Number, required: true, min: 1 },
  reps: { type: Number, required: true, min: 0, max: 1000 },
  weightKg: { type: Number, required: true, min: 0, max: 1000 },
  completed: { type: Boolean, default: false },
});

const loggedExerciseSchema = subSchema({
  exerciseId: { type: String, ref: 'Exercise', required: true },
  exerciseName: { type: String, required: true },
  muscleGroup: { type: String, enum: MUSCLE_GROUPS, default: 'Full Body' },
  sets: [loggedSetSchema],
});

const personalRecordSchema = subSchema({
  exerciseId: { type: String, ref: 'Exercise' },
  exerciseName: String,
  weightKg: Number,
  reps: Number,
  estimated1RM: Number,
  achievedAt: String,
});

const workoutSessionSchema = new mongoose.Schema(
  {
    _id: idField('sess'),
    userId: { type: String, ref: 'User', required: true },
    /** Saved plan id, or "quick-<exerciseId>" for single-exercise drills. */
    planId: String,
    title: { type: String, required: true, trim: true, maxlength: 140 },
    durationSec: { type: Number, min: 0, max: 86_400, required: true },
    totalVolumeKg: { type: Number, default: 0 },
    totalSets: { type: Number, default: 0 },
    totalReps: { type: Number, default: 0 },
    exercises: [loggedExerciseSchema],
    notes: { type: String, default: '', maxlength: 2000 },
    newPRs: [personalRecordSchema],
    completedAt: { type: Date, default: Date.now },
    expiresAt: expiresAtField,
  },
  { versionKey: false }
);
workoutSessionSchema.index({ userId: 1, completedAt: -1 });

export const WorkoutSessionModel = mongoose.model('WorkoutSession', workoutSessionSchema);

const measurement = (min: number, max: number) => ({ type: Number, min, max });

const bodyMeasurementSchema = new mongoose.Schema(
  {
    _id: idField('m'),
    userId: { type: String, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    weightKg: { type: Number, required: true, min: 25, max: 350 },
    chestCm: measurement(30, 300),
    waistCm: measurement(30, 300),
    armCm: measurement(10, 100),
    thighCm: measurement(20, 150),
    bodyFatPct: measurement(2, 75),
    expiresAt: expiresAtField,
  },
  { versionKey: false }
);
// One entry per athlete per day; logging again on the same day updates it.
bodyMeasurementSchema.index({ userId: 1, date: 1 }, { unique: true });

export const BodyMeasurementModel = mongoose.model('BodyMeasurement', bodyMeasurementSchema);

const conversationSchema = new mongoose.Schema(
  {
    _id: idField('conv'),
    userId: { type: String, ref: 'User', required: true },
    title: { type: String, required: true, maxlength: 80 },
    messages: [
      subSchema({
        id: String,
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true },
        createdAt: String,
      }),
    ],
    expiresAt: expiresAtField,
  },
  { timestamps: { createdAt: false, updatedAt: true }, versionKey: false }
);
conversationSchema.index({ userId: 1, updatedAt: -1 });

export const ConversationModel = mongoose.model('AIConversation', conversationSchema);
