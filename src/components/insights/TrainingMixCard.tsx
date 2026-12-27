import React from 'react';
import { useApp } from '../../context/AppContext';
import { BTN_GHOST, CARD, MUTED } from '../nutrition/ui';
import type { WorkoutMix } from './useInsights';

const ROWS: Array<{ key: keyof WorkoutMix; label: string }> = [
  { key: 'strength', label: 'Strength' },
  { key: 'circuit', label: 'Circuits' },
  { key: 'superset', label: 'Supersets' },
  { key: 'cardio', label: 'Cardio' },
];

/** Session counts for the last 30 days by workout type (a superset session is a strength session that used supersets). */
export const TrainingMixCard: React.FC<{ mix: WorkoutMix }> = ({ mix }) => {
  const { setConsumerTab } = useApp();
  const total = mix.strength + mix.circuit + mix.cardio;
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-labelledby="mix-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="mix-heading" className="font-display text-lg font-bold">Training mix (30 days)</h2>
          <p className={`text-xs ${MUTED}`}>Sessions by type. Supersets are strength sessions that used supersets.</p>
        </div>
        <button type="button" onClick={() => setConsumerTab('cardio')} className={BTN_GHOST}>Open Cardio</button>
      </div>
      {total === 0 ? (
        <p className={`text-sm ${MUTED}`}>No sessions in the last 30 days yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ROWS.map((r) => (
            <li key={r.key} className="rounded-xl border border-black/8 dark:border-white/10 p-3">
              <p className={`text-xs ${MUTED}`}>{r.label}</p>
              <p className="font-mono-tabular text-2xl font-bold mt-0.5">{mix[r.key]}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
