import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import {
  ADMIN_COOKIE_NAME,
  USER_COOKIE_NAME,
  clearSessionCookie,
  endSessions,
  keyedHash,
  readCookie,
  safeEqual,
  setSessionCookie,
  startUserSession,
} from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { isDevelopment } from '../config.ts';
import { ActionTokenModel, ContentVideoModel, PushDeviceModel, UserModel } from '../models/index.ts';
import { getPricingConfig, serializeUser } from '../repository.ts';
import { emailFailure, isEmailConfigured, sendEmail } from '../services/email.ts';
import { closeStreamsOf, notify } from '../services/notifications.ts';
import { exchangeGoogleCode, googleAuthUrl, isGoogleConfigured } from '../services/google.ts';
import { beginReset, beginResetCode, beginSignIn, clearAccountFailures, rememberNetwork } from '../services/signInGuard.ts';
import { claimTrial, giveBackTrial } from '../services/trials.ts';
import { passwordProblem } from '../../utils/password.ts';
import { HttpError, isEmail, originOf, route, text } from '../utils/http.ts';
import { logError, logSecurity } from '../utils/log.ts';
import { hashPassword, isOutdated, verifyPassword } from '../utils/password.ts';

const MINUTE = 60_000;

const hashCode = (code: string) => keyedHash('one-time-code', code);

async function issueToken(userId: string, type: 'reset' | 'verify' | 'app', code: string, ttlMs: number, challenge?: string) {
  await ActionTokenModel.updateOne(
    { userId, type },
    { $set: { codeHash: hashCode(code), attempts: 0, expiresAt: new Date(Date.now() + ttlMs), ...(challenge ? { challenge } : {}) }, ...(challenge ? {} : { $unset: { challenge: 1 } }) },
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
const OAUTH_CHALLENGE_COOKIE = 'repwise_oauth_challenge';

export const byEmail = (req: Request) => text(req.body?.email, 254).toLowerCase();

export const signup = route(async (req, res) => {
  const name = text(req.body?.name, 80);
  const email = byEmail(req);
  const password = String(req.body?.password ?? '');

  if (name.length < 2) throw new HttpError(400, 'Please enter your full name (at least 2 characters).');
  if (!isEmail(email)) throw new HttpError(400, 'Please enter a valid email address.');
  const weak = passwordProblem(password, { email, name });
  if (weak) throw new HttpError(400, weak);
  if (req.body?.confirmPassword !== password) throw new HttpError(400, 'Passwords do not match.');
  if (await UserModel.exists({ email })) throw new HttpError(409, 'An account with this email already exists.');

  // Visitors who chose "Start REPWISE Pro" get the advertised trial once.
  const { trialDays } = await getPricingConfig();
  const passwordHash = await hashPassword(password);
  const trialGiven = req.body?.startTrial === true && trialDays > 0 && (await claimTrial(email));
  const trial =
    trialGiven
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
      passwordHash,
      profile: { name },
      ...trial,
    });
  } catch (err) {
    if (trialGiven) await giveBackTrial(email);
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, 'An account with this email already exists.');
    }
    throw err;
  }
  const referredByVideoId = await attributeSignup(text(req.body?.referredByVideoId, 80));
  if (referredByVideoId) await UserModel.updateOne({ _id: user._id }, { $set: { referredByVideoId } });
  await rememberNetwork(req, user._id);

  const token = startUserSession(req, res, user);
  // Somebody who chose the trial but had one before gets an ordinary account, and is told.
  res.status(201).json({ user: serializeUser(user), token, ...(req.body?.startTrial === true && trialDays > 0 && !trialGiven ? { trialUsed: true } : {}) });
});

export const login = route(async (req, res) => {
  const email = byEmail(req);
  const password = String(req.body?.password ?? '');
  if (!email) throw new HttpError(400, 'Please enter your email address.');
  if (!password) throw new HttpError(400, 'Please enter your password.');

  const user = await UserModel.findOne({ email }).select('+passwordHash +knownNetworks');
  const attempt = await beginSignIn(req, email, user?.knownNetworks);
  // The same answer, after the same work, whether the address is unknown or the password is wrong: the form does not tell who has an account.
  if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
    logSecurity('sign-in-failed', req, { account: user ? String(user._id) : undefined });
    throw new HttpError(401, 'Email or password is incorrect. Check both, or use "Forgot password?".', { field: 'password' });
  }
  await attempt.passed();
  await rememberNetwork(req, user._id, user.knownNetworks);
  if (isOutdated(user.passwordHash)) {
    // Only if it is still the same one: a password changed a moment ago must win.
    await UserModel.updateOne({ _id: user._id, passwordHash: user.passwordHash }, { $set: { passwordHash: await hashPassword(password) } });
  }
  const token = startUserSession(req, res, user);
  res.json({ user: serializeUser(user), token });
});

export const forgotPassword = route(async (req, res) => {
  const email = byEmail(req);
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (!isEmailConfigured() && !isDevelopment) {
    throw new HttpError(503, 'Password reset by email is not available yet. Please contact support.');
  }

  const generic = { sent: true, message: 'If an account matches that email, a verification code has been sent.' };
  const user = await UserModel.findOne({ email, isSample: false }).select('+knownNetworks');
  await beginResetCode(req, email, user?.knownNetworks);
  logSecurity('reset-requested', req, { account: user ? String(user._id) : undefined });
  if (!user) return void res.json(generic);

  const code = String(crypto.randomInt(100_000, 1_000_000));
  await issueToken(String(user._id), 'reset', code, 15 * MINUTE);

  if (isEmailConfigured()) {
    // Answered before the email is sent, and failures are only logged: neither the time nor the answer shows which addresses have accounts.
    res.json(generic);
    await sendEmail(
      email,
      'Your REPWISE password reset code',
      `Your verification code is ${code}. It expires in 15 minutes. If you did not request it, ignore this email.`,
    ).catch((err) => logError(err, req));
    return;
  }
  // Local development only: there is no mail service, so the code is shown on screen.
  res.json({ ...generic, previewResetCode: code });
});

