import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { exerciseLog } from '../utils/exerciseLog';
import { shortDay } from '../utils/muscleMapClient';
import { BTN_GHOST, CARD, MUTED } from './nutrition/ui';

const FEW = 3;

/** The sets this person logged for one exercise, newest first. Shown only once there is something to show. */
export const ExerciseLog: React.FC<{ exerciseId: string }> = ({ exerciseId }) => {
  const { sessions } = useApp();
  const [all, setAll] = useState(false);
  const log = useMemo(() => exerciseLog(sessions, exerciseId), [sessions, exerciseId]);
  if (!log.length) return null;
  return (
    <section className={`${CARD} p-5`} aria-labelledby="exlog-h">
      <h2 id="exlog-h" className="font-display text-base font-bold">Your history</h2>
      <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
        {(all ? log : log.slice(0, FEW)).map((s) => (
          <li key={s.id} className="py-3">
            <p className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-semibold">{s.workout}</span><span className={`shrink-0 text-xs ${MUTED}`}>{shortDay(s.date)}</span></p>
            <p className={`mt-1 font-mono-tabular text-xs ${MUTED}`}>{s.sets.join(' · ')}</p>
          </li>
        ))}
      </ul>
      {log.length > FEW && <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={`mt-2 ${BTN_GHOST}`}>{all ? 'Show less' : `Show all ${log.length}`}</button>}
    </section>
  );
};
