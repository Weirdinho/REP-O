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
import { deleteScan, listScans, saveScan } from '../controllers/barcodeController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const nutritionRouter = Router();
// Basic food, calorie, macro and water tracking is free. Pro adds convenience and depth:
// saved-meal templates, copying days, long-range summaries and the scanned-product library.
nutritionRouter.use(requireUser);
const proNutrition = requirePro('Advanced nutrition tools');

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
nutritionRouter.post('/log/copy', proNutrition, copyNutritionEntries);
nutritionRouter.put('/log/:id', updateNutritionEntry);
nutritionRouter.delete('/log/:id', deleteNutritionEntry);

nutritionRouter.get('/meals', proNutrition, getSavedMeals);
nutritionRouter.post('/meals', proNutrition, createSavedMeal);
nutritionRouter.delete('/meals/:id', proNutrition, deleteSavedMeal);
nutritionRouter.post('/meals/:id/log', proNutrition, logSavedMeal);

// Planning ahead. Free covers three days; two weeks, filling a day and the shopping list are Pro (checked in the controller).
nutritionRouter.get('/plan', getMealPlan);
nutritionRouter.post('/plan', addPlannedMeal);
nutritionRouter.post('/plan/fill', proNutrition, fillPlanDay);
nutritionRouter.put('/plan/:id', updatePlannedMeal);
nutritionRouter.delete('/plan/:id', deletePlannedMeal);
nutritionRouter.post('/plan/:id/log', logPlannedMeal);

nutritionRouter.get('/summary', getNutritionSummary);

nutritionRouter.get('/water', getWater);
nutritionRouter.put('/water', updateWater);

nutritionRouter.get('/scans', proNutrition, listScans);
nutritionRouter.post('/scans', proNutrition, saveScan);
nutritionRouter.delete('/scans/:barcode', proNutrition, deleteScan);
