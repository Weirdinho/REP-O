import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Sparkles, Zap } from 'lucide-react';
import { apiRequest, XP_CHANGED_EVENT } from '../../utils/api';
import { useApp } from '../../context/AppContext';
import type { GamificationSummary } from '../../types/engagement.ts';
import { nextTitleMilestone } from '../../utils/xp';
import { LevelRing } from './LevelCard';

/**
 * Compact level card for Home. Reads the server summary, refreshes right after anything that can earn XP,
 * and plays a short ring burst when the level goes up. Tapping it opens the full progression view.
 */
export const HomeLevelCard: React.FC = () => {
  const { openTab } = useApp();
  const [data, setData] = useState<GamificationSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [gain, setGain] = useState<number | null>(null);
  const [burst, setBurst] = useState(false);
  const last = useRef<{ level: number; xp: number } | null>(null);

  const load = useCallback(() => {
    apiRequest<GamificationSummary>('/api/gamification/summary')
      .then((s) => {
        const prev = last.current;
        if (prev && s.level.xp > prev.xp) {
          setGain(s.level.xp - prev.xp);
          window.setTimeout(() => setGain(null), 3500);
        }
        if (prev && s.level.level > prev.level) {
          setBurst(true);
          window.setTimeout(() => setBurst(false), 1800);
        }
        last.current = { level: s.level.level, xp: s.level.xp };
        setData(s);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
    const on = () => window.setTimeout(load, 500);
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener(XP_CHANGED_EVENT, on);
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener(XP_CHANGED_EVENT, on); document.removeEventListener('visibilitychange', vis); };
  }, [load]);

  if (failed && !data) return null; // Home must never be blocked by the gamification summary.
  if (!data) return <div className="h-[92px] animate-pulse rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#151917]" aria-hidden="true" />;
  const { level } = data;
  const next = nextTitleMilestone(level.level);
  const first = data.upcoming.find((u) => u.kind === 'badge');
  return (
    <button
      type="button"
      onClick={() => openTab('community', { section: 'badges' })}
      className="group flex w-full items-center gap-4 rounded-2xl border border-black/10 bg-white p-4 text-left transition hover:border-[#B7F36B]/70 focus-visible:outline-2 focus-visible:outline-[#B7F36B] dark:border-white/10 dark:bg-[#151917]"
      aria-label={`Level ${level.level}, ${level.title}. ${level.maxed ? 'Top level.' : `${level.nextLevelXp - level.xp} XP to level ${level.level + 1}.`} Open achievements and progression.`}
    >
      <span className={burst ? 'repwise-reveal' : ''}><LevelRing level={level.level} fraction={level.fraction} size={64} /></span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-base font-bold">{level.title}</span>
          <span className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">{level.xp.toLocaleString()} XP</span>
        </span>
        <span className="block h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true">
          <span className="block h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(level.fraction * 100)}%`, transition: 'width 900ms cubic-bezier(.22,1,.36,1)' }} />
        </span>
        <span className="flex flex-wrap items-center justify-between gap-x-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
          <span>{level.maxed ? 'Top level reached' : `${(level.nextLevelXp - level.xp).toLocaleString()} XP to level ${level.level + 1}`}</span>
          <span className="inline-flex items-center gap-1" aria-live="polite">
            <Zap className="h-3 w-3 text-[#B7F36B]" aria-hidden="true" />
            {gain ? <b className="repwise-reveal text-[#2F5A00] dark:text-[#B7F36B]">+{gain} XP</b> : <>+{data.weekXp} this week</>}
          </span>
        </span>
        {(next || first) && (
          <span className="flex items-center gap-1.5 text-[11px]">
            <Sparkles className="h-3 w-3 shrink-0 text-[#B7F36B]" aria-hidden="true" />
            <span className="truncate">{next ? `Level ${next.level}: you become ${next.title}` : ''}{next && first ? ' · ' : ''}{first ? `Next badge: ${first.name}` : ''}</span>
          </span>
        )}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635C] transition group-hover:translate-x-0.5 dark:text-[#929B94]" aria-hidden="true" />
    </button>
  );
};
