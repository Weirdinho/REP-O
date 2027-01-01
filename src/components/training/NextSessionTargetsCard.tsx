import React from 'react';
import { ArrowRight, Target } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CARD, MUTED } from '../nutrition/ui';
import { ACTION_LABEL, ACTION_TONE, effectiveWeight, formatTarget, topChanges } from '../../utils/trainingClient';
import { useRecommendations } from './useRecommendations';

/** Compact Home card: the top three changes for the next session, with a link to the full list in Progress, Strength. */
export const NextSessionTargetsCard: React.FC = () => {
  const { openTab, openExerciseDetail, sessions } = useApp();
  const { data, error, loading, retry } = useRecommendations(sessions.length);

  return (
    <section className={`${CARD} p-5 space-y-3`} aria-labelledby="next-targets-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-5 w-5 text-[#B7F36B]" aria-hidden="true" />
          <h3 id="next-targets-h" className="font-display text-lg font-bold">Next session targets</h3>
        </div>
        <button
          type="button"
          onClick={() => openTab('progress', { section: 'strength' })}
          className="inline-flex min-h-[44px] items-center gap-1 px-1 text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
        >
          See all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {loading && !data ? (
        <div className="space-y-2" role="status" aria-label="Loading targets">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-black/6 dark:bg-white/8" />)}
        </div>
      ) : error && !data ? (
        <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
          <p className={`text-sm ${MUTED}`}>{error}</p>
          <button type="button" onClick={retry} className="min-h-[44px] px-2 text-xs font-semibold underline">Try again</button>
        </div>
      ) : data ? (
        (() => {
          const changes = topChanges(data.recommendations);
          const real = data.recommendations.filter((r) => r.action !== 'insufficient_data');
          if (real.length === 0) {
            return <p className={`text-sm ${MUTED}`}>Log at least two sessions of an exercise and REPWISE will suggest what to lift next, based on your own sets.</p>;
          }
          if (changes.length === 0) {
            return <p className={`text-sm ${MUTED}`}>No changes suggested right now. Keep your current weights and reps; see all for details.</p>;
          }
          return (
            <ul className="divide-y divide-black/8 dark:divide-white/8">
              {changes.map((r) => (
                <li key={r.exerciseId} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => openExerciseDetail(r.exerciseId)}
                      className="block max-w-full truncate text-left text-sm font-semibold hover:underline"
                    >
                      {r.exerciseName ?? 'Exercise'}
                    </button>
                    <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">{formatTarget(r, effectiveWeight(r))}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${ACTION_TONE[r.action]}`}>{ACTION_LABEL[r.action]}</span>
                </li>
              ))}
            </ul>
          );
        })()
      ) : null}
    </section>
  );
};
