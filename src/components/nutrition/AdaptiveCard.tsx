import { wt, wtDelta } from '../../utils/units';
import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { SkeletonCard } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import type { AdaptiveTargetResponse } from '../../types/adaptive';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED, errMsg, fmt } from './ui';

const CONF: Record<string, string> = { none: 'Not enough data', low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence' };

/** Shows today's target (an estimate), the weight trend, and an optional, explained suggestion. Nothing changes unless the person accepts. */
export const AdaptiveCard: React.FC<{ refreshKey?: number; onChanged: () => void }> = ({ refreshKey = 0, onChanged }) => {
  const [data, setData] = useState<AdaptiveTargetResponse | null>(() => lastAnswer('/api/nutrition/adaptive'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    apiRequest<AdaptiveTargetResponse>('/api/nutrition/adaptive').then(setData).catch((e) => setError(errMsg(e, 'Could not load your target insights.')));
  }, []);
  useEffect(load, [load, refreshKey]);

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    try {
      setData(await apiRequest<AdaptiveTargetResponse>(`/api/nutrition/adaptive/${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined }));
      onChanged();
    } catch (e) {
      setError(errMsg(e, 'That did not work. Please refresh and try again.'));
      load();
    } finally {
      setBusy(false);
    }
  };

  if (error) return (<div className={`${CARD} p-5 lg:col-span-2`} role="alert"><p className="text-sm">{error}</p><button type="button" className={`${BTN_GHOST} mt-3`} onClick={load}>Retry</button></div>);
  if (!data) return <SkeletonCard lines={3} label="Loading your target" className="lg:col-span-2" />;
  if (!data.hasGoals || !data.target || !data.analysis || !data.today || !data.weight) return null;
  const { target, analysis: a, today, weight, history } = data;
  const sug = a.suggestion;
  const lastAccepted = history?.[0]?.kind === 'accepted';

  return (
    <section className={`${CARD} p-5 space-y-4 lg:col-span-2`} aria-label="Your calorie target and trend">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold">Your daily target <span className={`text-xs font-normal ${MUTED}`}>(estimate)</span></h2>
          <p className={`text-xs mt-1 ${MUTED}`}>{target.manual ? 'You set these numbers yourself, so they never change automatically.' : 'Calculated from a standard formula and refined from your own logs.'}</p>
        </div>
        <span className="rounded-full border border-black/12 dark:border-white/12 px-3 py-1 text-xs">{CONF[a.confidence]}</span>
      </div>

      <dl className="grid grid-cols-3 gap-3 text-center">
        {[['Target', target.calories], ['Eaten today', today.consumedKcal], ['Remaining', today.remainingKcal]].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border border-black/10 dark:border-white/10 p-3">
            <dt className={`text-xs ${MUTED}`}>{l}</dt>
            <dd className="font-mono-tabular text-lg font-bold">{fmt(Number(v))}<span className={`text-xs ${MUTED}`}> kcal</span></dd>
          </div>
        ))}
      </dl>
      <p className={`text-xs ${MUTED}`}>Protein {target.proteinG} g · Carbs {target.carbsG} g · Fat {target.fatG} g</p>

      <div className="text-sm space-y-1">
        <p>
          {weight.trendKg !== null ? `Trend weight about ${wt(Math.round(weight.trendKg * 10) / 10)}` : 'No weight trend yet'}
          {weight.slopeKgPerWeek !== null && weight.uncertaintyKgPerWeek !== null
            ? `, changing roughly ${wtDelta(weight.slopeKgPerWeek)}/week (± ${wtDelta(weight.uncertaintyKgPerWeek).replace(/^\+| .*$/g, '')})`
            : ''}.
        </p>
        {weight.remainingKg !== null && weight.targetKg !== null && <p className={MUTED}>About {wt(Math.round(Math.abs(weight.remainingKg) * 10) / 10)} {weight.remainingKg > 0 ? 'above' : 'below'} your goal weight of {wt(weight.targetKg)}.</p>}
        <p className={MUTED}>Based on {weight.weighIns} weigh-in{weight.weighIns === 1 ? '' : 's'} and {a.logging.loggedDays} of the last {a.logging.windowDays} days logged.</p>
      </div>

      {a.explanation.length > 0 && (<ul className="text-sm space-y-1 list-disc pl-5">{a.explanation.map((t) => <li key={t}>{t}</li>)}</ul>)}
      {a.missing.length > 0 && (<div className="rounded-xl bg-black/5 dark:bg-white/5 p-3 text-sm"><p className="font-semibold text-xs mb-1">To get a suggestion</p><ul className="list-disc pl-5 space-y-0.5">{a.missing.map((t) => <li key={t}>{t}</li>)}</ul></div>)}
      {a.cautions.map((t) => <p key={t} className="text-sm text-amber-600 dark:text-amber-400" role="note">{t}</p>)}

      {sug && (
        <div className="rounded-xl border border-[#B7F36B] p-4 space-y-3">
          <p className="text-sm font-semibold">Suggested: {fmt(sug.newTarget)} kcal ({sug.change > 0 ? '+' : ''}{sug.change}) · P {sug.proteinG} g · C {sug.carbsG} g · F {sug.fatG} g</p>
          <p className={`text-xs ${MUTED}`}>Nothing changes unless you accept.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => act('apply', { newTarget: sug.newTarget })}>{busy ? 'Saving…' : 'Accept'}</button>
            <button type="button" disabled={busy} className={BTN_GHOST} onClick={() => act('snooze')}>Not now</button>
          </div>
        </div>
      )}
      {lastAccepted && !sug && (<button type="button" disabled={busy} className={BTN_GHOST} onClick={() => act('undo')}>Undo last change ({history![0].from} kcal)</button>)}
      {a.nextChangeOn && <p className={`text-xs ${MUTED}`}>Next possible adjustment: {a.nextChangeOn}.</p>}
      <p className={`text-xs ${MUTED}`}>{a.disclaimer}</p>
    </section>
  );
};
