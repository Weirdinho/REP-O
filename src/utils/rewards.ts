/**
 * What a finished session earned, in words. Shared by the server, which decides and stores it (services/rewards.ts), and both apps, which
 * only show it. The rule for earning is in utils/engagement.ts (rewardableWorkouts).
 */
import type { Celebration, RewardSummary } from '../types/engagement.ts';
import type { PersonalRecord } from '../types/repwise.ts';
import { MIN_WORKOUT_SEC, REWARD_MIN_SETS } from './engagement.ts';
import { totalIn, unitName } from './units.ts';
import { XP } from './xp.ts';

export type NoXpReason = 'few_sets' | 'already_today' | 'too_old' | 'manual_cardio' | 'short_cardio' | 'cardio_today';

const sets = (n: number) => `${n} working ${n === 1 ? 'set' : 'sets'}`;

/** Why a session earned no session XP. Somebody who trained and got nothing is always told the reason. */
export function rewardNote(reason: NoXpReason, done = 0): string {
  switch (reason) {
    case 'few_sets': return `This workout has ${sets(done)}. From ${REWARD_MIN_SETS} working sets a workout earns XP and counts toward badges. It is in your history either way.`;
    case 'already_today': return `You already earned the ${XP.workout} XP for training on this day. This workout is in your history too, and what you lifted counts toward your badges.`;
    case 'too_old': return `This workout is from more than ${XP.windowDays} days ago. It counts toward your badges and history, but XP is only given for recent training.`;
    case 'cardio_today': return `You already earned the ${XP.cardio} XP for cardio on this day. This session is saved too, and it counts toward your distance and time.`;
    case 'manual_cardio': return 'Cardio you type in is kept in your history. XP needs the timer or GPS.';
    case 'short_cardio': return `Cardio earns XP from ${XP.cardioMinSec / 60} minutes, once a day.`;
  }
}

/** Asked before finishing, while there is still time to do something about it. Null when the workout will count. */
export const fewSetsWarning = (done: number): { title: string; body: string } | null =>
  done > 0 && done < REWARD_MIN_SETS ? { title: `Finish with ${sets(done)}?`, body: `A workout needs ${REWARD_MIN_SETS} working sets to earn XP and count toward badges. Do ${REWARD_MIN_SETS - done} more, or finish now and keep it in your history.` } : null;

/** Challenges and the leaderboard compare people with each other, so they have a stricter rule than XP. */
export const competitionNote = (durationSec: number): string | null =>
  durationSec < MIN_WORKOUT_SEC ? `Challenges and the leaderboard count workouts of ${MIN_WORKOUT_SEC / 60} minutes or more.` : null;

// ---------- what the finish screens show ----------
/** Heading above the records of a workout. A first lift is called that, not a record: it beat nothing and earns no record XP. */
export function recordsTitle(prs: ReadonlyArray<Pick<PersonalRecord, 'first'>>): string {
  const first = prs.filter((p) => p.first).length, beaten = prs.length - first;
  const firsts = first === 1 ? 'first number to beat' : 'first numbers to beat';
  return beaten === 0 ? `Your ${firsts}` : `${beaten === 1 ? 'New personal record!' : `${beaten} new personal records!`}${first ? ` And ${first} ${firsts}.` : ''}`;
}

export interface RewardView {
  /** "+60 XP", or what it says when there is none. */
  headline: string;
  /** Where the level bar starts before it fills up to its new place (0-1). */
  from: number;
  levelUp: string | null;
  toNext: string;
  next: { name: string; detail: string; count: string; fraction: number } | null;
  /** Small print: the reason there was no XP, or that it was too short for challenges. */
  notes: string[];
}

/** Both apps show the same words and numbers. Everything comes from the server's answer; nothing is worked out again here. Null while it is still owed. */
export function rewardView(r: RewardSummary, opts: { durationSec?: number; number?: (n: number) => string } = {}): RewardView | null {
  if (r.status !== 'done' || !r.level) return null;
  const n = opts.number ?? ((x: number) => x.toLocaleString()), l = r.level, up = r.levelAfter > r.levelBefore;
  const short = r.xpGained > 0 && opts.durationSec !== undefined ? competitionNote(opts.durationSec) : null;
  return {
    headline: r.xpGained > 0 ? `+${n(r.xpGained)} XP` : 'No XP this time',
    from: up || l.maxed ? 0 : Math.max(0, (l.xpIntoLevel - r.xpGained) / Math.max(1, l.xpForLevel)),
    levelUp: up ? `Level up! You are now level ${r.levelAfter}, ${l.title}.` : null,
    toNext: l.maxed ? 'Top level reached' : `${n(l.nextLevelXp - l.xp)} XP to level ${l.level + 1}`,
    next: r.next ? {
      name: r.next.name, detail: r.next.detail, fraction: r.next.fraction,
      count: r.next.progress !== undefined && r.next.target !== undefined ? `${n(totalIn(r.next.progress, r.next.unit ?? ''))} of ${n(totalIn(r.next.target, r.next.unit ?? ''))}${r.next.unit ? ` ${unitName(r.next.unit)}` : ''}` : '',
    } : null,
    notes: [r.note, short].filter((x): x is string => !!x),
  };
}

/** Asks for rewards that were still owed when the workout was saved: soon, then less often, then not at all (Home shows them later). Returns a stop function. */
export function pollRewards(get: () => Promise<{ rewards: RewardSummary | null }>, onDone: (r: RewardSummary) => void, onGiveUp: () => void, delays = [1500, 4000, 10_000, 20_000]): () => void {
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
  const next = (i: number) => {
    if (i >= delays.length) return onGiveUp();
    timer = setTimeout(() => {
      get().then((r) => r.rewards, () => null).then((r) => { if (!stopped) { if (r?.status === 'done') onDone(r); else next(i + 1); } });
    }, delays[i]);
  };
  next(0);
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

/** Client ids of workouts whose finish screen is open. That screen shows the rewards, so the sync message does not repeat them. */
export const onFinishScreen = new Set<string>();

// ---------- shown once ----------
/** Rewards already celebrated on a finish screen. The celebration sheet asks here, so the same badge is not announced twice. Per visit; the server keeps the lasting record. */
const shown = new Set<string>();
export const markCelebrated = (ids: string[]): void => ids.forEach((id) => shown.add(id));
export const notYetCelebrated = (c: Celebration): boolean => !shown.has(c.id);
