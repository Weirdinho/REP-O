import { Router, type Request } from 'express';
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
import { network, rateLimit } from '../middleware/rateLimit.ts';

export const authRouter = Router();

const MINUTE = 60_000;

// One address and one account. What one address may do in all, and what one account takes from anywhere, is in services/signInGuard.ts.
const both = (req: Request) => `${network(req)}|${byEmail(req)}`;
const loginLimit = rateLimit(10, 10 * MINUTE, both);
const resetLimit = rateLimit(10, 10 * MINUTE, both);
const signupLimit = rateLimit(20, 60 * MINUTE, network);
const codeLimit = rateLimit(5, 15 * MINUTE, both);
const linkLimit = rateLimit(30, 10 * MINUTE, network);

authRouter.post('/signup', signupLimit, signup);
authRouter.post('/login', loginLimit, login);
authRouter.post('/forgot-password', codeLimit, forgotPassword);
authRouter.post('/reset-password', resetLimit, resetPassword);
authRouter.post('/verify-email', requireUser, rateLimit(5, 15 * MINUTE), requestEmailVerification);
authRouter.get('/verify-email', linkLimit, confirmEmail);
authRouter.get('/google', linkLimit, googleSignIn);
authRouter.post('/google/exchange', rateLimit(20, 10 * MINUTE, network), exchangeAppCode);
authRouter.get('/google/callback', linkLimit, googleCallback);
authRouter.get('/me', optionalUser, getCurrentUser);
authRouter.post('/logout', logout);
