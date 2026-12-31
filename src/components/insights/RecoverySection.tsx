import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { KIND_LABEL, TRENDS, readyText, recoveryIntensity, recoveryOf, sortRecovery, trendPoints, type RecoveryOverviewResponse } from '../../utils/recoveryClient';
import { FINE_MUSCLE_BY_ID, type FineMuscleId } from '../../data/anatomy/muscles.ts';
import type { BodyView } from '../../data/anatomy/body.ts';
import { AnatomyMap, IntensityLegend } from '../anatomy/AnatomyMap';
import { shortDay } from '../../utils/muscleMapClient';
import { ReadinessCard } from '../training/ReadinessCard';
import { BTN_PRIMARY, CARD, ErrorState, MUTED } from '../nutrition/ui';

/** Weekly values as bars; weeks without data stay visibly empty instead of being drawn as zero. */
function WeekTrend({ points, label, unit }: { points: Array<{ start: string; value: number | null }>; label: string; unit: string }) {
  const max = Math.max(1, ...points.map((p) => p.value ?? 0)), last = [...points].reverse().find((p) => p.value !== null && p.value > 0);
  return (
    <div>
      <div role="img" aria-label={`${label} by week: ${points.map((p) => `${shortDay(p.start)} ${p.value === null ? 'no data' : `${p.value} ${unit}`}`).join(', ')}`} className="flex h-16 items-end gap-1">
        {points.map((p) => p.value === null || p.value === 0
          ? <span key={p.start} className="h-1 flex-1 rounded-sm border-t border-dashed border-black/30 dark:border-white/30" />
          : <span key={p.start} title={`${shortDay(p.start)}: ${p.value} ${unit}`} className="flex-1 rounded-sm bg-[#6f9f34] dark:bg-[#B7F36B]" style={{ height: `${Math.max(8, (p.value / max) * 100)}%` }} />)}
      </div>
      <p className={`mt-1 flex justify-between text-xs ${MUTED}`}><span>{shortDay(points[0].start)}</span><span>{last ? `Latest: ${last.value} ${unit}` : ''}</span></p>
    </div>
  );
}

