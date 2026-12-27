import { Router } from 'express';
import {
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
import { deleteScan, listScans, saveScan } from '../controllers/barcodeController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const nutritionRouter = Router();
// Every nutrition endpoint is Pro-only and checked on the server.
nutritionRouter.use(requireUser, requirePro('Food logging and calorie tracking'));

nutritionRouter.get('/goals', getNutritionGoals);
nutritionRouter.put('/goals', saveNutritionGoals);
nutritionRouter.post('/goals/preview', previewNutritionGoals);

nutritionRouter.get('/foods', searchNutritionFoods);
nutritionRouter.get('/foods/recent', recentNutritionFoods);
nutritionRouter.post('/foods', createCustomFood);
nutritionRouter.delete('/foods/:id', deleteCustomFood);

nutritionRouter.get('/log', getNutritionLog);
nutritionRouter.post('/log', addNutritionEntry);
nutritionRouter.post('/log/copy', copyNutritionEntries);
nutritionRouter.put('/log/:id', updateNutritionEntry);
nutritionRouter.delete('/log/:id', deleteNutritionEntry);

nutritionRouter.get('/meals', getSavedMeals);
nutritionRouter.post('/meals', createSavedMeal);
nutritionRouter.delete('/meals/:id', deleteSavedMeal);
nutritionRouter.post('/meals/:id/log', logSavedMeal);

nutritionRouter.get('/summary', getNutritionSummary);

nutritionRouter.get('/water', getWater);
nutritionRouter.put('/water', updateWater);

nutritionRouter.get('/scans', listScans);
nutritionRouter.post('/scans', saveScan);
nutritionRouter.delete('/scans/:barcode', deleteScan);
