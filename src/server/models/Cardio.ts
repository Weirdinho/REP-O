import mongoose from 'mongoose';
import { idField } from './shared.ts';

const cardioSessionSchema = new mongoose.Schema(
  {
    _id: idField('cardio'),
    userId: { type: String, ref: 'User', required: true },
    activity: { type: String, required: true, enum: ['running', 'walking', 'treadmill', 'cycling', 'stationary_cycling', 'elliptical', 'stair_climber', 'rowing', 'swimming', 'jump_rope', 'hiking', 'other'] },
    startedAt: { type: Date, required: true },
    /** YYYY-MM-DD in the person's timezone at start. */
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    durationSec: { type: Number, required: true, min: 60, max: 86_400 },
    pausedSec: { type: Number, min: 0, max: 86_400 },
    distanceKm: { type: Number, min: 0, max: 500 },
    paceSecPerKm: Number,
    speedKmh: Number,
    inclinePercent: { type: Number, min: 0, max: 40 },
    elevationGainM: { type: Number, min: 0, max: 20_000 },
    calories: { type: Number, min: 0, max: 20_000 },
    caloriesSource: { type: String, enum: ['entered', 'recorded', 'estimated'] },
    distanceSource: { type: String, enum: ['entered', 'recorded', 'estimated'] },
    durationSource: { type: String, enum: ['entered', 'recorded', 'estimated'], required: true },
    method: { type: String, required: true, enum: ['manual', 'timer', 'gps', 'device'] },
    verified: { type: Boolean, default: false },
    notes: { type: String, default: '', maxlength: 1000 },
    /** Native health platforms (Apple Health, Health Connect) will write an external id so imports never duplicate. */
    externalId: { type: String, maxlength: 120 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
cardioSessionSchema.index({ userId: 1, startedAt: -1 });
cardioSessionSchema.index({ userId: 1, date: 1 });
cardioSessionSchema.index({ userId: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } });
export const CardioSessionModel = mongoose.model('CardioSession', cardioSessionSchema);

const cardioGoalSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    weeklyDistanceKm: { type: Number, min: 0.5, max: 1000 },
    weeklyMinutes: { type: Number, min: 10, max: 3000 },
    weeklySessions: { type: Number, min: 1, max: 21 },
  },
  { versionKey: false },
);
export const CardioGoalModel = mongoose.model('CardioGoal', cardioGoalSchema);
