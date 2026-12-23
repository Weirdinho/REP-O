import { Router } from 'express';
import {
  byEmail,
  confirmEmail,
  exchangeAppCode,
  forgotPassword,
  getCurrentUser,
  googleCallback,
  googleSignIn,
  login,
  logout,
  requestEmailVerification,
  resetPassword,
  signup,
} from '../controllers/authController.ts';
import { optionalUser, requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const authRouter = Router();

const MINUTE = 60_000;

const loginLimit = rateLimit(10, 10 * MINUTE, byEmail);
const signupLimit = rateLimit(20, 60 * MINUTE);
const codeLimit = rateLimit(5, 15 * MINUTE, byEmail);

authRouter.post('/signup', signupLimit, signup);
authRouter.post('/login', loginLimit, login);
authRouter.post('/forgot-password', codeLimit, forgotPassword);
authRouter.post('/reset-password', loginLimit, resetPassword);
authRouter.post('/verify-email', requireUser, rateLimit(5, 15 * MINUTE), requestEmailVerification);
authRouter.get('/verify-email', confirmEmail);
authRouter.get('/google', googleSignIn);
authRouter.post('/google/exchange', rateLimit(20, 10 * MINUTE), exchangeAppCode);
authRouter.get('/google/callback', googleCallback);
authRouter.get('/me', optionalUser, getCurrentUser);
authRouter.post('/logout', logout);
