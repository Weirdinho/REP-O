/**
 * Push delivery through the Expo push service.
 *
 * Flow: notify() creates the in-app notification (always) and then calls deliverPush(). pushPolicy decides
 * whether this person gets a push now, later (quiet hours) or never (switched off, capped, no device).
 * Every decision is written to PushDelivery, which is also the history shown in settings and the source
 * of the daily and weekly caps. Invalid tokens are disabled when the service says so.
 *
 * Needs no credentials for Expo's standard service; EXPO_ACCESS_TOKEN is used if the project turned on
 * "enhanced push security". Without a real device token nothing is sent.
 */
import { config } from '../config.ts';
import { DEFAULT_PUSH_LIMITS, decidePush, isTransactional, nextQuietEnd } from '../../utils/pushPolicy.ts';
import type { AppNotification, NotificationCategory } from '../../types/engagement.ts';
import { PushDeliveryModel, PushDeviceModel } from '../models/index.ts';
import { getPreferences } from './notifications.ts';

const EXPO_URL = 'https://exp.host/--/api/v2/push';
export const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,}\]$/;

/** Categories that are pushed. Confirmations of something the person just did (workout saved, PR, badge) stay in-app only. */
export const PUSHED_CATEGORIES: ReadonlySet<NotificationCategory> = new Set<NotificationCategory>([
  'workout_reminder', 'scheduled_workout', 'milestone', 'challenge_invite', 'challenge_update', 'challenge_complete', 'leaderboard', 'winback', 'weekly_review', 'billing', 'security',
]);

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
/** Tests replace the network call. */
export const setPushFetch = (f: Fetch | null) => void (fetchImpl = f ?? ((...a) => fetch(...a)));

