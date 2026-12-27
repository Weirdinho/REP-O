import mongoose from 'mongoose';
import { MUSCLE_GROUPS, expiresAtField, idField, subSchema } from './shared.ts';

const loggedSetSchema = subSchema({
  setNumber: { type: Number, required: true, min: 1 },
  reps: { type: Number, required: true, min: 0, max: 1000 },
  weightKg: { type: Number, required: true, min: 0, max: 1000 },
  completed: { type: Boolean, default: false },
  type: { type: String, enum: ['normal', 'warmup', 'drop', 'failure'], default: 'normal' },
  rpe: { type: Number, min: 1, max: 10 },
  round: { type: Number, min: 1, max: 20 },
  durationSec: { type: Number, min: 0, max: 3600 },
  distanceM: { type: Number, min: 0, max: 50_000 },
});

const loggedExerciseSchema = subSchema({
  supersetGroup: { type: Number, min: 1, max: 20 },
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
    kind: { type: String, enum: ['strength', 'circuit'], default: 'strength' },
    /** { plannedRounds, completedRounds, intensity }, validated in workoutController. */
    circuit: { type: mongoose.Schema.Types.Mixed },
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
  { versionKey: false },
);

workoutSessionSchema.index({ userId: 1, completedAt: -1 });

export const WorkoutSessionModel = mongoose.model('WorkoutSession', workoutSessionSchema);
