import { getActivity } from '../controllers/activityController.ts';
import { Router } from 'express';
import { getExercisePrefs, getExercises, markExerciseViewed, setExerciseFavorite, setExerciseRest } from '../controllers/exerciseController.ts';
import { generateWorkout, getSwapOptions } from '../controllers/generatorController.ts';
import { createPlan, createPlans, deletePlan, getPlans, updatePlan } from '../controllers/planController.ts';
import { updateProfile } from '../controllers/profileController.ts';
import { getExerciseProgress, getInsights, getProgress, saveMeasurement } from '../controllers/progressController.ts';
import { getPreviousPerformance, getWorkoutFeedback, getWorkoutRewards, getWorkouts, getWorkoutSummary, logWorkout, saveWorkoutFeedback } from '../controllers/workoutController.ts';
import { createShare, getShare, revokeShare } from '../controllers/shareController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const trainingRouter = Router();

trainingRouter.get('/exercises', getExercises);
trainingRouter.get('/exercises/prefs', requireUser, getExercisePrefs);
trainingRouter.post('/exercises/recent', requireUser, markExerciseViewed);
trainingRouter.put('/exercises/:id/favorite', requireUser, setExerciseFavorite);
trainingRouter.put('/exercises/:id/rest', requireUser, setExerciseRest);

// ---------- PROFILE & ONBOARDING ----------
trainingRouter.put('/profile', requireUser, updateProfile);
trainingRouter.get('/plans', requireUser, getPlans);
trainingRouter.post('/plans', requireUser, createPlan);
trainingRouter.post('/plans/generate', requireUser, generateWorkout);
trainingRouter.post('/plans/swap-options', requireUser, getSwapOptions);
trainingRouter.post('/plans/batch', requireUser, createPlans);
trainingRouter.put('/plans/:id', requireUser, updatePlan);
trainingRouter.delete('/plans/:id', requireUser, deletePlan);

// ---------- WORKOUT SESSIONS ----------
trainingRouter.get('/workouts', requireUser, getWorkouts);
trainingRouter.post('/workouts', requireUser, logWorkout);
trainingRouter.get('/workouts/previous', requireUser, getPreviousPerformance);
trainingRouter.get('/workouts/:id/summary', requireUser, getWorkoutSummary);
trainingRouter.get('/workouts/:id/rewards', requireUser, getWorkoutRewards);
trainingRouter.put('/workouts/:id/feedback', requireUser, saveWorkoutFeedback);
trainingRouter.get('/workouts/:id/feedback', requireUser, getWorkoutFeedback);
trainingRouter.post('/workouts/:id/share', requireUser, createShare);
trainingRouter.get('/workouts/:id/share', requireUser, getShare);
trainingRouter.delete('/workouts/:id/share', requireUser, revokeShare);

// ---------- PROGRESS & BODY MEASUREMENTS ----------
trainingRouter.get('/progress', requireUser, getProgress);
trainingRouter.post('/progress/measurement', requireUser, saveMeasurement);
trainingRouter.get('/progress/activity', requireUser, getActivity);
trainingRouter.get('/progress/insights', requireUser, getInsights);
trainingRouter.get('/progress/exercise/:exerciseId', requireUser, requirePro('advanced_analytics'), getExerciseProgress);
