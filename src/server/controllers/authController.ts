import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import {
  USER_COOKIE_NAME,
  clearSessionCookie,
  hashPassword,
  parseCookies,
  safeEqual,
  setSessionCookie,
  startUserSession,
  verifyPassword,
} from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { isDevelopment } from '../config.ts';
import { ActionTokenModel, ContentVideoModel, UserModel } from '../models/index.ts';
import { getPricingConfig, serializeUser } from '../repository.ts';
import { emailFailureMessage, isEmailConfigured, sendEmail } from '../services/email.ts';
import { notify } from '../services/notifications.ts';
import { exchangeGoogleCode, googleAuthUrl, isGoogleConfigured } from '../services/google.ts';
import { passwordProblem } from '../../utils/password.ts';
import { HttpError, isEmail, originOf, route, text } from '../utils/http.ts';
import { reportIssue } from '../monitoring.ts';

const MINUTE = 60_000;

const hashCode = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

async function issueToken(userId: string, type: 'reset' | 'verify' | 'app', code: string, ttlMs: number) {
  await ActionTokenModel.updateOne(
    { userId, type },
    { $set: { codeHash: hashCode(code), attempts: 0, expiresAt: new Date(Date.now() + ttlMs) } },
    { upsert: true },
  );
}

/** Credits the Explore video that brought a new athlete in (shared ?reel= links). */
async function attributeSignup(videoId: string): Promise<string | undefined> {
  if (!videoId) return undefined;
  const res = await ContentVideoModel.updateOne({ _id: videoId }, { $inc: { conversions: 1 } });
  return res.matchedCount ? videoId : undefined;
}

const OAUTH_COOKIE = 'repwise_oauth_state';
// Set while a sign-in started from the mobile app, so the callback hands back to the app instead of the website.
const OAUTH_APP_COOKIE = 'repwise_oauth_app';
const APP_SCHEME = 'repwise://';

export const byEmail = (req: Request) => text(req.body?.email, 254).toLowerCase();

export const signup = route(async (req, res) => {
  const name = text(req.body?.name, 80);
  const email = byEmail(req);
  const password = String(req.body?.password ?? '');

  if (name.length < 2) throw new HttpError(400, 'Please enter your full name (at least 2 characters).');
  if (!isEmail(email)) throw new HttpError(400, 'Please enter a valid email address.');
  const weak = passwordProblem(password);
  if (weak) throw new HttpError(400, weak);
  if (req.body?.confirmPassword !== password) throw new HttpError(400, 'Passwords do not match.');
  if (await UserModel.exists({ email })) throw new HttpError(409, 'An account with this email already exists.');

  // Visitors who chose "Start REPWISE Pro" get the advertised trial once.
  const { trialDays } = await getPricingConfig();
  const trial =
    req.body?.startTrial === true && trialDays > 0
      ? {
          planTier: 'pro' as const,
          subscriptionStatus: 'trial' as const,
          proUntil: new Date(Date.now() + trialDays * 86_400_000),
          trialUsedAt: new Date(),
        }
      : {};

  let user;
  try {
    user = await UserModel.create({
      name,
      email,
      passwordHash: hashPassword(password),
      profile: { name },
      ...trial,
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, 'An account with this email already exists.');
    }
    throw err;
  }
  const referredByVideoId = await attributeSignup(text(req.body?.referredByVideoId, 80));
  if (referredByVideoId) await UserModel.updateOne({ _id: user._id }, { $set: { referredByVideoId } });

  const token = startUserSession(req, res, user);
  res.status(201).json({ user: serializeUser(user), token });
});

export const login = route(async (req, res) => {
  const email = byEmail(req);
  const password = String(req.body?.password ?? '');
  if (!email) throw new HttpError(400, 'Please enter your email address.');
  if (!password) throw new HttpError(400, 'Please enter your password.');

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  if (!user) throw new HttpError(401, 'No account found with this email address.', { field: 'email' });
  if (!verifyPassword(password, user.passwordHash)) {
    throw new HttpError(401, 'Incorrect password. Try again or use "Forgot password?".', { field: 'password' });
  }
  const token = startUserSession(req, res, user);
  const { passwordHash, ...safe } = user.toObject();
  res.json({ user: serializeUser(safe), token });
});

