import type { Response } from 'express';
import { NOTIFICATION_CATEGORIES } from '../../types/engagement.ts';
import type { AppNotification, NotificationCategory, NotificationLink, NotificationPreferences } from '../../types/engagement.ts';
import { isValidTimezone } from '../../utils/tz.ts';
import { NotificationModel, NotificationPrefModel } from '../models/index.ts';
import { reportIssue } from '../monitoring.ts';

const LOCKED = new Set<NotificationCategory>(NOTIFICATION_CATEGORIES.filter((c) => c.locked).map((c) => c.id));
const VALID = new Set<NotificationCategory>(NOTIFICATION_CATEGORIES.map((c) => c.id));

// ---------- LIVE STREAM (Server-Sent Events) ----------
const streams = new Map<string, Set<Response>>();

export function addStream(userId: string, res: Response): () => void {
  let set = streams.get(userId);
  if (!set) streams.set(userId, (set = new Set()));
  set.add(res);
  return () => {
    set!.delete(res);
    if (set!.size === 0) streams.delete(userId);
  };
}

export function publish(userId: string, event: string, data: unknown): void {
  const set = streams.get(userId);
  if (!set) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(frame);
}

// ---------- PREFERENCES ----------
export async function getPreferences(userId: string): Promise<NotificationPreferences> {
  const doc = await NotificationPrefModel.findById(userId).lean();
  return {
    disabled: ((doc?.disabled ?? []) as NotificationCategory[]).filter((c) => !LOCKED.has(c)),
    reminderTime: doc?.reminderTime ?? '17:00',
    timezone: doc?.timezone && isValidTimezone(doc.timezone) ? doc.timezone : 'UTC',
  };
}

export async function userTimezone(userId: string): Promise<string> {
  return (await getPreferences(userId)).timezone;
}

export async function savePreferences(userId: string, input: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
  const set: Record<string, unknown> = {};
  if (Array.isArray(input.disabled)) set.disabled = [...new Set(input.disabled.filter((c) => VALID.has(c) && !LOCKED.has(c)))];
  if (typeof input.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(input.reminderTime)) set.reminderTime = input.reminderTime;
  if (isValidTimezone(input.timezone)) set.timezone = input.timezone;
  if (Object.keys(set).length) await NotificationPrefModel.updateOne({ _id: userId }, { $set: set }, { upsert: true });
  return getPreferences(userId);
}

/** Remembers the device timezone the first time (or when never set) without overriding a choice. */
export async function seedTimezone(userId: string, tz: unknown): Promise<void> {
  if (!isValidTimezone(tz)) return;
  await NotificationPrefModel.updateOne({ _id: userId }, { $setOnInsert: { timezone: tz } }, { upsert: true }).catch(() => undefined);
}

// ---------- CREATING NOTIFICATIONS ----------
export const toAppNotification = (n: any): AppNotification => ({
  id: String(n._id),
  category: n.category,
  title: n.title,
  body: n.body ?? '',
  ...(n.link ? { link: n.link as NotificationLink } : {}),
  read: Boolean(n.readAt),
  createdAt: new Date(n.createdAt).toISOString(),
});

export interface NotifyInput {
  category: NotificationCategory;
  title: string;
  body?: string;
  link?: NotificationLink;
  /** Same key for the same event: the second attempt is silently dropped. */
  dedupeKey: string;
}

/**
 * Creates a notification unless the person switched that category off or it already exists.
 * Never throws: a notification problem must not fail the action that triggered it.
 */
export async function notify(userId: string, input: NotifyInput): Promise<AppNotification | null> {
  try {
    if (!LOCKED.has(input.category)) {
      const prefs = await NotificationPrefModel.findById(userId).select('disabled').lean();
      if (prefs?.disabled?.includes(input.category)) return null;
    }
    const doc = await NotificationModel.create({
      userId,
      category: input.category,
      title: input.title.slice(0, 120),
      body: (input.body ?? '').slice(0, 400),
      link: input.link,
      dedupeKey: input.dedupeKey.slice(0, 160),
    });
    const out = toAppNotification(doc);
    publish(userId, 'notification', out);
    publish(userId, 'unread', { unreadCount: await unreadCount(userId) });
    return out;
  } catch (err: any) {
    if (err?.code !== 11000) reportIssue('notification', err);
    return null;
  }
}

export const unreadCount = (userId: string): Promise<number> => NotificationModel.countDocuments({ userId, readAt: { $exists: false } });