// ---------- Devices ----------
export async function registerDevice(userId: string, token: unknown, platform: unknown): Promise<void> {
  if (typeof token !== 'string' || !EXPO_TOKEN_RE.test(token)) throw new Error('invalid_token');
  if (platform !== 'ios' && platform !== 'android') throw new Error('invalid_platform');
  // A token belongs to whoever is signed in on the phone now. Re-registering moves it, so a previous account never gets this phone's pushes.
  await PushDeviceModel.updateOne(
    { token },
    { $set: { userId, platform, lastSeenAt: new Date() }, $unset: { disabledAt: 1, disabledReason: 1 }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
}

export async function unregisterDevice(userId: string, token: unknown): Promise<void> {
  if (typeof token !== 'string') return;
  await PushDeviceModel.deleteOne({ token, userId });
}

export const activeDevices = (userId: string) => PushDeviceModel.find({ userId, disabledAt: { $exists: false } }).lean();

// ---------- Decision + delivery ----------
async function sentTimes(userId: string, since: Date): Promise<Date[]> {
  const rows = await PushDeliveryModel.find({ userId, status: { $in: ['sent', 'sending'] }, sentAt: { $gte: since } }).select('sentAt category').lean();
  // Transactional messages do not use up the allowance for everything else.
  return rows.filter((r) => !isTransactional(r.category as NotificationCategory)).map((r) => r.sentAt as Date);
}

function pushBody(n: Pick<AppNotification, 'title' | 'body'>) {
  return { title: n.title.slice(0, 80), body: n.body.slice(0, 180) };
}

interface Ticket { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } }

async function callExpo(path: string, payload: unknown): Promise<any> {
  const res = await fetchImpl(`${EXPO_URL}/${path}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(config.expoAccessToken ? { Authorization: `Bearer ${config.expoAccessToken}` } : {}) },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Expo push service returned ${res.status}`);
  return res.json();
}

/** Sends one notification to every active device. Returns what happened. */
async function transmit(userId: string, n: Pick<AppNotification, 'id' | 'title' | 'body' | 'link' | 'category'>): Promise<{ ok: boolean; tickets: Array<{ deviceId: string; ticketId: string }>; reason?: string }> {
  const devices = await activeDevices(userId);
  if (!devices.length) return { ok: false, tickets: [], reason: 'no_device' };
  const messages = devices.map((d) => ({
    to: d.token,
    ...pushBody(n),
    sound: 'default',
    channelId: 'default',
    priority: 'normal',
    data: { notificationId: n.id, link: n.link ?? null, category: n.category },
  }));
  let tickets: Ticket[];
  try {
    tickets = ((await callExpo('send', messages)) as { data?: Ticket[] }).data ?? [];
  } catch (err) {
    console.error('[push] send failed:', String((err as Error)?.message ?? err));
    return { ok: false, tickets: [], reason: 'service_error' };
  }
  const kept: Array<{ deviceId: string; ticketId: string }> = [];
  let anyOk = false;
  for (let i = 0; i < devices.length; i++) {
    const t = tickets[i];
    if (t?.status === 'ok' && t.id) {
      anyOk = true;
      kept.push({ deviceId: String(devices[i]._id), ticketId: t.id });
    } else if (t?.details?.error === 'DeviceNotRegistered') {
      await PushDeviceModel.updateOne({ _id: devices[i]._id }, { $set: { disabledAt: new Date(), disabledReason: 'DeviceNotRegistered' } });
    }
  }
  return { ok: anyOk, tickets: kept, reason: anyOk ? undefined : 'rejected' };
}

/**
 * Decides and (maybe) sends. Never throws. One PushDelivery row per notification (unique), so retries and
 * two server instances cannot send the same notification twice.
 */
export async function deliverPush(userId: string, n: AppNotification, now = new Date()): Promise<void> {
  try {
    if (!PUSHED_CATEGORIES.has(n.category)) return;
    const prefs = await getPreferences(userId);
    const devices = await activeDevices(userId);
    const decision = decidePush({
      category: n.category,
      now,
      tz: prefs.timezone,
      pushEnabled: prefs.pushEnabled,
      categoryDisabled: prefs.disabled.includes(n.category),
      hasDevice: devices.length > 0,
      quiet: prefs.quietHours,
      sentAt: await sentTimes(userId, new Date(now.getTime() - 8 * 86_400_000)),
      limits: DEFAULT_PUSH_LIMITS,
    });
    const base = { userId, notificationId: n.id, category: n.category, title: n.title.slice(0, 120), createdAt: now };
    if (decision.action === 'skip') {
      // "No device" is the normal state for web-only people; it is not worth a history row.
      if (decision.reason === 'no_device' || decision.reason === 'push_off' || decision.reason === 'category_off') return;
      await PushDeliveryModel.create({ ...base, status: 'skipped', reason: decision.reason });
      return;
    }
    if (decision.action === 'defer') {
      await PushDeliveryModel.create({ ...base, status: 'deferred', reason: decision.reason, sendAfter: nextQuietEnd(now, prefs.timezone, prefs.quietHours.end) });
      return;
    }
    await PushDeliveryModel.create({ ...base, status: 'sending', sentAt: now });
    await finish(n, userId, now);
  } catch (err: any) {
    if (err?.code !== 11000) console.error('[push] deliver failed:', String(err?.message ?? err));
  }
}

async function finish(n: Pick<AppNotification, 'id' | 'title' | 'body' | 'link' | 'category'>, userId: string, at: Date) {
  const r = await transmit(userId, n);
  await PushDeliveryModel.updateOne(
    { notificationId: n.id },
    r.ok ? { $set: { status: 'sent', sentAt: at, tickets: r.tickets } } : { $set: { status: 'failed', reason: r.reason ?? 'unknown' }, $unset: { sentAt: 1 } },
  );
}

/** Sends deferred pushes whose quiet hours have ended, if they are still relevant. Safe to run on several servers. */
export async function releaseDeferred(now = new Date(), limit = 200): Promise<number> {
  const due = await PushDeliveryModel.find({ status: 'deferred', sendAfter: { $lte: now } }).sort({ sendAfter: 1 }).limit(limit).lean();
  let sent = 0;
  const { NotificationModel } = await import('../models/index.ts');
  for (const d of due) {
    // Claim: only one worker flips deferred -> sending.
    const claimed = await PushDeliveryModel.findOneAndUpdate({ _id: d._id, status: 'deferred' }, { $set: { status: 'sending' } });
    if (!claimed) continue;
    const notif: any = await NotificationModel.findById(d.notificationId).lean();
    const prefs = await getPreferences(d.userId);
    const stale = !notif || notif.readAt || now.getTime() - new Date(d.createdAt).getTime() > 24 * 3_600_000;
    if (stale || !prefs.pushEnabled || prefs.disabled.includes(d.category as NotificationCategory)) {
      await PushDeliveryModel.updateOne({ _id: d._id }, { $set: { status: 'skipped', reason: stale ? 'no_longer_relevant' : 'turned_off' } });
      continue;
    }
    // Caps still apply: another push may have gone out while this one waited.
    const recent = await sentTimes(d.userId, new Date(now.getTime() - 8 * 86_400_000));
    const verdict = decidePush({ category: d.category as NotificationCategory, now, tz: prefs.timezone, pushEnabled: true, categoryDisabled: false, hasDevice: true, quiet: { enabled: false, start: '00:00', end: '00:00' }, sentAt: recent });
    if (verdict.action !== 'send') {
      await PushDeliveryModel.updateOne({ _id: d._id }, { $set: { status: 'skipped', reason: (verdict as any).reason ?? 'capped' } });
      continue;
    }
    await finish({ id: d.notificationId, title: notif.title, body: notif.body ?? '', link: notif.link, category: d.category as NotificationCategory }, d.userId, now);
    sent += 1;
  }
  return sent;
}

/** Checks delivery receipts for pushes sent 15 minutes to 24 hours ago and disables tokens the phone vendor rejected. */
export async function processReceipts(now = new Date(), limit = 100): Promise<number> {
  const rows = await PushDeliveryModel.find({
    status: 'sent', receiptCheckedAt: { $exists: false },
    sentAt: { $lte: new Date(now.getTime() - 15 * 60_000), $gte: new Date(now.getTime() - 24 * 3_600_000) },
  }).limit(limit).lean();
  if (!rows.length) return 0;
  const byTicket = new Map<string, { deviceId: string; deliveryId: string }>();
  for (const r of rows) for (const t of r.tickets ?? []) byTicket.set(t.ticketId as string, { deviceId: t.deviceId as string, deliveryId: String(r._id) });
  let receipts: Record<string, { status: string; details?: { error?: string } }> = {};
  try {
    receipts = ((await callExpo('getReceipts', { ids: [...byTicket.keys()] })) as { data?: typeof receipts }).data ?? {};
  } catch (err) {
    console.error('[push] receipts failed:', String((err as Error)?.message ?? err));
    return 0;
  }
  for (const [ticketId, rec] of Object.entries(receipts)) {
    if (rec.status === 'error' && rec.details?.error === 'DeviceNotRegistered') {
      const t = byTicket.get(ticketId);
      if (t) await PushDeviceModel.updateOne({ _id: t.deviceId }, { $set: { disabledAt: now, disabledReason: 'DeviceNotRegistered' } });
    }
  }
  await PushDeliveryModel.updateMany({ _id: { $in: rows.map((r) => r._id) } }, { $set: { receiptCheckedAt: now } });
  return rows.length;
}