export const resetPassword = route(async (req, res) => {
  const email = byEmail(req);
  const code = text(req.body?.code, 12);
  const newPassword = String(req.body?.newPassword ?? '');
  const weakNew = passwordProblem(newPassword, { email });
  if (weakNew) throw new HttpError(400, weakNew);
  if (req.body?.confirmNewPassword !== newPassword) throw new HttpError(400, 'Passwords do not match.');

  const invalid = new HttpError(400, 'Invalid or expired reset code.');
  const attempt = await beginReset(req);
  const user = await UserModel.findOne({ email });
  if (!user) throw invalid;
  // Attempts are counted before comparing so parallel guesses cannot exceed the limit.
  const entry = await ActionTokenModel.findOneAndUpdate(
    { userId: user._id, type: 'reset', expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
  );
  if (!entry || !safeEqual(entry.codeHash, hashCode(code))) {
    logSecurity('reset-failed', req, { account: String(user._id) });
    throw invalid;
  }
  // Used up first: the same code sent twice at once changes the password once.
  if (!(await ActionTokenModel.deleteOne({ _id: entry._id, codeHash: entry.codeHash })).deletedCount) throw invalid;
  // Every session ends, and so do notifications on phones that were signed in.
  await UserModel.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword) }, $inc: { tokenVersion: 1 } });
  await Promise.all([PushDeviceModel.deleteMany({ userId: user._id }), attempt.passed(), clearAccountFailures(email), rememberNetwork(req, user._id)]);
  closeStreamsOf(String(user._id));
  logSecurity('password-changed', req, { account: String(user._id), how: 'reset' });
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
      throw emailFailure(err, req);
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
  // Another app on the phone could claim the repwise:// link and receive the code. It does not have the secret that the app kept to itself.
  if (entry.challenge && !safeEqual(entry.challenge, crypto.createHash('sha256').update(text(req.body?.verifier, 200)).digest('base64url'))) throw invalid;
  if (!(await ActionTokenModel.deleteOne({ _id: entry._id, codeHash: entry.codeHash })).deletedCount) throw invalid;
  const user = await UserModel.findById(uid);
  if (!user) throw invalid;
  await rememberNetwork(req, user._id);
  const token = startUserSession(req, res, user);
  res.json({ user: serializeUser(user.toObject()), token });
});

export const googleSignIn = (req: Request, res: Response) => {
  if (!isGoogleConfigured()) return res.redirect('/?auth_error=google');
  const state = crypto.randomBytes(16).toString('hex');
  setSessionCookie(req, res, OAUTH_COOKIE, state, 600);
  if (req.query.app === '1') setSessionCookie(req, res, OAUTH_APP_COOKIE, '1', 600);
  else clearSessionCookie(req, res, OAUTH_APP_COOKIE);
  const challenge = text(req.query.challenge, 60);
  if (req.query.app === '1' && /^[\w-]{43}$/.test(challenge)) setSessionCookie(req, res, OAUTH_CHALLENGE_COOKIE, challenge, 600);
  else clearSessionCookie(req, res, OAUTH_CHALLENGE_COOKIE);
  res.redirect(googleAuthUrl(`${originOf(req)}/api/auth/google/callback`, state));
};

export const googleCallback = async (req: Request, res: Response) => {
  const fromApp = readCookie(req, OAUTH_APP_COOKIE) === '1';
  try {
    const state = text(req.query.state, 64);
    const expected = readCookie(req, OAUTH_COOKIE);
    if (!isGoogleConfigured() || !state || !expected || !safeEqual(state, expected)) throw new Error('OAuth state mismatch');

    const profile = await exchangeGoogleCode(
      text(req.query.code, 1000),
      `${originOf(req)}/api/auth/google/callback`,
    );
    // The Google account decides; the email address only links an account that has none yet. (An address can move to another Google account.)
    let user = (await UserModel.findOne({ googleId: profile.googleId })) ?? (await UserModel.findOne({ email: profile.email }));
    if (user?.googleId && user.googleId !== profile.googleId) throw new Error('This email belongs to an account that is linked to another Google account');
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
        await PushDeviceModel.deleteMany({ userId: user._id });
      }
      user.googleId = profile.googleId;
      user.emailVerified = true;
      await user.save();
    }
    clearSessionCookie(req, res, OAUTH_COOKIE);
    await rememberNetwork(req, user._id);
    if (fromApp) {
      // The app receives a short-lived one-time code, never a session token, through its own link.
      const challenge = readCookie(req, OAUTH_CHALLENGE_COOKIE) ?? undefined;
      clearSessionCookie(req, res, OAUTH_APP_COOKIE);
      clearSessionCookie(req, res, OAUTH_CHALLENGE_COOKIE);
      const code = crypto.randomBytes(24).toString('hex');
      await issueToken(String(user._id), 'app', code, 2 * MINUTE, challenge);
      return void res.redirect(`${APP_SCHEME}auth?uid=${encodeURIComponent(String(user._id))}&code=${code}`);
    }
    startUserSession(req, res, user);
    res.redirect('/');
  } catch (err) {
    logError(err, req);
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

/** Ends the session on the server too, and the administrator session that belongs to it. */
export const logout = route(async (req: Request, res: Response) => {
  for (const id of await endSessions(req, USER_COOKIE_NAME)) closeStreamsOf(id); // their other devices connect again by themselves
  await endSessions(req, ADMIN_COOKIE_NAME);
  clearSessionCookie(req, res, USER_COOKIE_NAME);
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
});
