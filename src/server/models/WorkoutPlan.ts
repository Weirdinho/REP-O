import mongoose from 'mongoose';
import {
  EXPERIENCE_LEVELS,
  FITNESS_GOALS,
  LOCATIONS,
  SPLITS,
  expiresAtField,
  idField,
  subSchema,
} from './shared.ts';

const setTargetSchema = subSchema({ reps: { type: Number, min: 1, max: 999 }, weightKg: { type: Number, min: 0, max: 1000 } });

const plannedExerciseSchema = subSchema({
  supersetGroup: { type: Number, min: 1, max: 20 },
  exerciseId: { type: String, ref: 'Exercise', required: true },
  exerciseName: { type: String, required: true },
  targetMuscles: [String],
  sets: { type: Number, required: true, min: 1, max: 20 },
  reps: { type: String, required: true, maxlength: 30 },
  restSec: { type: Number, required: true, min: 0, max: 900 },
  suggestedWeightKg: { type: Number, min: 0, max: 1000 },
  /** One entry per set when the sets differ. Absent on plans that only have a count and a range. */
  setTargets: { type: [setTargetSchema], default: undefined },
  notes: { type: String, maxlength: 500 },
  durationSec: { type: Number, min: 1, max: 3600 },
  distanceM: { type: Number, min: 1, max: 50_000 },
  /** From the workout generator: the reason and how to do it. */
  why: { type: String, maxlength: 500 },
  role: { type: String, enum: ['power', 'main', 'secondary', 'accessory', 'core', 'conditioning'] },
  rir: { type: Number, min: 0, max: 5 },
  tempo: { type: String, maxlength: 12 },
  surface: { type: String, maxlength: 120 },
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
    kind: { type: String, enum: ['strength', 'circuit'], default: 'strength' },
    /** Validated in planController (rounds, rests, intensity). */
    circuit: { type: mongoose.Schema.Types.Mixed },
    source: { type: String, enum: ['ai', 'custom', 'template'], default: 'custom' },
    /** Generator settings and explanations (validated in planController). */
    generation: { type: mongoose.Schema.Types.Mixed },
    createdAt: { type: Date, default: Date.now },
    expiresAt: expiresAtField,
  },
  { versionKey: false },
);

workoutPlanSchema.index({ userId: 1, createdAt: -1 });

export const WorkoutPlanModel = mongoose.model('WorkoutPlan', workoutPlanSchema);
