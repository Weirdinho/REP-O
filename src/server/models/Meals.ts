import mongoose from 'mongoose';
import { idField, subSchema } from './shared.ts';

const DIETS = ['vegetarian', 'vegan', 'pescatarian', 'halal', 'high_protein', 'budget', 'quick'];
const ALLERGENS = ['gluten', 'dairy', 'egg', 'fish', 'shellfish', 'peanut', 'tree_nut', 'soy', 'sesame'];

const mealPreferenceSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    diets: { type: [{ type: String, enum: DIETS }], default: [] },
    allergens: { type: [{ type: String, enum: ALLERGENS }], default: [] },
    dislikes: { type: [{ type: String, maxlength: 40 }], default: [], validate: [(v: unknown[]) => v.length <= 30, 'Too many items'] },
    pantry: { type: [{ type: String, maxlength: 40 }], default: [], validate: [(v: unknown[]) => v.length <= 40, 'Too many items'] },
    maxCostTier: { type: Number, enum: [1, 2, 3], default: 3 },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export const MealPreferenceModel = mongoose.model('MealPreference', mealPreferenceSchema);

const mealFavoriteSchema = new mongoose.Schema(
  { _id: idField('mfav'), userId: { type: String, required: true }, mealId: { type: String, required: true }, createdAt: { type: Date, default: Date.now } },
  { versionKey: false },
);
mealFavoriteSchema.index({ userId: 1, mealId: 1 }, { unique: true });
export const MealFavoriteModel = mongoose.model('MealFavorite', mealFavoriteSchema);

/** Which meals were shown on which day, so suggestions rotate. Expires after 45 days. */
const mealShownSchema = new mongoose.Schema(
  {
    _id: idField('mshow'),
    userId: { type: String, required: true },
    mealId: { type: String, required: true },
    date: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, expires: 45 * 86_400 },
  },
  { versionKey: false },
);
mealShownSchema.index({ userId: 1, mealId: 1, date: 1 }, { unique: true });
export const MealShownModel = mongoose.model('MealShown', mealShownSchema);

/** Favourite and recently viewed exercises (one document per person; _id is the user id). */
const exercisePrefsSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    favorites: { type: [{ type: String, maxlength: 80 }], default: [] },
    recent: { type: [{ type: String, maxlength: 80 }], default: [] },
    /** Preferred rest per exercise. An array (not a map) so an exercise id is never used as a field name. */
    rest: { type: [subSchema({ id: { type: String, maxlength: 80, required: true }, sec: { type: Number, min: 10, max: 900, required: true } })], default: undefined },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export const ExercisePrefsModel = mongoose.model('ExercisePrefs', exercisePrefsSchema);
