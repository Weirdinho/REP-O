import React, { useState } from 'react';
import type { PersonalRecord, WorkoutSession } from '../../types/repwise';
import { shortDay } from '../../utils/muscleMapClient';
import { totalIn, vol, wUnit, wt } from '../../utils/units';
import { ActivityBarChart } from '../Charts';
import { BTN_GHOST, CARD, MUTED } from '../nutrition/ui';

const FEW = 5;
const MoreButton: React.FC<{ all: boolean; total: number; onToggle: () => void }> = ({ all, total, onToggle }) =>
  total > FEW ? <button type="button" aria-expanded={all} onClick={onToggle} className={BTN_GHOST}>{all ? 'Show less' : `Show all ${total}`}</button> : null;

/** Every saved workout, newest first, with the volume of the last seven on top. */
export const WorkoutHistoryCard: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => {
  const [all, setAll] = useState(false);
  const bars = sessions.filter((s) => s.totalVolumeKg > 0).slice(0, 7).reverse().map((s) => ({ label: s.completedAt.slice(5, 10), value: totalIn(s.totalVolumeKg, 'kg'), highlight: true }));
  return (
    <section className={`${CARD} space-y-4 p-5`} aria-labelledby="wh-h">
      <h2 id="wh-h" className="font-display text-lg font-bold">Workout history</h2>
      {sessions.length === 0 ? <p className={`text-sm ${MUTED}`}>No completed workouts logged yet.</p> : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          {bars.length > 1 && <div className="space-y-2"><h3 className={`text-xs font-medium ${MUTED}`}>Volume of your last {bars.length} workouts ({wUnit()})</h3><ActivityBarChart data={bars} unit={` ${wUnit()}`} height={120} /></div>}
          <div className={`space-y-3 ${bars.length > 1 ? '' : 'lg:col-span-2'}`}>
            <ul className="divide-y divide-black/8 dark:divide-white/8">
              {(all ? sessions : sessions.slice(0, FEW)).map((s) => (
                <li key={s.id} className="py-3 first:pt-0">
                  <p className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-semibold">{s.title}</span><span className={`shrink-0 text-xs ${MUTED}`}>{shortDay(s.completedAt)}</span></p>
                  <p className={`mt-0.5 font-mono-tabular text-xs ${MUTED}`}>{s.totalSets} sets · {vol(s.totalVolumeKg)} · {Math.round(s.durationSec / 60)} min</p>
                </li>
              ))}
            </ul>
            <MoreButton all={all} total={sessions.length} onToggle={() => setAll((v) => !v)} />
          </div>
        </div>
      )}
    </section>
  );
};

/** Best set of every lift. */
export const RecordsCard: React.FC<{ records: PersonalRecord[]; onOpenExercise: (id: string) => void }> = ({ records, onOpenExercise }) => {
  const [all, setAll] = useState(false);
  const sorted = [...records].sort((a, b) => b.achievedAt.localeCompare(a.achievedAt));
  return (
    <section className={`${CARD} space-y-3 p-5`} aria-labelledby="pr-h">
      <h2 id="pr-h" className="font-display text-lg font-bold">Personal records</h2>
      {sorted.length === 0 ? <p className={`text-sm ${MUTED}`}>No records with weights yet.</p> : (
        <ul className="divide-y divide-black/8 dark:divide-white/8">
          {(all ? sorted : sorted.slice(0, FEW)).map((pr) => (
            <li key={pr.exerciseId}>
              <button type="button" onClick={() => onOpenExercise(pr.exerciseId)} className="flex min-h-[44px] w-full items-center justify-between gap-3 py-3 text-left">
                <span className="min-w-0"><span className="block truncate text-sm font-semibold">{pr.exerciseName}</span><span className={`font-mono-tabular text-xs ${MUTED}`}>{wt(pr.weightKg)} × {pr.reps} · {shortDay(pr.achievedAt)}</span></span>
                <span className="shrink-0 text-right font-mono-tabular text-sm font-bold text-[#111412] dark:text-[#B7F36B]">{wt(pr.estimated1RM)}<span className={`block font-sans text-xs font-normal ${MUTED}`}>est. 1RM</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <MoreButton all={all} total={sorted.length} onToggle={() => setAll((v) => !v)} />
    </section>
  );
};
