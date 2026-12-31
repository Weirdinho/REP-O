import { totalIn, wUnit } from '../../utils/units';
import React from 'react';
import { ArrowDown, ArrowUp, Equal, Sparkle } from 'lucide-react';
import type { ExerciseTrend, WorkoutSummary } from '../../utils/workoutSummary';
import { SkeletonCard } from '../Skeleton';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const TREND: Record<ExerciseTrend, { icon: typeof ArrowUp; label: string; tone: string }> = {
  up: { icon: ArrowUp, label: 'Better than last time', tone: 'bg-[#B7F36B] text-[#0B0D0C]' },
  same: { icon: Equal, label: 'Same as last time', tone: 'bg-black/8 dark:bg-white/10' },
  down: { icon: ArrowDown, label: 'Below last time', tone: 'bg-black/8 dark:bg-white/10' },
  first: { icon: Sparkle, label: 'First time', tone: 'bg-black/8 dark:bg-white/10' },
};
const signed = (n: number, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()}${unit}`;

/** The part of the finish screen that says what the workout meant: vs last time, per exercise, muscles, consistency. */
export const WorkoutResults: React.FC<{ summary: WorkoutSummary | null; error: boolean; onRetry: () => void }> = ({ summary, error, onRetry }) => {
  if (error) {
    return (
      <div role="alert" className={`flex flex-wrap items-center justify-between gap-2 text-sm ${MUTED}`}>
        <span>Your workout is saved. The comparison could not be loaded.</span>
        <button type="button" onClick={onRetry} className="min-h-[44px] px-2 font-semibold underline">Try again</button>
      </div>
    );
  }
  if (!summary) return <SkeletonCard lines={4} label="Comparing with your last workout" className="!bg-black/4 dark:!bg-white/4" />;
  const { previousSession: p, consistency: c, muscles } = summary;
  const top = muscles[0]?.sets ?? 1;
  return (
    <div className="space-y-6">
      <section aria-labelledby="vs-h">
        <h2 id="vs-h" className="font-display text-lg font-bold">Against last time</h2>
        {p ? (
          <p className="mt-1 text-sm">
            <strong className="font-mono-tabular">{signed(totalIn(p.volumeChangeKg, 'kg'), ` ${wUnit()}`)}</strong> total volume{p.volumeChangePct !== null ? ` (${signed(p.volumeChangePct, '%')})` : ''},{' '}
            <strong className="font-mono-tabular">{signed(p.repsChange)}</strong> reps compared with {new Date(p.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}.
          </p>
        ) : <p className={`mt-1 text-sm ${MUTED}`}>First time you have done this workout. Next time you will see how it compares.</p>}
        <ul className="mt-3 divide-y divide-black/8 dark:divide-white/8">
          {summary.exercises.map((e) => {
            const T = TREND[e.trend];
            return (
              <li key={e.id} className="flex items-start gap-3 py-2.5">
                <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${T.tone}`} title={T.label}><T.icon className="h-4 w-4" aria-hidden="true" /><span className="sr-only">{T.label}</span></span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{e.name}</span>
                  <span className={`block text-[13px] ${MUTED}`}>{e.note}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {muscles.length > 0 && (
        <section aria-labelledby="mus-h">
          <h2 id="mus-h" className="font-display text-lg font-bold">Muscles trained</h2>
          <ul className="mt-2 space-y-2">
            {muscles.slice(0, 6).map((m) => (
              <li key={m.name} className="grid grid-cols-[7rem_1fr_4.75rem] items-center gap-3 text-[13px]">
                <span className="truncate font-medium">{m.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"><span className="block h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.max(4, (m.sets / top) * 100)}%` }} /></span>
                <span className={`whitespace-nowrap text-right font-mono-tabular ${MUTED}`}>{m.sets} {m.sets === 1 ? 'set' : 'sets'}</span>
              </li>
            ))}
          </ul>
          <p className={`mt-2 text-xs ${MUTED}`}>Counted from your sets. A muscle that only assists counts as half a set, a stabiliser as a fifth.</p>
        </section>
      )}

      <section aria-labelledby="con-h">
        <h2 id="con-h" className="font-display text-lg font-bold">Consistency</h2>
        <p className="mt-1 text-sm">
          {c.sessionsThisWeek >= c.weeklyTarget ? `Weekly target reached: ${c.sessionsThisWeek} of ${c.weeklyTarget} training days.` : `${c.sessionsThisWeek} of ${c.weeklyTarget} training days this week.`}
          {c.weeksOnTarget > 1 ? ` That is ${c.weeksOnTarget} weeks in a row on target.` : c.streakDays > 1 ? ` ${c.streakDays} training days without a long gap.` : ''}
        </p>
      </section>
    </div>
  );
};
