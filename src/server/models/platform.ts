import mongoose from 'mongoose';
import { CONTENT_CATEGORIES, MUSCLE_GROUPS, expiresAtField, idField, subSchema } from './shared.ts';

const sceneSchema = subSchema({
  sceneNumber: { type: Number, required: true },
  narration: { type: String, default: '' },
  onScreenText: { type: String, default: '' },
  poseLabel: { type: String, default: '' },
  exerciseId: { type: String, ref: 'Exercise' },
  animationInstructions: { type: String, default: '' },
  durationSec: { type: Number, min: 1, max: 60, default: 6 },
  transition: { type: String, enum: ['Cut', 'Crossfade', 'Slide Up', 'Zoom In'], default: 'Cut' },
  captionTiming: { type: String, default: '' },
});

const counter = { type: Number, default: 0, min: 0 };

const contentVideoSchema = new mongoose.Schema(
  {
    _id: idField('vid'),
    projectId: { type: String, ref: 'ContentProject', unique: true, sparse: true },
    title: { type: String, required: true, maxlength: 160 },
    category: { type: String, enum: CONTENT_CATEGORIES, required: true },
    creator: { type: String, default: 'REPWISE Studio' },
    description: { type: String, default: '' },
    targetMuscles: [{ type: String, enum: MUSCLE_GROUPS }],
    relatedExerciseIds: [{ type: String, ref: 'Exercise' }],
    durationSec: { type: Number, default: 30 },
    isPro: { type: Boolean, default: false },
    ctaLabel: { type: String, default: 'Open Related Exercise' },
    scenes: [sceneSchema],
    publishedAt: { type: Date, default: Date.now, index: true },
    // Real engagement counters
    views: counter,
    likes: counter,
    completions: counter,
    clicks: counter,
    conversions: counter,
  },
  { versionKey: false }
);

export const ContentVideoModel = mongoose.model('ContentVideo', contentVideoSchema);

const favoriteSchema = new mongoose.Schema(
  {
    userId: { type: String, ref: 'User', required: true },
    videoId: { type: String, ref: 'ContentVideo', required: true },
    expiresAt: expiresAtField,
  },
  { timestamps: true, versionKey: false }
);
favoriteSchema.index({ userId: 1, videoId: 1 }, { unique: true });

export const FavoriteModel = mongoose.model('Favorite', favoriteSchema);

const contentProjectSchema = new mongoose.Schema(
  {
    _id: idField('proj'),
    title: { type: String, default: 'Untitled Studio Short', maxlength: 160 },
    topic: { type: String, default: '', maxlength: 500 },
    targetAudience: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced', 'All Levels'], default: 'Beginner' },
    targetMuscleGroup: { type: String, enum: MUSCLE_GROUPS, default: 'Chest' },
    durationSec: { type: Number, min: 5, max: 180, default: 30 },
    category: { type: String, enum: CONTENT_CATEGORIES, default: 'Exercise tutorials' },
    language: { type: String, default: 'English', maxlength: 40 },
    objective: { type: String, default: '', maxlength: 1000 },
    cta: { type: String, default: '', maxlength: 300 },
    voiceStyle: {
      type: String,
      enum: ['Coach Energetic', 'Calm Technical', 'Studio Narrative', 'High-Impact Short'],
      default: 'Coach Energetic',
    },
    soundEffects: { type: Boolean, default: false },
    status: { type: String, enum: ['Draft', 'In Review', 'Approved', 'Published', 'Archived'], default: 'Draft' },
    script: subSchema({
      hook: { type: String, default: '' },
      intro: { type: String, default: '' },
      explanation: { type: String, default: '' },
      steps: [String],
      tips: [String],
      mistakes: [String],
      closing: { type: String, default: '' },
      ctaLine: { type: String, default: '' },
    }),
    scenes: [sceneSchema],
  },
  { timestamps: true, versionKey: false, minimize: false }
);

export const ContentProjectModel = mongoose.model('ContentProject', contentProjectSchema);

const paymentSchema = new mongoose.Schema(
  {
    _id: idField('pay'),
    userId: { type: String, ref: 'User', required: true, index: true },
    userName: { type: String, required: true },
    provider: { type: String, enum: ['stripe', 'paystack'], required: true },
    /** Provider transaction / checkout-session id. */
    reference: { type: String, unique: true, sparse: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['USD', 'NGN'], required: true },
    interval: { type: String, enum: ['monthly', 'yearly'], required: true },
    status: { type: String, enum: ['succeeded', 'pending', 'refunded'], default: 'pending' },
    planLabel: { type: String, required: true },
  },
  { timestamps: true, versionKey: false }
);

export const PaymentModel = mongoose.model('Payment', paymentSchema);

const settingSchema = new mongoose.Schema(
  { _id: { type: String }, value: { type: mongoose.Schema.Types.Mixed, required: true } },
  { versionKey: false }
);

export const SettingModel = mongoose.model('Setting', settingSchema);
