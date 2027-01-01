import mongoose from 'mongoose';
import { MUSCLE_GROUPS, expiresAtField, idField, subSchema } from './shared.ts';

const loggedSetSchema = subSchema({
  setNumber: { type: Number, required: true, min: 1 },
  reps: { type: Number, required: true, min: 0, max: 1000 },
  weightKg: { type: Number, required: true, min: 0, max: 1000 },
  completed: { type: Boolean, default: false },
  type: { type: String, enum: ['normal', 'warmup', 'drop', 'backoff', 'failure', 'restpause'], default: 'normal' },
  rpe: { type: Number, min: 1, max: 10 },
  rir: { type: Number, min: 0, max: 10 },
  tempo: { type: String, match: /^[0-9X]-[0-9X]-[0-9X]-[0-9X]$/, maxlength: 7 },
  actualRestSec: { type: Number, min: 0, max: 1800 },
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
  note: { type: String, maxlength: 300 },
});

const personalRecordSchema = subSchema({
  exerciseId: { type: String, ref: 'Exercise' },
  exerciseName: String,
  weightKg: Number,
  reps: Number,
  estimated1RM: Number,
  achievedAt: String,
  first: Boolean,
});

const workoutSessionSchema = new mongoose.Schema(
  {
    _id: idField('sess'),
    userId: { type: String, ref: 'User', required: true },
    /** Saved plan id, or "quick-<exerciseId>" for single-exercise drills. */
    planId: String,
    /** Client-generated id so an offline-queued workout that is retried is stored only once. */
    clientId: { type: String, maxlength: 64 },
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
    /** When the server stored it. completedAt can be an offline time; this cannot be set by the client. Friend challenges use it to stop back-filled sessions. Older rows do not have it. */
    savedAt: { type: Date, default: Date.now },
    /** Set when the workout is stored and removed when its XP and badges are: a workout whose rewards are still owed can always be found. Older rows have neither field. */
    rewardsPending: { type: Boolean },
    /** The RewardSummary of this workout, written once. */
    rewards: { type: mongoose.Schema.Types.Mixed },
    expiresAt: expiresAtField,
  },
  { versionKey: false },
);

workoutSessionSchema.index({ userId: 1, completedAt: -1 });
// Per-exercise history (progression charts, previous performance): userId prefix, then the exercise.
workoutSessionSchema.index({ userId: 1, 'exercises.exerciseId': 1, completedAt: -1 });
workoutSessionSchema.index({ userId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });
workoutSessionSchema.index({ rewardsPending: 1, savedAt: 1 }, { partialFilterExpression: { rewardsPending: true } });

export const WorkoutSessionModel = mongoose.model('WorkoutSession', workoutSessionSchema);