/** Rest advice, build-up signs, muscle recovery and history. Says for every number whether it was logged, entered or estimated. */
export function RecoverySection({ refreshKey, onUpgrade }: { refreshKey: string; onUpgrade: () => void }) {
  const { user } = useApp();
  const [data, setData] = useState<RecoveryOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [view, setView] = useState<BodyView>('front');
  const [picked, setPicked] = useState<FineMuscleId | null>(null);
  const [allDays, setAllDays] = useState(false);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    let gone = false;
    apiRequest<RecoveryOverviewResponse>('/api/recovery/overview')
      .then((r) => { if (!gone) { setData(r); setError(null); } })
      .catch((e) => { if (!gone) setError(e instanceof Error && e.message ? e.message : 'Could not load your recovery.'); });
    return () => { gone = true; };
  }, [refreshKey, nonce, user?.planTier]);
  const intensity = useMemo(() => recoveryIntensity(data?.muscles ?? []), [data]);
  const muscles = useMemo(() => sortRecovery(data?.muscles ?? []), [data]);
  const sel = picked && data ? recoveryOf(data.muscles, picked) : undefined;
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <div className={`${CARD} h-56 animate-pulse`} role="status" aria-label="Loading recovery" />;
  const isPro = data.plan === 'pro', a = data.advice;
  return (
    <section className="space-y-5" aria-labelledby="rec-h">
      <div><h2 id="rec-h" className="font-display text-xl font-bold">Recovery</h2><p className={`text-sm ${MUTED}`}>How your training and rest add up. A guide, not a medical assessment.</p></div>
      <div className={`${CARD} p-5 ${a.level === 'rest' || a.level === 'ease' ? 'border-[#E0A526]/60 dark:border-[#E0A526]/60' : ''}`} role="region" aria-label="Rest advice">
        <p className="font-display text-2xl font-bold">{a.title}</p>
        {a.reasons.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{a.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </div>
      <ReadinessCard onChanged={reload} checkInOnly />
      {data.signs.length > 0 && (
        <div className={`${CARD} p-5`}>
          <h3 className="font-display text-base font-bold">Signs of building fatigue</h3>
          <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">
            {data.signs.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0"><p className="text-sm font-semibold">{s.label}</p><p className={`text-sm ${s.watch ? 'text-[#8a5a00] dark:text-[#F5C451]' : MUTED}`}>{s.note}</p><p className={`text-xs ${MUTED}`}>{KIND_LABEL[s.kind]}</p></div>
                <p className="shrink-0 font-mono-tabular text-lg font-bold">{s.value}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isPro ? (
        <>
          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
            <div className={`${CARD} space-y-3 p-5`}>
              <div><h3 className="font-display text-base font-bold">Muscle recovery</h3><p className={`text-xs ${MUTED}`}>Estimate from your last sessions</p></div>
              <AnatomyMap view={view} onViewChange={setView} mode="heatmap" intensity={intensity} selected={picked} onSelect={setPicked}
                valueLabel={(id) => { const m = recoveryOf(data.muscles, id); return m ? readyText(m).toLowerCase() : undefined; }} />
              <IntensityLegend noTrainingLabel="Rested" lowLabel="Almost ready" highLabel="Needs rest" />
              {picked && sel && <p role="status" className="text-sm"><b>{FINE_MUSCLE_BY_ID[picked].label}:</b> {readyText(sel).toLowerCase()}. {sel.why}</p>}
            </div>
            <div className={`${CARD} p-5`}>
              <h3 className="font-display text-base font-bold">When each muscle is ready</h3>
              <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">
                {muscles.map((m) => <li key={m.muscle} className="py-2.5"><p className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold">{m.muscle}</span><span className={m.daysLeft ? 'font-semibold text-[#8a5a00] dark:text-[#F5C451]' : MUTED}>{readyText(m)}</span></p>{m.state !== 'not_trained' && <p className={`text-xs ${MUTED}`}>{m.why}</p>}</li>)}
              </ul>
            </div>
          </div>
          <div className={`${CARD} space-y-6 p-5`}>
            <h3 className="font-display text-base font-bold">Last 12 weeks</h3>
            <div className="grid gap-6 md:grid-cols-3">
              {TRENDS.map((t) => { const pts = trendPoints(data.weeks, t.key); return <div key={t.key}><p className="text-sm font-semibold">{t.label}</p><p className={`mb-2 text-xs ${MUTED}`}>{KIND_LABEL[t.kind]}</p>{pts.some((p) => p.value) ? <WeekTrend points={pts} label={t.label} unit={t.unit} /> : <p className={`text-sm ${MUTED}`}>{t.empty}</p>}</div>; })}
            </div>
          </div>
        </>
      ) : (
        <div className={`${CARD} space-y-3 p-5`}>
          <p className="flex items-start gap-2 text-sm font-semibold"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />See when each muscle is ready again</p>
          <p className={`text-sm ${MUTED}`}>Pro adds a recovery map of your body and 12 weeks of training, tiredness and sleep.</p>
          <button type="button" onClick={onUpgrade} className={BTN_PRIMARY}>See what Pro adds <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
      <div className={`${CARD} overflow-x-auto p-5`}>
        <h3 className="font-display text-base font-bold">Day by day</h3>
        <table className="mt-2 w-full min-w-[320px] text-left text-sm">
          <thead><tr className={`text-xs ${MUTED}`}><th scope="col" className="py-2 font-medium">Day</th><th scope="col" className="py-2 text-right font-medium">Hard sets</th><th scope="col" className="py-2 text-right font-medium">Tired</th><th scope="col" className="py-2 text-right font-medium">Sleep</th></tr></thead>
          <tbody className="divide-y divide-black/6 dark:divide-white/6">
            {[...data.days].reverse().slice(0, allDays ? undefined : 7).map((d) => <tr key={d.date}><th scope="row" className="py-2 font-medium">{shortDay(d.date)}</th><td className="py-2 text-right font-mono-tabular">{d.trained ? d.sets || 'Trained' : 'Rest'}</td><td className="py-2 text-right font-mono-tabular">{d.fatigue ? `${d.fatigue}/5` : '–'}</td><td className="py-2 text-right font-mono-tabular">{d.sleepHours !== null ? `${d.sleepHours} h` : '–'}</td></tr>)}
          </tbody>
        </table>
        {data.days.length > 7 && !allDays && <button type="button" onClick={() => setAllDays(true)} className="min-h-[44px] text-sm font-semibold underline underline-offset-2">Show {data.days.length} days</button>}
      </div>
      <details className={`text-xs leading-relaxed ${MUTED}`}><summary className="min-h-[44px] cursor-pointer py-3 font-semibold underline underline-offset-2">How this is worked out</summary><p>{data.method}</p></details>
      {error && <p role="status" className={`text-xs ${MUTED}`}>Could not refresh. Showing the last numbers. <button type="button" onClick={reload} className="font-semibold underline">Retry</button></p>}
    </section>
  );
}
