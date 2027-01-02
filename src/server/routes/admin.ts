import { Router } from 'express';
import {
  adminActions,
  adminLogin,
  adminResetSecondStep,
  adminSecondStep,
  adminSecurity,
  adminXpAdjust,
  adminXpAudit,
  adminXpLedger,
  adminXpReverse,
  adminXpSuspicious,
  adminXpUser,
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
import { optionalUser, requireAdmin, requireFullAdmin, requireUser } from '../middleware/auth.ts';
import { requireGemini } from '../middleware/gemini.ts';
import { largeJson } from '../middleware/input.ts';
import { network, rateLimit } from '../middleware/rateLimit.ts';

export const adminRouter = Router();

export const studioRouter = Router();

// What one account may try is counted in services/adminAccess.ts; this is for one address with many accounts.
const passcodeLimit = rateLimit(30, 15 * 60_000, network);
const studioLimit = rateLimit(60, 60 * 60_000);
const adjustLimit = rateLimit(20, 60 * 60_000);

adminRouter.get('/status', optionalUser, getAdminStatus);
adminRouter.post('/claim', passcodeLimit, requireUser, claimAdmin);
adminRouter.post('/login', passcodeLimit, requireUser, adminLogin);
adminRouter.post('/second-step', passcodeLimit, requireUser, adminSecondStep);
adminRouter.post('/logout', adminLogout);
adminRouter.use(requireAdmin, largeJson('1mb'));
adminRouter.get('/overview', getOverview);
adminRouter.patch('/users/:id', requireFullAdmin, updateUser);
adminRouter.delete('/users/:id/second-step', requireFullAdmin, adminResetSecondStep);
adminRouter.get('/actions', requireFullAdmin, adminActions);
adminRouter.get('/security', requireFullAdmin, adminSecurity);
adminRouter.get('/xp/ledger', requireFullAdmin, adminXpLedger);
adminRouter.get('/xp/suspicious', requireFullAdmin, adminXpSuspicious);
adminRouter.get('/xp/audit', requireFullAdmin, adminXpAudit);
adminRouter.get('/xp/users/:id', requireFullAdmin, adminXpUser);
adminRouter.post('/xp/adjust', requireFullAdmin, adjustLimit, adminXpAdjust);
adminRouter.post('/xp/:id/reverse', requireFullAdmin, adjustLimit, adminXpReverse);
adminRouter.post('/exercises', createExercise);
adminRouter.delete('/exercises/:id', deleteExercise);
adminRouter.post('/projects', upsertProject);
adminRouter.post('/projects/:id/publish', publishProject);
adminRouter.delete('/projects/:id', deleteProject);
adminRouter.put('/settings', requireFullAdmin, updateSettings);
studioRouter.use(requireAdmin, requireGemini, studioLimit, largeJson('1mb'));
studioRouter.post('/script', generateScript);
studioRouter.post('/regenerate-scene', regenerateScene);
