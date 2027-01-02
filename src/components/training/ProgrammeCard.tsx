import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import type { ProgrammeWeek, ProgrammeStatus } from '../../utils/programme';
import { setsLine } from '../../utils/setPlan';
import { ProNote } from '../plans/ProNote';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';

interface ProgrammeResponse {
  programme: { id: string; title: string; weeks: number; startDate: string } | null;
  status?: ProgrammeStatus;
  currentWeek?: ProgrammeWeek | null;
  schedule?: Array<{ week: number; phase: 'build' | 'deload'; label: string; totalSets: number }>;
  method?: string;
}

/** Multi-week programme: pick a plan and a length (Pro); shows this week's sets and the build/deload pattern. */
export const ProgrammeCard: React.FC = () => {
  const { plans, user, notify } = useApp();
  const strength = plans.filter((p) => p.kind !== 'circuit');
  const [data, setData] = useState<ProgrammeResponse | null>(() => lastAnswer('/api/training/programme'));
  const [planId, setPlanId] = useState('');
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(false);
  const isPro = user?.planTier === 'pro';

  const load = useCallback(async () => {
    try { setData(await apiRequest<ProgrammeResponse>('/api/training/programme')); } catch { setData(null); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); await load(); notify(done, 'success'); } catch (err) { notify(err instanceof Error ? err.message : 'Something went wrong.', 'error'); } finally { setBusy(false); }
  };
  if (!data) return null;

  if (!data.programme && !isPro) return <ProNote feature="programmes" title="Turn a plan into a multi-week programme" text="Pro builds 3 to 12 weeks on one of your plans: build weeks that add sets, then an easier week." />;
  if (!data.programme) {
    return (
      <div className={`${CARD} space-y-3 p-5`}>
        <h3 className="font-display text-base font-bold">Multi-week programme</h3>
        <p className={`text-sm ${MUTED}`}>Turn one of your plans into a few weeks of structured training: three build weeks that add sets, then an easier week.</p>
        {strength.length === 0 ? (
          <p className={`text-sm ${MUTED}`}>Create a strength plan first.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs">Plan
              <select value={planId || strength[0].id} onChange={(e) => setPlanId(e.target.value)} className="mt-1 block min-h-[44px] rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15">
                {strength.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
            <label className="text-xs">Weeks
              <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className="mt-1 block min-h-[44px] rounded-xl border border-black/15 bg-transparent px-3 text-sm dark:border-white/15">
                {[3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => void act(() => apiRequest('/api/training/programme', { method: 'POST', body: JSON.stringify({ planId: planId || strength[0].id, weeks }) }), 'Programme started.')}>Start programme</button>
          </div>
        )}
      </div>
    );
  }
  const w = data.currentWeek;
  return (
    <div className={`${CARD} space-y-3 p-5`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`text-xs ${MUTED}`}>Programme · {data.programme.weeks} weeks from {data.programme.startDate}</p>
          <h3 className="font-display text-base font-bold">{data.programme.title}</h3>
        </div>
        <button type="button" disabled={busy} className={BTN_GHOST} onClick={() => void act(() => apiRequest('/api/training/programme', { method: 'DELETE' }), 'Programme ended.')}>End</button>
      </div>
      {data.status?.state === 'upcoming' && <p className="text-sm">Starts in {data.status.daysUntilStart} {data.status.daysUntilStart === 1 ? 'day' : 'days'}.</p>}
      {data.status?.state === 'finished' && <p className="text-sm">Finished on {data.status.endDate}. You can end it and start another.</p>}
      {w && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Week {w.week} of {data.programme.weeks}: {w.label}</p>
          <p className={`text-sm ${MUTED}`}>{w.guidance}</p>
          <ul className="divide-y divide-black/8 text-sm dark:divide-white/8">
            {w.exercises.map((e) => <li key={e.exerciseId} className="flex justify-between py-2"><span>{e.exerciseName}</span><span className="font-mono">{setsLine(e)}</span></li>)}
          </ul>
        </div>
      )}
      {data.schedule && (
        <ol className="flex flex-wrap gap-2" aria-label="Programme weeks">
          {data.schedule.map((s) => <li key={s.week} className={`rounded-full border px-3 py-1 text-xs ${w?.week === s.week ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/15 dark:border-white/15'}`}>W{s.week} · {s.phase === 'deload' ? 'Deload' : 'Build'} · {s.totalSets} sets</li>)}
        </ol>
      )}
      {data.method && <p className={`text-xs ${MUTED}`}>{data.method}</p>}
    </div>
  );
};
