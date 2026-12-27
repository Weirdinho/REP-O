import mongoose from 'mongoose';
import { PAIN_AREAS } from '../../utils/feedback.ts';
import { expiresAtField, idField, subSchema } from './shared.ts';

/**
 * A next-session recommendation produced by the progression engine, kept so the person can accept, change or dismiss it and
 * so history stays readable. `snapshot` is the engine output exactly as it was when the recommendation was created.
 * One row per user + exercise + basis session (the latest workout the recommendation was computed from).
 */
const trainingRecommendationSchema = new mongoose.Schema(
  {
    _id: idField('rec'),
    userId: { type: String, ref: 'User', required: true },
    exerciseId: { type: String, required: true },
    exerciseName: { type: String, default: '' },
    /** Id of the most recent workout used as evidence; makes the recommendation unique per exercise and workout. */
    basisSessionId: { type: String, required: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'accepted', 'modified', 'dismissed', 'superseded'], default: 'pending' },
    userNextWeightKg: { type: Number, min: 0, max: 1000 },
    feedback: subSchema({
      rating: { type: String, enum: ['too_easy', 'about_right', 'too_hard'] },
      note: { type: String, maxlength: 200 },
    }),
    /** The workout that replaced this pending recommendation. */
    supersededBySessionId: String,
    createdAt: { type: Date, default: Date.now },
    respondedAt: Date,
    expiresAt: expiresAtField,
  },
  { versionKey: false },
);

trainingRecommendationSchema.index({ userId: 1, createdAt: -1 });
trainingRecommendationSchema.index({ userId: 1, exerciseId: 1, basisSessionId: 1 }, { unique: true });

export const TrainingRecommendationModel = mongoose.model('TrainingRecommendation', trainingRecommendationSchema);

/** Self-reported check-in, one per user per local day. Soreness is 0-3 per muscle group; no notes are stored. */
const recoveryLogSchema = new mongoose.Schema(
  {
    _id: idField('rlog'),
    userId: { type: String, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    soreness: { type: mongoose.Schema.Types.Mixed, default: {} },
    fatigue: { type: Number, required: true, min: 1, max: 5 },
    sleepHours: { type: Number, min: 0, max: 24 },
    createdAt: { type: Date, default: Date.now },
    expiresAt: expiresAtField,
  },
  { versionKey: false, minimize: false },
);

recoveryLogSchema.index({ userId: 1, date: 1 }, { unique: true });

export const RecoveryLogModel = mongoose.model('RecoveryLog', recoveryLogSchema);

/** How a finished workout felt. One per session, editable. The note is private and never leaves the account (not even to the AI Coach). */
const workoutFeedbackSchema = new mongoose.Schema(
  {
    _id: idField('fb'),
    userId: { type: String, required: true },
    sessionId: { type: String, required: true },
    effort: { type: Number, required: true, min: 1, max: 5 },
    painAreas: { type: [{ type: String, enum: PAIN_AREAS }], default: [] },
    note: { type: String, default: '', maxlength: 200 },
    /** Session completion time, so recent feedback can be read without joining sessions. */
    sessionAt: { type: Date, required: true },
    expiresAt: expiresAtField,
  },
  { timestamps: true, versionKey: false },
);
workoutFeedbackSchema.index({ userId: 1, sessionId: 1 }, { unique: true });
workoutFeedbackSchema.index({ userId: 1, sessionAt: -1 });
export const WorkoutFeedbackModel = mongoose.model('WorkoutFeedback', workoutFeedbackSchema);

/**
 * A multi-week programme built from one of the person's plans. The plan's exercises are copied in, so editing the plan later
 * does not silently change a programme in progress. At most one is active per person.
 */
const programmeSchema = new mongoose.Schema(
  {
    _id: idField('prg'),
    userId: { type: String, required: true },
    planId: { type: String, required: true },
    title: { type: String, required: true, maxlength: 120 },
    weeks: { type: Number, required: true, min: 3, max: 12 },
    /** Local calendar date (YYYY-MM-DD) the first week starts. */
    startDate: { type: String, required: true },
    status: { type: String, enum: ['active', 'ended'], default: 'active' },
    baseExercises: {
      type: [subSchema({ exerciseId: { type: String, required: true }, exerciseName: { type: String, required: true }, sets: { type: Number, min: 1, max: 20, required: true }, reps: { type: String, maxlength: 30, required: true } })],
      default: [],
    },
    expiresAt: expiresAtField,
  },
  { timestamps: true, versionKey: false },
);
programmeSchema.index({ userId: 1, status: 1 });
programmeSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
export const ProgrammeModel = mongoose.model('Programme', programmeSchema);

/**
 * An opt-in public link to one finished workout. Only a hash of the token is stored, so a database leak does not reveal live
 * links. Links expire after 30 days (TTL) and can be revoked at any time. One active link per workout.
 */
const shareLinkSchema = new mongoose.Schema(
  {
    _id: idField('shr'),
    userId: { type: String, required: true },
    sessionId: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    showName: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true, versionKey: false },
);
shareLinkSchema.index({ userId: 1, sessionId: 1 }, { unique: true });
export const ShareLinkModel = mongoose.model('ShareLink', shareLinkSchema);
