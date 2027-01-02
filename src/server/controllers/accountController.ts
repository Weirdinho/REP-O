import crypto from 'node:crypto';
import { ADMIN_COOKIE_NAME, clearSessionCookie, keyedHash, safeEqual, startUserSession, USER_COOKIE_NAME } from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { isDevelopment } from '../config.ts';
import { ActionTokenModel, PushDeviceModel, UserModel } from '../models/index.ts';
import { CSV_DATASETS, buildCsv, buildUserExport, deleteAccount } from '../services/account.ts';
import type { CsvDataset } from '../services/account.ts';
import { isEmailConfigured, sendEmail } from '../services/email.ts';
import { closeStreamsOf, notify } from '../services/notifications.ts';
import { passwordProblem } from '../../utils/password.ts';
import { HttpError, route, text } from '../utils/http.ts';
import { logError, logSecurity } from '../utils/log.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';

const hashCode = (code: string) => keyedHash('one-time-code', code);
const stamp = () => new Date().toISOString().slice(0, 10);

function download(res: any, filename: string, type: string, body: string) {
  res.setHeader('Content-Type', `${type}; charset=utf-8`);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(body);
}

/** GET /api/account/export?format=json|csv&dataset=workouts|nutrition|measurements|cardio */
export const exportData = route(async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const format = text(req.query.format, 8) || 'json';
  if (format === 'json') {
    const data = await buildUserExport(userId);
    return download(res, `repwise-export-${stamp()}.json`, 'application/json', JSON.stringify(data, null, 2));
  }
  if (format === 'csv') {
    const dataset = text(req.query.dataset, 20) as CsvDataset;
    if (!CSV_DATASETS.includes(dataset)) throw new HttpError(400, `Choose a dataset: ${CSV_DATASETS.join(', ')}.`);
    return download(res, `repwise-${dataset}-${stamp()}.csv`, 'text/csv', await buildCsv(userId, dataset));
  }
  throw new HttpError(400, 'Format must be json or csv.');
});

export const getSecurity = route(async (req: AuthedRequest, res) => {
  const doc = await UserModel.findById(req.authUser!.id).select('+passwordHash');
  res.json({ hasPassword: Boolean(doc?.passwordHash), google: Boolean(doc?.googleId), emailVerified: Boolean(doc?.emailVerified) });
});

/** Ends every session, then starts a new one for this device. Phones other than this one also stop receiving notifications. */
async function keepOnlyThisSession(req: AuthedRequest, res: any, set: Record<string, unknown> = {}): Promise<string> {
  const id = req.authUser!.id;
  const doc = await UserModel.findByIdAndUpdate(id, { ...(Object.keys(set).length ? { $set: set } : {}), $inc: { tokenVersion: 1 } }, { returnDocument: 'after' });
  await PushDeviceModel.deleteMany({ userId: id, token: { $ne: text(req.body?.pushToken, 300) } });
  closeStreamsOf(id);
  logSecurity('sessions-ended', req, { account: id });
  return startUserSession(req, res, doc!);
}

export const changePassword = route(async (req: AuthedRequest, res) => {
  const doc = await UserModel.findById(req.authUser!.id).select('+passwordHash');
  if (!doc?.passwordHash) throw new HttpError(400, 'This account signs in with Google. To add a password, sign out and use "Forgot password?".');
  if (!(await verifyPassword(String(req.body?.currentPassword ?? ''), doc.passwordHash))) throw new HttpError(400, 'Your current password is not correct.', { field: 'currentPassword' });
  const next = String(req.body?.newPassword ?? '');
  const weak = passwordProblem(next, { email: doc.email, name: doc.name });
  if (weak) throw new HttpError(400, weak, { field: 'newPassword' });
  if (await verifyPassword(next, doc.passwordHash)) throw new HttpError(400, 'Choose a password that is different from the current one.', { field: 'newPassword' });
  if (req.body?.confirmNewPassword !== next) throw new HttpError(400, 'Passwords do not match.', { field: 'confirmNewPassword' });
  const token = await keepOnlyThisSession(req, res, { passwordHash: await hashPassword(next) });
  logSecurity('password-changed', req, { account: req.authUser!.id, how: 'settings' });
  await notify(req.authUser!.id, {
    category: 'security', title: 'Your password was changed', body: 'Other devices were signed out. If this was not you, reset your password and contact support.',
    link: { tab: 'profile' }, dedupeKey: `pwd-change:${Date.now()}`,
  });
  res.json({ ok: true, token });
});

export const signOutOthers = route(async (req: AuthedRequest, res) => {
  res.json({ ok: true, token: await keepOnlyThisSession(req, res) });
});

/** How this person can prove who they are before deletion. */
export const deletionInfo = route(async (req: AuthedRequest, res) => {
  const doc = await UserModel.findById(req.authUser!.id).select('+passwordHash');
  res.json({ method: doc?.passwordHash ? 'password' : 'email_code' });
});

/** Sends a one-time code to the account email, for accounts without a password (Google sign-in). */
export const requestDeletionCode = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const doc = await UserModel.findById(user.id).select('+passwordHash');
  if (doc?.passwordHash) throw new HttpError(400, 'This account confirms deletion with its password.');
  if (!isEmailConfigured() && !isDevelopment) {
    throw new HttpError(503, 'Email confirmation is not available right now. Please contact support to delete your account.');
  }
  const code = String(crypto.randomInt(100_000, 1_000_000));
  await ActionTokenModel.updateOne(
    { userId: user.id, type: 'delete' },
    { $set: { codeHash: hashCode(code), attempts: 0, expiresAt: new Date(Date.now() + 15 * 60_000) } },
    { upsert: true },
  );
  if (isEmailConfigured()) {
    await sendEmail(user.email, 'Confirm deleting your REPWISE account', `Your confirmation code is ${code}. It expires in 15 minutes. If you did not ask to delete your account, ignore this email and consider changing how you sign in.`).catch((err) => logError(err, req));
    return void res.json({ sent: true });
  }
  res.json({ sent: true, previewCode: code }); // development only: no mail service
});

/** POST /api/account/delete { confirm: "DELETE", password | code } */
export const removeAccount = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (text(req.body?.confirm, 10) !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.', { field: 'confirm' });
  const doc = await UserModel.findById(user.id).select('+passwordHash');
  if (!doc) throw new HttpError(401, 'Session expired or invalid.');

  if (doc.passwordHash) {
    if (!(await verifyPassword(String(req.body?.password ?? ''), doc.passwordHash))) {
      throw new HttpError(400, 'Incorrect password.', { field: 'password' }); // not 401: that means the session is over, and the phone app would sign out
    }
  } else {
    const code = text(req.body?.code, 12);
    // Attempts are counted before comparing so parallel guesses cannot exceed the limit.
    const entry = await ActionTokenModel.findOneAndUpdate(
      { userId: user.id, type: 'delete', expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
    );
    if (!entry || !safeEqual(entry.codeHash, hashCode(code))) {
      throw new HttpError(400, 'Invalid or expired confirmation code.', { field: 'code' });
    }
  }

  const email = user.email;
  const report = await deleteAccount(user.id);
  closeStreamsOf(user.id);
  clearSessionCookie(req, res, USER_COOKIE_NAME);
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
  if (isEmailConfigured()) {
    await sendEmail(email, 'Your REPWISE account was deleted', 'Your REPWISE account and its training, nutrition and profile data have been deleted. Payment records are kept without your name for accounting purposes. If you did not do this, contact support.').catch((err) => logError(err, req));
  }
  res.json(report);
});
