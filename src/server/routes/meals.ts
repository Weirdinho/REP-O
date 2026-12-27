import { Router } from 'express';
import { browseMeals, getMeal, getMealFavorites, getMealPreferences, getRecommendations, logMeal, saveMealPreferences, setMealFavorite } from '../controllers/mealController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const mealsRouter = Router();
mealsRouter.use(requireUser);
mealsRouter.get('/recommendations', getRecommendations);
mealsRouter.get('/preferences', getMealPreferences);
mealsRouter.put('/preferences', saveMealPreferences);
mealsRouter.get('/favorites', getMealFavorites);
mealsRouter.get('/', browseMeals);
mealsRouter.get('/:id', getMeal);
mealsRouter.put('/:id/favorite', setMealFavorite);
mealsRouter.post('/:id/log', requirePro('Logging meals to your food tracker'), logMeal);
