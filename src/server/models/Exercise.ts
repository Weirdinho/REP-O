import mongoose from 'mongoose';
import { EXPERIENCE_LEVELS, LOCATIONS, MUSCLE_GROUPS, idField } from './shared.ts';

const exerciseSchema = new mongoose.Schema(
  {
    _id: idField('ex'),
    name: { type: String, required: true, trim: true, maxlength: 100 },
    muscleGroup: { type: String, enum: MUSCLE_GROUPS, required: true },
    secondaryMuscles: { type: [{ type: String, enum: MUSCLE_GROUPS }], default: [] },
    equipment: { type: String, required: true, trim: true, maxlength: 100 },
    difficulty: { type: String, enum: EXPERIENCE_LEVELS, default: 'Beginner' },
    exerciseType: { type: String, enum: ['Compound', 'Isolation'], default: 'Compound' },
    location: { type: String, enum: LOCATIONS, default: 'Both' },
    isPro: { type: Boolean, default: false },
    startingPosition: String,
    movementSequence: [String],
    correctTechnique: [String],
    breathingInstructions: String,
    commonMistakes: [String],
    safetyTips: [String],
    recommendedSets: { type: Number, min: 1, max: 10, default: 3 },
    recommendedReps: { type: String, default: '10-12' },
    recommendedRestSec: { type: Number, min: 0, max: 600, default: 75 },
    relatedIds: [{ type: String, ref: 'Exercise' }],
    /** Licensed demonstration media (validated by utils/exerciseMedia.ts); empty for now. */
    media: { type: [mongoose.Schema.Types.Mixed], default: undefined },
    /** Stick-figure keyframes (nested geometry, stored as authored). */
    poses: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sidePoses: { type: [mongoose.Schema.Types.Mixed], default: [] },
    muscles: { type: mongoose.Schema.Types.Mixed },
    category: { type: String },
    aliases: { type: [String], default: undefined },
    highlightZones: [String],
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: false, minimize: false },
);

// Case-insensitive uniqueness: "Push-Up" and "push-up" are the same exercise.
exerciseSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

export const ExerciseModel = mongoose.model('Exercise', exerciseSchema);
