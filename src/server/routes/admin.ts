import { Router } from 'express';
import {
  adminLogin,
  adminLogout,
  claimAdmin,
  createExercise,
  deleteExercise,
  deleteProject,
  getAdminStatus,
  getOverview,
  publishProject,
  updateSettings,
  updateUser,
  upsertProject,
} from '../controllers/adminController.ts';
import { generateScript, regenerateScene } from '../controllers/studioController.ts';
import { requireAdmin, requireFullAdmin } from '../middleware/auth.ts';
import { requireGemini } from '../middleware/gemini.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const adminRouter = Router();

export const studioRouter = Router();

const passcodeLimit = rateLimit(10, 15 * 60_000);

adminRouter.get('/status', getAdminStatus);
adminRouter.post('/claim', passcodeLimit, claimAdmin);
adminRouter.post('/login', passcodeLimit, adminLogin);
adminRouter.post('/logout', adminLogout);
adminRouter.use(requireAdmin);
adminRouter.get('/overview', getOverview);
adminRouter.patch('/users/:id', requireFullAdmin, updateUser);
adminRouter.post('/exercises', createExercise);
adminRouter.delete('/exercises/:id', deleteExercise);
adminRouter.post('/projects', upsertProject);
adminRouter.post('/projects/:id/publish', publishProject);
adminRouter.delete('/projects/:id', deleteProject);
adminRouter.put('/settings', requireFullAdmin, updateSettings);
studioRouter.use(requireAdmin, requireGemini);
studioRouter.post('/script', generateScript);
studioRouter.post('/regenerate-scene', regenerateScene);
