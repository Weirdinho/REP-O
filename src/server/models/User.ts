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
  targetWeightKg: { type: Number, min: 25, max: 350 },
  onboardingCompleted: { type: Boolean, default: false },
  avatarUrl: String,
  /** Id of a built-in gallery avatar (src/data/avatars.ts). Absent for accounts that never chose one: they get a derived default. */
  avatarId: { type: String, maxlength: 40 },
  units: { type: subSchema({ weight: { type: String, enum: ['kg', 'lb'], default: 'kg' }, length: { type: String, enum: ['cm', 'in'], default: 'cm' } }), default: undefined },
  workoutPrefs: { type: subSchema({ autoRest: { type: Boolean, default: true }, defaultRestSec: { type: Number, min: 10, max: 900, default: null }, avoidExerciseIds: { type: [{ type: String, maxlength: 80 }], default: undefined }, trainingDays: { type: [{ type: String, maxlength: 3 }], default: undefined } }), default: undefined },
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
    /** Access paid for through Stripe or Paystack (or granted as a trial). `proUntil` is the effective end across all sources. */
    webProUntil: Date,
    /** Access from an App Store or Google Play subscription, as last computed by the backend. */
    storeProUntil: Date,
    trialUsedAt: Date,
    appliedPaymentIds: { type: [String], default: [] },
    /** Where this account was used before, as keyed hashes (services/signInGuard.ts). Lets its owner in while somebody else is guessing the password. */
    knownNetworks: { type: [String], select: false, default: undefined },
    /** Bumped to sign out every existing session (password reset). */
    tokenVersion: { type: Number, default: 0 },
    referredByVideoId: { type: String, ref: 'ContentVideo' },
    lastSeenAt: { type: Date, default: Date.now },
    isSample: { type: Boolean, default: false, index: true },
    expiresAt: expiresAtField,
    profile: { type: profileSchema, required: true },
    /** The person's own Home layout (widget ids, see utils/dashboard). Empty means the default. */
    dashboard: { type: subSchema({ order: { type: [String], default: [] }, hidden: { type: [String], default: [] } }), default: undefined },
  },
  { timestamps: true },
);

export const UserModel = mongoose.model('User', userSchema);
