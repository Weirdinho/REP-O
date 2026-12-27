import crypto from 'node:crypto';
import { clearSessionCookie, safeEqual, USER_COOKIE_NAME, verifyPassword } from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { isDevelopment } from '../config.ts';
import { ActionTokenModel, UserModel } from '../models/index.ts';
import { CSV_DATASETS, buildCsv, buildUserExport, deleteAccount } from '../services/account.ts';
import type { CsvDataset } from '../services/account.ts';
import { isEmailConfigured, sendEmail } from '../services/email.ts';
import { HttpError, route, text } from '../utils/http.ts';
import { reportIssue } from '../monitoring.ts';

const hashCode = (code: string) => crypto.createHash('sha256').update(code).digest('hex');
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
    await sendEmail(user.email, 'Confirm deleting your REPWISE account', `Your confirmation code is ${code}. It expires in 15 minutes. If you did not ask to delete your account, ignore this email and consider changing how you sign in.`).catch((err) => reportIssue('email', err));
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
    if (!verifyPassword(String(req.body?.password ?? ''), doc.passwordHash)) {
      throw new HttpError(401, 'Incorrect password.', { field: 'password' });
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
  clearSessionCookie(req, res, USER_COOKIE_NAME);
  if (isEmailConfigured()) {
    await sendEmail(email, 'Your REPWISE account was deleted', 'Your REPWISE account and its training, nutrition and profile data have been deleted. Payment records are kept without your name for accounting purposes. If you did not do this, contact support.').catch((err) => console.error('[email] deletion notice failed:', err));
  }
  res.json(report);
});

/** Records the person's analytics choice so server-side events (payments) respect it. */
export const setAnalyticsConsent = route(async (req: AuthedRequest, res) => {
  const value = (req.body ?? {}).analytics;
  if (typeof value !== 'boolean') throw new HttpError(400, 'analytics must be true or false.');
  await UserModel.updateOne({ _id: req.authUser!.id }, { $set: { analyticsConsent: value } });
  res.json({ analytics: value });
});
