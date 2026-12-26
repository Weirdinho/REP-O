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
  logSavedMeal,
  previewNutritionGoals,
  recentNutritionFoods,
  saveNutritionGoals,
  searchNutritionFoods,
  updateNutritionEntry,
} from '../controllers/nutritionController.ts';
import { requireUser } from '../middleware/auth.ts';

export const nutritionRouter = Router();
nutritionRouter.use(requireUser);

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
