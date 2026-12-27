import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Award, CalendarCheck, Crown, Dumbbell, Flag, Flame, Medal, Route, Sunrise, Target, TrendingUp, Trophy, Weight, Lock } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import type { BadgeCategory, BadgeRarity, BadgeStatus } from '../../types/engagement.ts';
import { CARD, ErrorState, MUTED, Spinner, errMsg } from '../nutrition/ui';
import { ProgressBar, SegmentedControl, num } from './common';

/** Explicit lookup for the lucide names used by src/data/badges.ts; anything else falls back to Award. */
const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Flag, Dumbbell, Medal, Trophy, Flame, TrendingUp, Weight, Activity, Route, Target, Crown, CalendarCheck, Sunrise,
};

const RARITY: Record<BadgeRarity, { label: string; border: string; text: string }> = {
  common: { label: 'Common', border: 'border-black/10 dark:border-white/10', text: 'text-[#5A635C] dark:text-[#929B94]' },
  uncommon: { label: 'Uncommon', border: 'border-emerald-500/40', text: 'text-emerald-700 dark:text-emerald-300' },
  rare: { label: 'Rare', border: 'border-sky-500/40', text: 'text-sky-700 dark:text-sky-300' },
  epic: { label: 'Epic', border: 'border-violet-500/45', text: 'text-violet-700 dark:text-violet-300' },
  legendary: { label: 'Legendary', border: 'border-amber-500/50', text: 'text-amber-700 dark:text-amber-300' },
};

const CATEGORIES: Array<{ id: 'all' | BadgeCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'consistency', label: 'Consistency' },
  { id: 'strength', label: 'Strength' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'challenges', label: 'Challenges' },
  { id: 'habits', label: 'Habits' },
];

export const BadgesTab: React.FC = () => {
  const [data, setData] = useState<{ badges: BadgeStatus[]; unlockedCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<'all' | BadgeCategory>('all');

  const load = useCallback(() => {
    setError(null);
    apiRequest<{ badges: BadgeStatus[]; unlockedCount: number }>('/api/badges')
      .then(setData)
      .catch((e) => setError(errMsg(e, 'Could not load badges.')));
  }, []);
  useEffect(load, [load]);

  const shown = useMemo(() => (data ? data.badges.filter((b) => cat === 'all' || b.definition.category === cat) : []), [data, cat]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <Spinner label="Loading badges…" />;
  if (data.badges.length === 0) return <div className={`${CARD} p-8 text-center text-sm ${MUTED}`}>No badges are available yet.</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold" role="status">{data.unlockedCount} of {data.badges.length} earned</p>
        <SegmentedControl label="Badge category" value={cat} onChange={setCat} options={CATEGORIES} />
      </div>
      <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((b) => {
          const d = b.definition;
          const Icon = ICONS[d.icon] ?? Award;
          const r = RARITY[d.rarity] ?? RARITY.common;
          return (
            <li key={d.id} className={`${CARD} ${r.border} flex flex-col gap-2.5 p-4 ${b.unlocked ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-2">
                <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${b.unlocked ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'bg-black/6 text-[#5A635C] dark:bg-white/8 dark:text-[#929B94]'}`}>
                  {b.unlocked ? <Icon className="h-5 w-5" /> : <Icon className="h-5 w-5 opacity-60" />}
                </span>
                <span className={`text-[10px] font-semibold uppercase tracking-wide ${r.text}`}>{r.label}</span>
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold">
                  {d.name}
                  <span className="sr-only">{b.unlocked ? ', earned' : ', locked'}</span>
                </h3>
                <p className={`mt-0.5 text-xs ${MUTED}`}>{d.requirement}</p>
              </div>
              {b.unlocked ? (
                <p className="mt-auto text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Earned{b.unlockedAt ? ` ${new Date(b.unlockedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                </p>
              ) : (
                <div className="mt-auto space-y-1">
                  <div className={`flex items-center justify-between text-[11px] ${MUTED}`}>
                    <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" aria-hidden="true" /> Locked</span>
                    <span className="font-mono-tabular">{num(b.progress)} / {num(d.target, 0)}</span>
                  </div>
                  <ProgressBar fraction={d.target ? b.progress / d.target : 0} label={`${d.name} progress`} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className={`text-sm ${MUTED}`}>No badges in this category.</p>}
    </div>
  );
};
