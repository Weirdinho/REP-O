import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Flame, Sparkles } from 'lucide-react';
import { apiRequest, XP_CHANGED_EVENT } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import type { GamificationSummary } from '../../types/engagement.ts';
import { XP_SOURCE_LABEL } from '../../utils/xp';
import { CARD, ErrorState, MUTED, errMsg } from '../nutrition/ui';
import { num } from './common';

/** Circular level gauge: the arc is the fraction of the way to the next level. */
export const LevelRing: React.FC<{ level: number; fraction: number; size?: number; label?: string }> = ({ level, fraction, size = 84, label }) => {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={label ?? `Level ${level}, ${Math.round(fraction * 100)}% to the next level`}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#B7F36B" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.015, Math.min(1, fraction)))} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(.22,1,.36,1)' }} />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">Level</span>
        <span className="font-display text-2xl font-bold">{level}</span>
      </span>
    </div>
  );
};

/** Level, XP progress, recent XP and the closest rewards. Reads everything from the server; nothing is computed on the device. */
export const LevelCard: React.FC<{ onOpenBadges?: () => void; onOpenChallenges?: () => void }> = ({ onOpenBadges, onOpenChallenges }) => {
  const [data, setData] = useState<GamificationSummary | null>(() => lastAnswer('/api/gamification/summary'));
  const [error, setError] = useState<string | null>(null);
  const [showRecent, setShowRecent] = useState(false);

  const load = useCallback(() => {
    setError(null);
    apiRequest<GamificationSummary>('/api/gamification/summary').then(setData).catch((e) => setError(errMsg(e, 'Could not load your level.')));
  }, []);
  useEffect(() => {
    load();
    const on = () => window.setTimeout(load, 500);
    window.addEventListener(XP_CHANGED_EVENT, on);
    return () => window.removeEventListener(XP_CHANGED_EVENT, on);
  }, [load]);

  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <div className={`${CARD} h-[132px] animate-pulse`} aria-hidden="true" />;
  const { level, upcoming, recent } = data;
  return (
    <section className={`${CARD} space-y-4 p-4 sm:p-5`} aria-labelledby="lvl-h">
      <div className="flex items-center gap-4">
        <LevelRing level={level.level} fraction={level.fraction} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="lvl-h" className="font-display text-lg font-bold">{level.title}</h2>
            <p className={`text-xs ${MUTED}`}><span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">{num(level.xp, 0)}</span> XP total</p>
          </div>
          <div role="progressbar" aria-label={`Progress to level ${level.level + 1}`} aria-valuemin={0} aria-valuemax={level.xpForLevel} aria-valuenow={level.xpIntoLevel} className="h-2.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
            <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(level.fraction * 100)}%`, transition: 'width 900ms cubic-bezier(.22,1,.36,1)' }} />
          </div>
          <p className={`text-xs ${MUTED}`}>
            {level.maxed ? 'Top level reached.' : <><span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">{num(level.nextLevelXp - level.xp, 0)} XP</span> to level {level.level + 1}</>}
          </p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5 text-[#B7F36B]" aria-hidden="true" /> <b className="font-mono-tabular">+{num(data.todayXp, 0)}</b> <span className={MUTED}>today</span></span>
            <span className="inline-flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-[#B7F36B]" aria-hidden="true" /> <b className="font-mono-tabular">+{num(data.weekXp, 0)}</b> <span className={MUTED}>this week</span></span>
          </p>
        </div>
      </div>

      {upcoming.length > 0 && (
        <div>
          <h3 className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>Coming up</h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {upcoming.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={u.kind === 'badge' ? onOpenBadges : u.kind === 'challenge' ? onOpenChallenges : undefined} disabled={u.kind === 'level'} className="flex min-h-[44px] w-full flex-col gap-1.5 rounded-xl border border-black/8 p-2.5 text-left dark:border-white/10 enabled:hover:border-[#B7F36B] focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                  <span className="flex items-center justify-between gap-2 text-xs font-semibold"><span className="truncate">{u.name}</span>{u.xp ? <span className="shrink-0 text-[10px] text-[#2F5A00] dark:text-[#B7F36B]">+{u.xp} XP</span> : null}</span>
                  <span className={`truncate text-[11px] ${MUTED}`}>{u.detail}</span>
                  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10"><span className="block h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.round(u.fraction * 100)}%` }} /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <button type="button" onClick={() => setShowRecent((s) => !s)} aria-expanded={showRecent} className="flex min-h-[44px] w-full items-center justify-between text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#B7F36B] sm:min-h-[32px]">
          Recent XP <ChevronDown className={`h-4 w-4 transition ${showRecent ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {showRecent && (
          recent.length === 0 ? (
            <p className={`pt-1 text-xs ${MUTED}`}>No XP yet. Finish a workout and it shows up here.</p>
          ) : (
            <ul className="divide-y divide-black/8 dark:divide-white/8">
              {recent.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="min-w-0 truncate"><span className="font-semibold">{e.label || (XP_SOURCE_LABEL[e.source] ?? "Earlier activity")}</span> <span className={MUTED}>· {(XP_SOURCE_LABEL[e.source] ?? "Earlier activity")} · {new Date(e.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span></span>
                  <span className="shrink-0 font-mono-tabular font-bold text-[#2F5A00] dark:text-[#B7F36B]">+{e.amount}</span>
                </li>
              ))}
            </ul>
          )
        )}
        <p className={`pt-2 text-[11px] ${MUTED}`}>XP comes only from activity REPWISE has verified: workouts of at least 5 minutes and 3 completed sets, tracked cardio and your food log, once per day for each. It never changes your strength or nutrition numbers.</p>
      </div>
    </section>
  );
};