export const forgotPassword = route(async (req, res) => {
  const email = byEmail(req);
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (!isEmailConfigured() && !isDevelopment) {
    throw new HttpError(503, 'Password reset by email is not available yet. Please contact support.');
  }

  const generic = { sent: true, message: 'If an account matches that email, a verification code has been sent.' };
  const user = await UserModel.findOne({ email, isSample: false });
  if (!user) return void res.json(generic);

  const code = String(crypto.randomInt(100_000, 1_000_000));
  await issueToken(String(user._id), 'reset', code, 15 * MINUTE);

  if (isEmailConfigured()) {
    // Failures never change the response, so it cannot reveal which emails have accounts.
    await sendEmail(
      email,
      'Your REPWISE password reset code',
      `Your verification code is ${code}. It expires in 15 minutes. If you did not request it, ignore this email.`,
    ).catch((err) => reportIssue('email', err));
    return void res.json(generic);
  }
  // Local development only: there is no mail service, so the code is shown on screen.
  res.json({ ...generic, previewResetCode: code });
});

export const resetPassword = route(async (req, res) => {
  const email = byEmail(req);
  const code = text(req.body?.code, 12);
  const newPassword = String(req.body?.newPassword ?? '');
  const weakNew = passwordProblem(newPassword);
  if (weakNew) throw new HttpError(400, weakNew);
  if (req.body?.confirmNewPassword !== newPassword) throw new HttpError(400, 'Passwords do not match.');

  const invalid = new HttpError(400, 'Invalid or expired reset code.');
  const user = await UserModel.findOne({ email });
  if (!user) throw invalid;
  // Attempts are counted before comparing so parallel guesses cannot exceed the limit.
  const entry = await ActionTokenModel.findOneAndUpdate(
    { userId: user._id, type: 'reset', expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
  );
  if (!entry || !safeEqual(entry.codeHash, hashCode(code))) throw invalid;

  await UserModel.updateOne(
    { _id: user._id },
    // Receiving the code proves control of the mailbox when it was emailed.
    { $set: { passwordHash: hashPassword(newPassword) }, $inc: { tokenVersion: 1 } },
  );
  await ActionTokenModel.deleteOne({ _id: entry._id });
  await notify(String(user._id), {
    category: 'security',
    title: 'Your password was changed',
    body: 'If this was not you, reset your password again and contact support.',
    link: { tab: 'profile' },
    dedupeKey: `pwd:${entry._id}`,
  });
  res.json({ ok: true, message: 'Password updated. You can now sign in.' });
});

export const requestEmailVerification = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.emailVerified) return void res.json({ user });
  if (isEmailConfigured()) {
    const code = crypto.randomBytes(32).toString('hex');
    await issueToken(user.id, 'verify', code, 24 * 60 * MINUTE);
    try {
      await sendEmail(
        user.email,
        'Verify your REPWISE email',
        `Confirm your email address by opening this link (valid for 24 hours):\n${originOf(req)}/api/auth/verify-email?uid=${user.id}&token=${code}`,
      );
    } catch (err) {
      reportIssue('email', err);
      throw new HttpError(502, emailFailureMessage(err));
    }
    return void res.json({ user, sent: true });
  }
  if (!isDevelopment) {
    throw new HttpError(503, 'Email verification is not available yet.');
  }
  const updated = await UserModel.findByIdAndUpdate(user.id, { emailVerified: true }, { returnDocument: 'after' });
  res.json({ user: serializeUser(updated) });
});

