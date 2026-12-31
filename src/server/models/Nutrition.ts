import mongoose from 'mongoose';
import { idField } from './shared.ts';

const macroFields = {
  kcal: { type: Number, required: true, min: 0, max: 20000 },
  proteinG: { type: Number, required: true, min: 0, max: 2000 },
  carbsG: { type: Number, required: true, min: 0, max: 3000 },
  fatG: { type: Number, required: true, min: 0, max: 2000 },
};

const foodEntrySchema = new mongoose.Schema(
  {
    _id: idField('fe'),
    userId: { type: String, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    meal: { type: String, required: true, enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    foodId: String,
    name: { type: String, required: true, maxlength: 120 },
    servingLabel: { type: String, required: true, maxlength: 80 },
    servingGrams: { type: Number, required: true, min: 0.1, max: 10000 },
    quantity: { type: Number, required: true, min: 0.05, max: 100 },
    grams: { type: Number, required: true, min: 0.1, max: 100000 },
    ...macroFields,
    oil: { type: String, enum: ['less', 'more'] },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
foodEntrySchema.index({ userId: 1, date: 1 });
export const FoodEntryModel = mongoose.model('FoodEntry', foodEntrySchema);

const customFoodSchema = new mongoose.Schema(
  {
    _id: idField('cfood'),
    userId: { type: String, ref: 'User', required: true, index: true },
    name: { type: String, required: true, maxlength: 80 },
    servingLabel: { type: String, required: true, maxlength: 60 },
    servingGrams: { type: Number, required: true, min: 1, max: 5000 },
    per100g: macroFields,
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export const CustomFoodModel = mongoose.model('CustomFood', customFoodSchema);

const savedMealSchema = new mongoose.Schema(
  {
    _id: idField('meal'),
    userId: { type: String, ref: 'User', required: true, index: true },
    name: { type: String, required: true, maxlength: 60 },
    items: [
      new mongoose.Schema(
        {
          foodId: String,
          name: { type: String, required: true },
          servingLabel: { type: String, required: true },
          servingGrams: { type: Number, required: true },
          quantity: { type: Number, required: true },
          ...macroFields,
        },
        { _id: false },
      ),
    ],
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export const SavedMealModel = mongoose.model('SavedMeal', savedMealSchema);

const nutritionGoalSchema = new mongoose.Schema(
  {
    _id: { type: String }, // = userId (one document per person)
    sex: { type: String, enum: ['male', 'female'], required: true },
    age: { type: Number, required: true, min: 14, max: 100 },
    heightCm: { type: Number, required: true, min: 100, max: 250 },
    weightKg: { type: Number, required: true, min: 25, max: 350 },
    activity: { type: String, enum: ['sedentary', 'light', 'moderate', 'active', 'very_active'], required: true },
    objective: { type: String, enum: ['lose', 'maintain', 'gain'], required: true },
    calorieTarget: { type: Number, required: true, min: 800, max: 8000 },
    proteinG: { type: Number, required: true, min: 0, max: 600 },
    carbsG: { type: Number, required: true, min: 0, max: 1200 },
    fatG: { type: Number, required: true, min: 0, max: 500 },
    manual: { type: Boolean, default: false },
    bmr: Number,
    tdee: Number,
    /** Adaptive-target state: when the target last changed, a "not now" pause, and a short log of accepted changes. */
    adaptive: {
      type: new mongoose.Schema(
        {
          lastAdjustedDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
          snoozeUntil: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
          history: {
            type: [new mongoose.Schema({ date: String, from: Number, to: Number, kind: { type: String, enum: ['accepted', 'undo', 'manual'] }, note: { type: String, maxlength: 400 } }, { _id: false })],
            default: [],
          },
        },
        { _id: false },
      ),
      default: undefined,
    },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
export const NutritionGoalModel = mongoose.model('NutritionGoal', nutritionGoalSchema);

const waterLogSchema = new mongoose.Schema(
  {
    _id: idField('water'),
    userId: { type: String, ref: 'User', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    ml: { type: Number, required: true, min: 0, max: 20000, default: 0 },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
waterLogSchema.index({ userId: 1, date: 1 }, { unique: true });
export const WaterLogModel = mongoose.model('WaterLog', waterLogSchema);
