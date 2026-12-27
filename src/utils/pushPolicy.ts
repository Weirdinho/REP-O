/**
 * Rules for when a push notification may be delivered. Pure functions, no I/O, so they are easy to test.
 *
 *  - Billing and security notices are transactional: they ignore quiet hours and frequency caps.
 *  - Everything else is capped (default 1 per local day and 3 per rolling 7 days) and held back during quiet hours.
 *  - Skipping a push never skips the in-app notification, which is always created.
 */
import type { NotificationCategory } from '../types/engagement.ts';
import { localParts } from './tz.ts';

export const TRANSACTIONAL: ReadonlySet<NotificationCategory> = new Set<NotificationCategory>(['billing', 'security']);
export const isTransactional = (c: NotificationCategory): boolean => TRANSACTIONAL.has(c);

export interface PushLimits {
  perDay: number;
  perWeek: number;
}
export const DEFAULT_PUSH_LIMITS: PushLimits = { perDay: 1, perWeek: 3 };

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Quiet hours may span midnight (22:00 to 07:00). Equal start and end means no quiet window. */
export function isQuietHours(now: Date, tz: string, start: string, end: string, enabled = true): boolean {
  if (!enabled) return false;
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s === e) return false;
  const p = localParts(now, tz);
  const cur = p.hour * 60 + p.minute;
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}

/**
 * When quiet hours next end, as a UTC instant, for a person in `tz`. Searches forward minute by minute in
 * 5-minute steps (at most 24 hours), which stays correct across daylight-saving changes.
 */
export function nextQuietEnd(now: Date, tz: string, end: string): Date {
  const target = toMinutes(end);
  for (let i = 1; i <= 24 * 12; i++) {
    const t = new Date(now.getTime() + i * 5 * 60_000);
    const p = localParts(t, tz);
    if (p.hour * 60 + p.minute >= target && p.hour * 60 + p.minute < target + 5) return t;
  }
  return new Date(now.getTime() + 8 * 3_600_000);
}

/** Counts pushes already delivered today (local day) and in the last 7 days. */
export function countRecent(sentAt: ReadonlyArray<Date | string | number>, now: Date, tz: string): { today: number; week: number } {
  const today = localParts(now, tz).date;
  const weekAgo = now.getTime() - 7 * 86_400_000;
  let t = 0;
  let w = 0;
  for (const at of sentAt) {
    const ms = new Date(at).getTime();
    if (ms > weekAgo && ms <= now.getTime() + 60_000) w += 1;
    if (localParts(ms, tz).date === today) t += 1;
  }
  return { today: t, week: w };
}

export type PushDecision =
  | { action: 'send' }
  | { action: 'defer'; reason: 'quiet_hours' }
  | { action: 'skip'; reason: 'category_off' | 'push_off' | 'no_device' | 'daily_cap' | 'weekly_cap' };

export interface DecideInput {
  category: NotificationCategory;
  now: Date;
  tz: string;
  pushEnabled: boolean;
  categoryDisabled: boolean;
  hasDevice: boolean;
  quiet: { enabled: boolean; start: string; end: string };
  /** Timestamps of pushes already sent to this person (non-transactional ones count toward the caps). */
  sentAt: ReadonlyArray<Date | string | number>;
  limits?: PushLimits;
}

export function decidePush(i: DecideInput): PushDecision {
  if (i.categoryDisabled && !isTransactional(i.category)) return { action: 'skip', reason: 'category_off' };
  if (!i.pushEnabled) return { action: 'skip', reason: 'push_off' };
  if (!i.hasDevice) return { action: 'skip', reason: 'no_device' };
  if (isTransactional(i.category)) return { action: 'send' };
  const limits = i.limits ?? DEFAULT_PUSH_LIMITS;
  const { today, week } = countRecent(i.sentAt, i.now, i.tz);
  if (today >= limits.perDay) return { action: 'skip', reason: 'daily_cap' };
  if (week >= limits.perWeek) return { action: 'skip', reason: 'weekly_cap' };
  if (isQuietHours(i.now, i.tz, i.quiet.start, i.quiet.end, i.quiet.enabled)) return { action: 'defer', reason: 'quiet_hours' };
  return { action: 'send' };
}

// ---------- Win-back ----------
/**
 * A gentle, bounded win-back sequence for someone who has stopped logging:
 *  stage 1 after 10 days without activity, stage 2 after 30 days, then nothing more until they return and lapse again.
 * People inactive for more than 60 days are left alone: a message that late is noise, not help.
 */
export function winbackStage(lastActivityDate: string | null, today: string, alreadySent: ReadonlyArray<1 | 2>): 1 | 2 | null {
  if (!lastActivityDate) return null; // never trained: onboarding is not a win-back
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastActivityDate}T00:00:00Z`)) / 86_400_000);
  if (days >= 30 && days <= 60 && !alreadySent.includes(2)) return 2;
  if (days >= 10 && days < 30 && !alreadySent.includes(1)) return 1;
  return null;
}

export const WINBACK_COPY: Record<1 | 2, { title: string; body: string }> = {
  1: { title: 'Your plan is here when you are', body: 'No catch-up needed. A short session is a fine place to start again.' },
  2: { title: 'Ready for a fresh start?', body: 'You can pick up your plan or start something lighter. Whenever suits you.' },
};
