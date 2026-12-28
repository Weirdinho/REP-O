/**
 * Scheduled challenge notices. Deliberately sparse: at most one "new challenges" note a week, one note per seasonal event,
 * and one "ending soon" note per challenge a person actually joined and has made progress on. Everything uses dedupe keys,
 * so a restart or a second worker cannot send twice, and pushes still respect quiet hours and each person's category switches.
 */
import { SEASONAL_EVENTS } from '../../data/seasonalEvents.ts';
import { challengeFraction } from '../../utils/engagement.ts';
import { addDays, dayDiff, localParts, weekStartYmd } from '../../utils/tz.ts';
import { ChallengeModel, ChallengeParticipantModel, UserModel } from '../models/index.ts';
import { getPreferences, notify } from './notifications.ts';

const RECENT_MS = 21 * 86_400_000;

export async function runChallengeNotices(now = new Date(), limit = 500): Promise<{ weekly: number; events: number; ending: number }> {
  const out = { weekly: 0, events: 0, ending: 0 };
  const users: any[] = await UserModel.find({ lastSeenAt: { $gte: new Date(now.getTime() - RECENT_MS) }, isSample: { $ne: true } }).select('_id').limit(limit).lean();
  for (const u of users) {
    const userId = String(u._id);
    const prefs = await getPreferences(userId);
    const local = localParts(now, prefs.timezone);
    if (local.hour < 9 || local.hour >= 20) continue; // daytime only
    const today = local.date;
    const weekStart = weekStartYmd(today);

    // A new week opened: tell people once, on the first scheduler pass of the week (their local Monday to Wednesday).
    if (dayDiff(weekStart, today) <= 2) {
      const n = await notify(userId, { category: 'challenge_new', title: 'New weekly challenges are open', body: 'Pick one that fits your week. Beginner, intermediate and advanced options are ready.', link: { tab: 'community', section: 'challenges' }, dedupeKey: `new-week:${weekStart}` });
      if (n) out.weekly += 1;
    }

    // A limited-time event opens within a week.
    for (const e of SEASONAL_EVENTS) {
      if (e.end < today || e.start > addDays(today, 7)) continue;
      const running = e.start <= today;
      const n = await notify(userId, {
        category: 'challenge_new',
        title: running ? `${e.name} is on` : `${e.name} starts ${e.start}`,
        body: `A limited-time challenge with a limited-edition badge. Runs ${e.start} to ${e.end}.`,
        link: { tab: 'community', section: 'challenges' },
        dedupeKey: `event-soon:${e.id}`,
      });
      if (n) out.events += 1;
    }

    // Ending soon, only for challenges the person joined and has started on.
    const parts: any[] = await ChallengeParticipantModel.find({ userId, completedAt: { $exists: false }, endingNotified: { $ne: true } }).limit(100).lean();
    if (!parts.length) continue;
    const chs = new Map((await ChallengeModel.find({ _id: { $in: parts.map((p) => p.challengeId) }, period: { $in: ['week', 'month', 'event'] }, endDate: { $in: [today, addDays(today, 1)] }, startDate: { $lte: today } }).lean()).map((c: any) => [String(c._id), c]));
    for (const p of parts) {
      const c: any = chs.get(p.challengeId);
      if (!c) continue;
      const fraction = challengeFraction(p.progress, c.target);
      if (fraction < (c.period === 'week' ? 0.5 : 0.3)) continue; // no nagging for challenges they never really started
      const left = dayDiff(today, c.endDate) + 1;
      const sent = await notify(userId, {
        category: 'challenge_update',
        title: `Ending soon: ${c.name}`,
        body: `${left === 1 ? 'Last day' : `${left} days left`}. You are at ${p.progress} of ${c.target} ${c.unit}. No pressure if rest is the right call today.`,
        link: { tab: 'community', section: 'challenges', id: String(c._id) },
        dedupeKey: `ch-end:${c._id}`,
      });
      await ChallengeParticipantModel.updateOne({ _id: p._id }, { $set: { endingNotified: true } });
      if (sent) out.ending += 1;
    }
  }
  return out;
}