export const confirmEmail = route(async (req, res) => {
  const userId = text(req.query.uid, 80);
  const entry = await ActionTokenModel.findOne({ userId, type: 'verify', expiresAt: { $gt: new Date() } });
  const ok = Boolean(entry && safeEqual(entry.codeHash, hashCode(text(req.query.token, 100))));
  if (ok) {
    await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
    await ActionTokenModel.deleteOne({ _id: entry!._id });
  }
  res.redirect(`/?verified=${ok ? '1' : '0'}`);
});

/** Trades the one-time code from the app's Google sign-in link for a normal session token. */
export const exchangeAppCode = route(async (req, res) => {
  const uid = text(req.body?.uid, 80);
  const code = text(req.body?.code, 100);
  const invalid = new HttpError(400, 'This sign-in link has expired. Please try again.');
  const entry = await ActionTokenModel.findOneAndUpdate(
    { userId: uid, type: 'app', expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
  );
  if (!entry || !safeEqual(entry.codeHash, hashCode(code))) throw invalid;
  await ActionTokenModel.deleteOne({ _id: entry._id });
  const user = await UserModel.findById(uid);
  if (!user) throw invalid;
  const token = startUserSession(req, res, user);
  res.json({ user: serializeUser(user.toObject()), token });
});

export const googleSignIn = (req: Request, res: Response) => {
  if (!isGoogleConfigured()) return res.redirect('/?auth_error=google');
  const state = crypto.randomBytes(16).toString('hex');
  setSessionCookie(req, res, OAUTH_COOKIE, state, 600);
  if (req.query.app === '1') setSessionCookie(req, res, OAUTH_APP_COOKIE, '1', 600);
  res.redirect(googleAuthUrl(`${originOf(req)}/api/auth/google/callback`, state));
};

export const googleCallback = async (req: Request, res: Response) => {
  const fromApp = parseCookies(req.headers.cookie)[OAUTH_APP_COOKIE] === '1';
  try {
    const state = text(req.query.state, 64);
    const expected = parseCookies(req.headers.cookie)[OAUTH_COOKIE];
    if (!isGoogleConfigured() || !state || state !== expected) throw new Error('OAuth state mismatch');

    const profile = await exchangeGoogleCode(
      text(req.query.code, 1000),
      `${originOf(req)}/api/auth/google/callback`,
    );
    let user = await UserModel.findOne({ $or: [{ googleId: profile.googleId }, { email: profile.email }] });
    if (!user) {
      user = await UserModel.create({
        name: profile.name,
        email: profile.email,
        googleId: profile.googleId,
        emailVerified: true,
        profile: { name: profile.name },
      });
    } else if (!user.googleId) {
      // If nobody had proven ownership of this email, drop the old password and sessions
      // so whoever created the unverified account cannot keep access.
      if (!user.emailVerified) {
        user.passwordHash = undefined;
        user.tokenVersion += 1;
      }
      user.googleId = profile.googleId;
      user.emailVerified = true;
      await user.save();
    }
    clearSessionCookie(req, res, OAUTH_COOKIE);
    if (fromApp) {
      // The app receives a short-lived one-time code, never a session token, through its own link.
      clearSessionCookie(req, res, OAUTH_APP_COOKIE);
      const code = crypto.randomBytes(24).toString('hex');
      await issueToken(String(user._id), 'app', code, 2 * MINUTE);
      return void res.redirect(`${APP_SCHEME}auth?uid=${encodeURIComponent(String(user._id))}&code=${code}`);
    }
    startUserSession(req, res, user);
    res.redirect('/');
  } catch (err) {
    console.error(err);
    if (fromApp) {
      clearSessionCookie(req, res, OAUTH_APP_COOKIE);
      return void res.redirect(`${APP_SCHEME}auth?error=google`);
    }
    res.redirect('/?auth_error=google');
  }
};

export const getCurrentUser = (req: AuthedRequest, res: Response) => {
  res.json({ user: req.authUser ?? null });
};

export const logout = (req: Request, res: Response) => {
  clearSessionCookie(req, res, USER_COOKIE_NAME);
  res.json({ ok: true });
};
