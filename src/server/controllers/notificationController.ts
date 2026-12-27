import { NOTIFICATION_CATEGORIES } from '../../types/engagement.ts';
import type { NotificationList } from '../../types/engagement.ts';
import { localParts, weekdayAbbr } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { CardioSessionModel, ChallengeModel, ChallengeParticipantModel, NotificationModel, WorkoutPlanModel, WorkoutSessionModel } from '../models/index.ts';
import { addStream, getPreferences, seedTimezone, notify, savePreferences, toAppNotification, unreadCount } from '../services/notifications.ts';
import { HttpError, route } from '../utils/http.ts';

/**
 * Reminders and notices that depend on the clock are created when the app asks for notifications
 * (on open and on each poll). Each has a date-based dedupe key, so it fires once per day or event.
 */
export async function ensureTimeBased(user: NonNullable<AuthedRequest['authUser']>): Promise<void> {
  try {
    const prefs = await getPreferences(user.id);
    const now = localParts(new Date(), prefs.timezone);
    const abbr = weekdayAbbr(now.date);
    const link = { tab: 'workouts' as const };

    const plans = await WorkoutPlanModel.find({ userId: user.id, scheduledDays: abbr }).select('title').limit(5).lean();
    if (plans.length && now.hour >= 6) {
      const names = plans.map((p) => p.title);
      await notify(user.id, { category: 'scheduled_workout', title: names.length === 1 ? `Today: ${names[0]}` : `Today: ${names.length} planned workouts`, body: names.length === 1 ? 'Planned for today in your schedule.' : names.join(', '), link, dedupeKey: `sched:${now.date}` });

      const [hh, mm] = prefs.reminderTime.split(':').map(Number);
      if (now.hour * 60 + now.minute >= hh * 60 + mm) {
        const since = new Date(Date.now() - 36 * 3_600_000);
        const [ws, cs] = await Promise.all([
          WorkoutSessionModel.find({ userId: user.id, completedAt: { $gte: since } }).select('completedAt').lean(),
          CardioSessionModel.countDocuments({ userId: user.id, date: now.date }),
        ]);
        const trainedToday = cs > 0 || ws.some((s) => localParts(s.completedAt, prefs.timezone).date === now.date);
        if (!trainedToday) await notify(user.id, { category: 'workout_reminder', title: 'You have not trained yet today', body: `${names[0]} is on your schedule. Even a short session counts.`, link, dedupeKey: `remind:${now.date}` });
      }
    }

    if (user.proUntil && (user.subscriptionStatus === 'trial' || user.subscriptionStatus === 'cancelled') && user.planTier === 'pro') {
      const daysLeft = Math.ceil((Date.parse(user.proUntil) - Date.now()) / 86_400_000);
      if (daysLeft > 0 && daysLeft <= 3) {
        const trial = user.subscriptionStatus === 'trial';
        await notify(user.id, {
          category: 'billing',
          title: trial ? 'Your Pro trial ends soon' : 'Your Pro access ends soon',
          body: `${daysLeft} day${daysLeft === 1 ? '' : 's'} left. ${trial ? 'Subscribe to keep nutrition tracking and advanced analytics.' : 'Resubscribe to keep Pro features.'}`,
          link: { tab: 'pricing' },
          dedupeKey: `${trial ? 'trial' : 'pro'}-ending:${user.proUntil.slice(0, 10)}`,
        });
      }
    }

    const mine = await ChallengeParticipantModel.find({ userId: user.id, completedAt: { $exists: false } }).select('challengeId progress').limit(50).lean();
    if (mine.length) {
      const live = await ChallengeModel.find({ _id: { $in: mine.map((m) => m.challengeId) }, endDate: { $gte: now.date } }).select('name endDate target unit').lean();
      for (const c of live) {
        const left = Math.round((Date.parse(`${c.endDate}T00:00:00Z`) - Date.parse(`${now.date}T00:00:00Z`)) / 86_400_000);
        if (left >= 0 && left <= 2) {
          const prog = mine.find((m) => m.challengeId === String(c._id))?.progress ?? 0;
          await notify(user.id, { category: 'challenge_update', title: `Ending soon: ${c.name}`, body: `${prog} of ${c.target} ${c.unit}. ${left === 0 ? 'Last day.' : `${left} day${left === 1 ? '' : 's'} left.`}`, link: { tab: 'community', section: 'challenges', id: String(c._id) }, dedupeKey: `ch-ending:${c._id}` });
        }
      }
    }
  } catch (err: any) {
    console.error('ensureTimeBased failed:', String(err?.message ?? err));
  }
}

export const listNotifications = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  await seedTimezone(user.id, req.get('x-timezone'));
  if (!req.query.before) await ensureTimeBased(user);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const q: Record<string, unknown> = { userId: user.id };
  if (typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before))) q.createdAt = { $lt: new Date(req.query.before) };
  if (req.query.unread === '1') q.readAt = { $exists: false };
  const docs = await NotificationModel.find(q).sort({ createdAt: -1 }).limit(limit + 1).lean();
  const page = docs.slice(0, limit).map(toAppNotification);
  const out: NotificationList = { notifications: page, unreadCount: await unreadCount(user.id), nextBefore: docs.length > limit ? page[page.length - 1].createdAt : null };
  res.json(out);
});

export const getUnreadCount = route(async (req: AuthedRequest, res) => {
  await seedTimezone(req.authUser!.id, req.get('x-timezone'));
  await ensureTimeBased(req.authUser!);
  res.json({ unreadCount: await unreadCount(req.authUser!.id) });
});

export const markRead = route(async (req: AuthedRequest, res) => {
  const r = await NotificationModel.updateOne({ _id: String(req.params.id), userId: req.authUser!.id, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  if (!r.matchedCount && !(await NotificationModel.exists({ _id: String(req.params.id), userId: req.authUser!.id }))) throw new HttpError(404, 'Notification not found.');
  res.json({ unreadCount: await unreadCount(req.authUser!.id) });
});

export const markAllRead = route(async (req: AuthedRequest, res) => {
  await NotificationModel.updateMany({ userId: req.authUser!.id, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  res.json({ unreadCount: 0 });
});

export const deleteNotification = route(async (req: AuthedRequest, res) => {
  const r = await NotificationModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (!r.deletedCount) throw new HttpError(404, 'Notification not found.');
  res.json({ unreadCount: await unreadCount(req.authUser!.id) });
});

export const getNotificationPrefs = route(async (req: AuthedRequest, res) => {
  res.json({ preferences: await getPreferences(req.authUser!.id), categories: NOTIFICATION_CATEGORIES });
});

export const saveNotificationPrefs = route(async (req: AuthedRequest, res) => {
  res.json({ preferences: await savePreferences(req.authUser!.id, req.body ?? {}), categories: NOTIFICATION_CATEGORIES });
});

/** Server-Sent Events for the web app (cookie auth). Mobile polls instead. */
export const streamNotifications = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`event: unread\ndata: ${JSON.stringify({ unreadCount: await unreadCount(user.id) })}\n\n`);
  const remove = addStream(user.id, res);
  const beat = setInterval(() => res.write(': ping\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(beat);
    remove();
  });
});
