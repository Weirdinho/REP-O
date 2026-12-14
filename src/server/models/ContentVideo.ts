import mongoose from 'mongoose';
import { sceneSchema } from './scene.ts';
import { CONTENT_CATEGORIES, MUSCLE_GROUPS, idField } from './shared.ts';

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
  { versionKey: false },
);

export const ContentVideoModel = mongoose.model('ContentVideo', contentVideoSchema);
