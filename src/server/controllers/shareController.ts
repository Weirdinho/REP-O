import { KG_PER_LB, normalizeUnits, weightIn, type WeightUnit } from '../../utils/units.ts';
import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { config } from '../config.ts';
import type { AuthedRequest } from '../auth.ts';
import { ShareLinkModel, UserModel, WorkoutSessionModel } from '../models/index.ts';
import { HttpError, route } from '../utils/http.ts';

export const SHARE_DAYS = 30;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const publicUrl = (token: string) => `${config.appUrl.replace(/\/+$/, '')}/api/share/workout/${token}`;

async function ownSession(req: AuthedRequest) {
  const s: any = await WorkoutSessionModel.findOne({ _id: String(req.params.id), userId: req.authUser!.id }).select('_id').lean();
  if (!s) throw new HttpError(404, 'Workout not found.');
}

/** POST /workouts/:id/share { showName? }: creates (or replaces) the link. The URL is only ever shown here. */
export const createShare = route(async (req: AuthedRequest, res) => {
  await ownSession(req);
  const token = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + SHARE_DAYS * 86_400_000);
  await ShareLinkModel.findOneAndUpdate(
    { userId: req.authUser!.id, sessionId: req.params.id },
    { $set: { tokenHash: hash(token), showName: req.body?.showName === true, expiresAt } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  res.status(201).json({ url: publicUrl(token), path: `/api/share/workout/${token}`, expiresAt: expiresAt.toISOString(), showName: req.body?.showName === true });
});

export const getShare = route(async (req: AuthedRequest, res) => {
  await ownSession(req);
  const link: any = await ShareLinkModel.findOne({ userId: req.authUser!.id, sessionId: req.params.id }).lean();
  res.json({ shared: Boolean(link), expiresAt: link?.expiresAt ?? null, showName: link?.showName ?? false });
});

export const revokeShare = route(async (req: AuthedRequest, res) => {
  await ShareLinkModel.deleteOne({ userId: req.authUser!.id, sessionId: req.params.id });
  res.status(204).end();
});

const load = (n: number, unit: WeightUnit) => (unit === 'lb' ? `${weightIn(n, 'lb')} lb` : `${Number.isInteger(n) ? n : n.toFixed(1)} kg`);

/** Public page. Shows the workout only: no notes, feedback, body data, email or account id. The name is shown only if the owner chose that. */
export const viewShared = async (req: Request, res: Response): Promise<void> => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
  const token = String(req.params.token ?? '');
  const link: any = token.length >= 20 && token.length <= 64 ? await ShareLinkModel.findOne({ tokenHash: hash(token) }).lean() : null;
  const session: any = link && link.expiresAt > new Date() ? await WorkoutSessionModel.findOne({ _id: link.sessionId, userId: link.userId }).lean() : null;
  if (!session) {
    res.status(404).type('html').send(shell('Link not available', '<h1>This link is not available.</h1><p>It may have expired or been turned off by its owner.</p>'));
    return;
  }
  let who = '';
  const owner: any = await UserModel.findById(link.userId).select('name profile.units').lean();
  const unit = normalizeUnits(owner?.profile?.units).weight;
  if (link.showName) {
    const u = owner;
    who = esc(String(u?.name ?? '').split(' ')[0]);
  }
  const rows = (session.exercises ?? []).map((ex: any) => {
    const sets = (ex.sets ?? []).filter((s: any) => s.completed !== false && s.reps > 0).map((s: any) => `${s.weightKg > 0 ? `${load(s.weightKg, unit)} × ` : ''}${s.reps}`);
    return `<li><strong>${esc(ex.exerciseName)}</strong><br><span>${esc(sets.join(' · ') || 'No completed sets')}</span></li>`;
  }).join('');
  const mins = Math.max(1, Math.round((session.durationSec ?? 0) / 60));
  res.type('html').send(shell(`${session.title} workout`, `<h1>${esc(session.title)}</h1><p class="m">${who ? `${who} · ` : ''}${esc(new Date(session.completedAt).toISOString().slice(0, 10))}</p><p class="s"><b>${mins}</b> min · <b>${esc(session.totalSets)}</b> sets · <b>${esc(Math.round((session.totalVolumeKg ?? 0) / (unit === 'lb' ? KG_PER_LB : 1)).toLocaleString('en-US'))}</b> ${unit} total</p><ul>${rows}</ul><p class="m">Shared from REPWISE. Logged by the person who shared it.</p>`));
};

function shell(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · REPWISE</title><style>body{margin:0;background:#0B0D0C;color:#F4F6F2;font:16px/1.5 system-ui,sans-serif;padding:24px}main{max-width:520px;margin:0 auto}h1{font-size:24px;margin:0 0 4px}.m{color:#929B94;font-size:14px}.s b{color:#B7F36B}ul{list-style:none;padding:0}li{padding:10px 0;border-top:1px solid #ffffff22}li span{color:#C9D0CA;font-size:14px}</style></head><body><main>${body}</main></body></html>`;
}
