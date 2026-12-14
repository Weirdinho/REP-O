import mongoose from 'mongoose';
import { sceneSchema } from './scene.ts';
import { CONTENT_CATEGORIES, MUSCLE_GROUPS, idField, subSchema } from './shared.ts';

const contentProjectSchema = new mongoose.Schema(
  {
    _id: idField('proj'),
    title: { type: String, default: 'Untitled Studio Short', maxlength: 160 },
    topic: { type: String, default: '', maxlength: 500 },
    targetAudience: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced', 'All Levels'],
      default: 'Beginner',
    },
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
  { timestamps: true, versionKey: false, minimize: false },
);

export const ContentProjectModel = mongoose.model('ContentProject', contentProjectSchema);
