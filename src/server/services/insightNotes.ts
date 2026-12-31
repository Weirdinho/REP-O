/** Sends at most one training note a week (see utils/insightNotes). The full analysis runs once per person per day, during the day, and only while none was sent. */
import type { User } from '../../types/repwise.ts';
import type { NotificationPreferences } from '../../types/engagement.ts';
import { isActive } from '../../utils/consistency.ts';
import { pickInsightNote } from '../../utils/insightNotes.ts';
import { addDays, dayDiff, localParts, weekStartYmd } from '../../utils/tz.ts';
import { NotificationModel } from '../models/index.ts';
import { activityRows } from './activity.ts';
import { notify } from './notifications.ts';
import { computeTrainingInsights } from './trainingInsights.ts';

const checked = new Map<string, string>();
const OFFABLE = ['consistency', 'coach_tip', 'schedule_update'] as const;

export async function maybeInsightNote(user: User, prefs: Pick<NotificationPreferences, 'timezone' | 'disabled'>, now = new Date()): Promise<boolean> {
  const { date: today, hour } = localParts(now, prefs.timezone);
  if (hour < 10 || hour >= 19 || dayDiff(weekStartYmd(today), today) > 5) return false;
  if (OFFABLE.every((c) => prefs.disabled.includes(c)) || checked.get(user.id) === today) return false;
  if (checked.size > 20_000) checked.clear();
  checked.set(user.id, today);
  if (await NotificationModel.exists({ userId: user.id, dedupeKey: `week-note:${weekStartYmd(today)}` })) return false;
  const activeDays = (await activityRows(user.id, prefs.timezone)).filter(isActive).map((r) => r.date);
  if (activeDays.filter((d) => d > addDays(today, -28)).length < 3) return false; // saves the analysis for people it can never apply to
  const isPro = user.planTier === 'pro';
  const i = await computeTrainingInsights(user, isPro);
  const note = pickInsightNote({ today, isPro, off: prefs.disabled, lifts: i.lifts, schedule: i.schedule, activeDays, target: user.profile.daysPerWeek });
  if (!note) return false;
  return Boolean(await notify(user.id, { category: note.category, title: note.title, body: note.body, link: { tab: note.tab, ...(note.section ? { section: note.section } : {}) }, dedupeKey: note.key }));
}
