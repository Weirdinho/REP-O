import { Router } from 'express';
import {
  addNutritionBatch,
  addNutritionEntry,
  copyNutritionEntries,
  createCustomFood,
  createSavedMeal,
  deleteCustomFood,
  deleteNutritionEntry,
  deleteSavedMeal,
  getNutritionGoals,
  getNutritionLog,
  getNutritionSummary,
  getAdaptiveTarget,
  applyAdaptiveTarget,
  snoozeAdaptiveTarget,
  undoAdaptiveTarget,
  getSavedMeals,
  getWater,
  logSavedMeal,
  previewNutritionGoals,
  recentNutritionFoods,
  saveNutritionGoals,
  searchNutritionFoods,
  updateNutritionEntry,
  updateWater,
} from '../controllers/nutritionController.ts';
import { addPlannedMeal, deletePlannedMeal, fillPlanDay, getMealPlan, logPlannedMeal, updatePlannedMeal } from '../controllers/mealPlanController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const nutritionRouter = Router();
// Basic food, calorie, macro and water tracking is free. Pro adds convenience and depth:
// saved-meal templates and copying days.
nutritionRouter.use(requireUser);
const savedMeals = requirePro('saved_meals');

nutritionRouter.get('/goals', getNutritionGoals);
nutritionRouter.put('/goals', saveNutritionGoals);
nutritionRouter.post('/goals/preview', previewNutritionGoals);
nutritionRouter.get('/adaptive', getAdaptiveTarget);
nutritionRouter.post('/adaptive/apply', applyAdaptiveTarget);
nutritionRouter.post('/adaptive/snooze', snoozeAdaptiveTarget);
nutritionRouter.post('/adaptive/undo', undoAdaptiveTarget);

nutritionRouter.get('/foods', searchNutritionFoods);
nutritionRouter.get('/foods/recent', recentNutritionFoods);
nutritionRouter.post('/foods', createCustomFood);
nutritionRouter.delete('/foods/:id', deleteCustomFood);

nutritionRouter.get('/log', getNutritionLog);
nutritionRouter.post('/log', addNutritionEntry);
nutritionRouter.post('/log/batch', addNutritionBatch);
nutritionRouter.post('/log/copy', requirePro('copy_day'), copyNutritionEntries);
nutritionRouter.put('/log/:id', updateNutritionEntry);
nutritionRouter.delete('/log/:id', deleteNutritionEntry);

nutritionRouter.get('/meals', savedMeals, getSavedMeals);
nutritionRouter.post('/meals', savedMeals, createSavedMeal);
nutritionRouter.delete('/meals/:id', savedMeals, deleteSavedMeal);
nutritionRouter.post('/meals/:id/log', savedMeals, logSavedMeal);

// Planning ahead. Free covers three days; two weeks, filling a day and the shopping list are Pro (checked in the controller).
nutritionRouter.get('/plan', getMealPlan);
nutritionRouter.post('/plan', addPlannedMeal);
nutritionRouter.post('/plan/fill', requirePro('meal_plan_fill'), fillPlanDay);
nutritionRouter.put('/plan/:id', updatePlannedMeal);
nutritionRouter.delete('/plan/:id', deletePlannedMeal);
nutritionRouter.post('/plan/:id/log', logPlannedMeal);

nutritionRouter.get('/summary', getNutritionSummary);

nutritionRouter.get('/water', getWater);
nutritionRouter.put('/water', updateWater);
