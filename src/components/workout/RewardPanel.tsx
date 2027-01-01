import React, { useEffect, useState } from 'react';
import { CircleAlert, Trophy } from 'lucide-react';
import { apiRequest, XP_CHANGED_EVENT } from '../../utils/api';
import { KEPT, NOTHING, markCelebrated, pollRewards, rewardView } from '../../utils/rewards';
import { RARITY_STYLE } from '../../data/badgeArt';
import type { RewardSummary } from '../../types/engagement.ts';
import { MUTED } from '../nutrition/ui';
import { BadgeArt } from '../community/BadgeArt';
import { LevelRing } from '../community/LevelCard';
import { RARITY_TEXT } from '../community/BadgesTab';

const BOX = 'rounded-2xl border p-4 sm:p-5';
const LIME = 'text-[#2F5A00] dark:text-[#B7F36B]';

/** Why there was no XP, one line for each reason, and what happened to the workout. */
const Reasons: React.FC<{ reasons: string[]; kept: string | null }> = ({ reasons, kept }) => reasons.length === 0 ? null : (
  <div className="space-y-2 text-sm">
    <ul className="space-y-2">{reasons.map((r) => <li key={r} className="flex gap-2"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" /> <span>{r}</span></li>)}</ul>
    {kept && <p className={MUTED}>{kept}</p>}
  </div>
);

/**
 * What this session earned: XP with its parts, the level, new badges and the next one. Shown once, on the finish screen, straight from the
 * server's answer. `sessionId` is the workout to ask about when its rewards were not ready yet; `waiting` means it has not reached the server.
 * `missed` are the minimums this workout is already known not to meet, so that is said at once, also offline.
 */
export const RewardPanel: React.FC<{ rewards: RewardSummary | null | undefined; sessionId?: string; missed?: string[]; waiting?: boolean }> = ({ rewards: given, sessionId, missed = [], waiting = false }) => {
  const [late, setLate] = useState<RewardSummary | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const rewards = late ?? given;
  const pending = rewards?.status === 'pending';

  useEffect(() => {
    if (!pending || !sessionId) return;
    return pollRewards(() => apiRequest<{ rewards: RewardSummary | null }>(`/api/workouts/${encodeURIComponent(sessionId)}/rewards`), (r) => {
      setLate(r);
      window.dispatchEvent(new CustomEvent(XP_CHANGED_EVENT));
    }, () => setGaveUp(true));
  }, [pending, sessionId]);

  // Celebrated here, so the celebration sheet does not bring the same things again.
  const ids = rewards?.status === 'done' ? rewards.celebrations : [], key = ids.join();
  useEffect(() => {
    if (!key) return;
    markCelebrated(ids);
    apiRequest('/api/gamification/celebrations/seen', { method: 'POST', body: JSON.stringify({ ids }) }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const view = rewards ? rewardView(rewards) : null;
  // The bar starts where it was before this workout and fills up to where it is now.
  const [filled, setFilled] = useState(false);
  const ready = !!view;
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setFilled(true), 350);
    return () => window.clearTimeout(id);
  }, [ready]);

  if ((waiting || pending) && missed.length > 0)
    return (
      <section data-testid="rewards" role="status" className={`${BOX} space-y-3 border-black/10 dark:border-white/10`}>
        <h2 className="font-display text-lg font-bold">{NOTHING}</h2>
        <Reasons reasons={missed} kept={KEPT} />
      </section>
    );
  if (waiting) return <p role="status" data-testid="rewards" className={`${BOX} border-black/10 text-sm dark:border-white/10 ${MUTED}`}>Your XP and badges are added when this workout syncs.</p>;
  if (pending)
    return (
      <p role="status" data-testid="rewards" className={`${BOX} border-black/10 text-sm dark:border-white/10 ${MUTED}`}>
        {gaveUp || !sessionId ? 'Saved. Adding your XP is taking longer than usual; it will be on Home as soon as it is done.' : 'Saved. Adding up your XP…'}
      </p>
    );
  if (!rewards || !view || !rewards.level) return null; // a workout from before rewards were kept with it
  const fraction = filled ? rewards.level.fraction : view.from;
  return (
    <section data-testid="rewards" aria-labelledby="rewards-h" className={`${BOX} space-y-4 ${rewards.xpGained > 0 ? 'border-[#B7F36B]/50 bg-[#B7F36B]/8' : 'border-black/10 dark:border-white/10'}`}>
      <div className="flex items-center gap-4">
        <LevelRing level={rewards.level.level} fraction={fraction} size={76} label={`Level ${rewards.level.level}`} />
        <div className="min-w-0 flex-1 space-y-1.5" role="status">
          <h2 id="rewards-h" className={`font-display font-bold ${rewards.xpGained > 0 ? `repwise-reveal origin-left text-3xl ${LIME}` : 'text-lg'}`}>{view.headline}</h2>
          {view.levelUp && <p className="text-sm font-semibold">{view.levelUp}</p>}
          <div role="progressbar" aria-label={`Progress to level ${rewards.level.level + 1}`} aria-valuemin={0} aria-valuemax={rewards.level.xpForLevel} aria-valuenow={rewards.level.xpIntoLevel} className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(fraction * 100)}%`, transition: 'width 900ms cubic-bezier(.22,1,.36,1)' }} />
          </div>
          <p className={`flex flex-wrap justify-between gap-x-3 text-xs ${MUTED}`}>
            <span><span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">{rewards.xpTotal.toLocaleString()}</span> XP total</span>
            <span>{view.toNext}</span>
          </p>
        </div>
      </div>

      {rewards.items.length > 1 && (
        <ul aria-label="Where the XP came from" className="divide-y divide-black/8 border-y border-black/8 text-sm dark:divide-white/8 dark:border-white/8">
          {rewards.items.map((i) => (
            <li key={`${i.source}-${i.label}`} className="flex items-baseline justify-between gap-3 py-2"><span className="min-w-0">{i.source === 'badge' ? `Badge: ${i.label}` : i.source === 'challenge' ? `Challenge: ${i.label}` : i.label}</span><span className={`shrink-0 font-mono-tabular font-bold ${LIME}`}>+{i.amount}</span></li>
          ))}
        </ul>
      )}

      {rewards.badges.map((b) => (
        <div key={b.badgeId} data-testid="new-badge" className="flex items-center gap-4">
          <span className="repwise-reveal shrink-0"><BadgeArt glyph={b.icon} rarity={b.rarity} size={76} glow /></span>
          <div className="min-w-0">
            <p className={`text-xs font-semibold ${RARITY_TEXT[b.rarity]}`}>Badge unlocked · {RARITY_STYLE[b.rarity].label}</p>
            <h3 className="font-display text-lg font-bold">{b.name}</h3>
            <p className={`text-sm ${MUTED}`}>{b.description}</p>
          </div>
        </div>
      ))}
      {rewards.challengesCompleted.map((c) => <p key={c} className="flex items-center gap-2.5 text-sm font-semibold"><Trophy className={`h-5 w-5 shrink-0 ${LIME}`} aria-hidden="true" /> Challenge complete: {c}</p>)}

      <Reasons reasons={view.reasons} kept={view.kept} />

      {view.next && (
        <div className="space-y-1.5">
          <p className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0"><span className={MUTED}>Next badge: </span><span className="font-semibold">{view.next.name}</span></span><span className={`shrink-0 font-mono-tabular text-xs ${MUTED}`}>{view.next.count}</span></p>
          <span className="block h-1.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true"><span className="block h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(view.next.fraction * 100)}%` }} /></span>
          <p className={`text-xs ${MUTED}`}>{view.next.detail}</p>
        </div>
      )}
    </section>
  );
};
