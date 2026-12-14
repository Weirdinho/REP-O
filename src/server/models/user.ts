import mongoose from 'mongoose';
import {
  EXPERIENCE_LEVELS,
  FITNESS_GOALS,
  LOCATIONS,
  MUSCLE_GROUPS,
  expiresAtField,
  idField,
  subSchema,
} from './shared.ts';

const profileSchema = subSchema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  age: { type: Number, min: 13, max: 100, default: 25 },
  heightCm: { type: Number, min: 90, max: 250, default: 175 },
  weightKg: { type: Number, min: 25, max: 350, default: 72 },
  experience: { type: String, enum: EXPERIENCE_LEVELS, default: 'Beginner' },
  goal: { type: String, enum: FITNESS_GOALS, default: 'General fitness' },
  location: { type: String, enum: LOCATIONS, default: 'Both' },
  availableEquipment: { type: [String], default: ['Bodyweight', 'Dumbbells'] },
  daysPerWeek: { type: Number, min: 1, max: 7, default: 3 },
  sessionDurationMin: { type: Number, min: 15, max: 150, default: 40 },
  targetMuscles: { type: [{ type: String, enum: MUSCLE_GROUPS }], default: ['Chest', 'Back', 'Quadriceps'] },
  limitations: { type: String, default: '', maxlength: 1000 },
  onboardingCompleted: { type: Boolean, default: false },
  avatarUrl: String,
});

const userSchema = new mongoose.Schema(
  {
    _id: idField('usr'),
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, select: false },
    googleId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ['consumer', 'admin', 'content_manager'], default: 'consumer' },
    emailVerified: { type: Boolean, default: false },
    planTier: { type: String, enum: ['free', 'pro'], default: 'free' },
    subscriptionStatus: { type: String, enum: ['active', 'cancelled', 'trial', 'free'], default: 'free' },
    billingInterval: { type: String, enum: ['monthly', 'yearly'] },
    /** When paid or trial access ends. Empty means no end date (granted by an administrator). */
    proUntil: Date,
    trialUsedAt: Date,
    appliedPaymentIds: { type: [String], default: [] },
    /** Bumped to sign out every existing session (password reset). */
    tokenVersion: { type: Number, default: 0 },
    referredByVideoId: { type: String, ref: 'ContentVideo' },
    lastSeenAt: { type: Date, default: Date.now },
    isSample: { type: Boolean, default: false, index: true },
    expiresAt: expiresAtField,
    profile: { type: profileSchema, required: true },
  },
  { timestamps: true }
);

export const UserModel = mongoose.model('User', userSchema);

const actionTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, ref: 'User', required: true },
    type: { type: String, enum: ['reset', 'verify'], required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true }
);
actionTokenSchema.index({ userId: 1, type: 1 }, { unique: true });

export const ActionTokenModel = mongoose.model('ActionToken', actionTokenSchema);
