import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, Share2, Trophy } from 'lucide-react';
import { apiRequest, XP_CHANGED_EVENT } from '../../utils/api';
import { useApp } from '../../context/AppContext';
import { ModalSheet } from '../ModalSheet';
import type { Celebration } from '../../types/engagement.ts';
import { notYetCelebrated } from '../../utils/rewards';
import { celebrationLabel, groupCelebrations, seenBatches } from '../../utils/celebrations';
import { RARITY_STYLE } from '../../data/badgeArt';
import { BTN_GHOST, BTN_PRIMARY, MUTED } from '../nutrition/ui';
import { BadgeArt } from './BadgeArt';
import { LevelRing } from './LevelCard';
import { RARITY_TEXT, shareText } from './BadgesTab';

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  return { dx: `${Math.round(Math.cos(a) * (90 + (i % 3) * 25))}px`, dy: `${Math.round(Math.sin(a) * (80 + (i % 4) * 20))}px`, delay: `${(i % 5) * 60}ms` };
});

/**
 * Shows badge, challenge and level-up celebrations that the server has queued. It never appears while a workout is in
 * progress; queued ones wait until the workout is over. Everything earned since the last visit is one sheet, closed once.
 */
export const CelebrationHost: React.FC = () => {
  const { user, activeWorkoutPlan, consumerTab } = useApp();
  const [queue, setQueue] = useState<Celebration[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const userId = user?.id;

  const fetchQueue = useCallback(() => {
    if (!userId) return;
    apiRequest<{ celebrations: Celebration[] }>('/api/gamification/celebrations')
      .then((r) => setQueue((q) => {
        const have = new Set(q.map((c) => c.id));
        return [...q, ...r.celebrations.filter((c) => !have.has(c.id) && !seen.current.has(c.id) && notYetCelebrated(c))];
      }))
      .catch(() => {});
  }, [userId]);

  // Check on load, when the person moves between tabs, and when a workout ends. Never mid-workout.
  useEffect(() => {
    if (!activeWorkoutPlan) fetchQueue();
  }, [fetchQueue, consumerTab, activeWorkoutPlan]);

  // A save that earned something queues a celebration on the server a moment later; look for it right away.
  useEffect(() => {
    const on = () => { if (!activeWorkoutPlan) window.setTimeout(fetchQueue, 400); };
    window.addEventListener(XP_CHANGED_EVENT, on);
    return () => window.removeEventListener(XP_CHANGED_EVENT, on);
  }, [fetchQueue, activeWorkoutPlan]);

  const group = !activeWorkoutPlan ? groupCelebrations(queue) : null;
  const dismiss = useCallback(() => {
    const ids = queue.map((c) => c.id);
    ids.forEach((id) => seen.current.add(id));
    setNote(null);
    setQueue([]);
    for (const batch of seenBatches(ids)) apiRequest('/api/gamification/celebrations/seen', { method: 'POST', body: JSON.stringify({ ids: batch }) }).catch(() => {});
  }, [queue]);

  if (!group) return null;
  const current = group.main;
  const big = current.rarity === 'epic' || current.rarity === 'legendary' || current.type === 'level';
  const shareLine = current.type === 'badge' ? `I just earned the “${current.title}” badge on REPWISE.` : current.type === 'level' ? `I just reached level ${current.level} on REPWISE.` : `I just completed “${current.title}” on REPWISE.`;
  const label = current.type === 'badge' ? 'Badge unlocked' : current.type === 'level' ? 'Level up' : 'Challenge complete';

  return (
    <ModalSheet title={group.count > 1 ? `You earned ${group.count} things` : label} onClose={dismiss}>
      <div className="relative space-y-4 text-center">
        {big && <div aria-hidden="true">{SPARKS.map((s, i) => <span key={i} className="repwise-spark" style={{ ['--dx' as string]: s.dx, ['--dy' as string]: s.dy, animationDelay: s.delay }} />)}</div>}
        <div className="repwise-reveal flex justify-center pt-2" aria-hidden="true">
          {current.type === 'badge' && current.icon && current.rarity ? (
            <BadgeArt glyph={current.icon} rarity={current.rarity} size={140} glow />
          ) : current.type === 'level' ? (
            <LevelRing level={current.level ?? 1} fraction={1} size={128} />
          ) : (
            <span className="inline-flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#B7F36B] bg-[#B7F36B]/12"><Trophy className="h-12 w-12 text-[#B7F36B]" /></span>
          )}
        </div>
        <div className="space-y-1" role="status" aria-live="polite">
          <p className={`text-xs font-semibold uppercase tracking-wider ${current.rarity ? RARITY_TEXT[current.rarity] : 'text-[#2F5A00] dark:text-[#B7F36B]'}`}>
            {label}{current.rarity ? ` · ${RARITY_STYLE[current.rarity].label}` : ''}
          </p>
          <h2 className="font-display text-2xl font-bold">{current.title}</h2>
          <p className="mx-auto max-w-sm text-sm">{current.message}</p>
          {current.xp > 0 && <p className="inline-flex items-center gap-1 pt-1 text-sm font-bold text-[#2F5A00] dark:text-[#B7F36B]"><ArrowUpCircle className="h-4 w-4" aria-hidden="true" /> +{current.xp} XP</p>}
        </div>
        {current.next && <p className={`mx-auto max-w-sm rounded-xl border border-black/8 p-2.5 text-xs dark:border-white/10 ${MUTED}`}>{current.next}</p>}
        {group.others.length > 0 && (
          <div className="mx-auto max-w-sm rounded-xl border border-black/8 px-4 py-2 text-left dark:border-white/10">
            <ul className="divide-y divide-black/8 dark:divide-white/8" aria-label="Also earned">
              {group.others.map((c) => <li key={c.id} className="flex items-baseline justify-between gap-3 py-2 text-sm"><span className="min-w-0 truncate"><span className={MUTED}>{celebrationLabel(c)}:</span> <span className="font-semibold">{c.title}</span></span>{c.xp > 0 && <span className="shrink-0 font-mono-tabular text-xs">+{c.xp} XP</span>}</li>)}
            </ul>
            {group.hidden > 0 && <p className={`border-t border-black/8 py-2 text-xs dark:border-white/8 ${MUTED}`}>and {group.hidden} more, in Community under Badges. +{group.totalXp} XP in total.</p>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" data-autofocus onClick={dismiss} className={BTN_PRIMARY}>Nice</button>
          <button type="button" onClick={() => void shareText('REPWISE', shareLine).then((r) => setNote(r === 'copied' ? 'Copied to your clipboard.' : r === 'shared' ? 'Shared.' : null))} className={BTN_GHOST}><Share2 className="h-4 w-4" aria-hidden="true" /> Share</button>
        </div>
        <p role="status" className="min-h-[1em] text-xs text-emerald-600 dark:text-emerald-300">{note}</p>
      </div>
    </ModalSheet>
  );
};
