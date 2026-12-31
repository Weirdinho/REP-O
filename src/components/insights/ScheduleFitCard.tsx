import { useState } from 'react';
import type { TrainingInsightsResponse } from '../../utils/insightsClient';
import type { WorkoutPlan } from '../../types/repwise';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED, errMsg } from '../nutrition/ui';

/** Planned days next to the days really trained. It only proposes; the plan changes when the person taps the button. */
export function ScheduleFitCard({ fit, onChanged }: { fit: NonNullable<TrainingInsightsResponse['schedule']>; onChanged: () => void }) {
  const { setPlans, setConsumerTab, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const s = fit.suggestion;
  const apply = async () => {
    if (!s || !fit.planId) return;
    setBusy(true);
    try {
      const { plan } = await apiRequest<{ plan: WorkoutPlan }>(`/api/plans/${fit.planId}`, { method: 'PUT', body: JSON.stringify({ scheduledDays: s.days }) });
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? plan : p)));
      notify(`${plan.title} is now planned for ${s.days.join(', ')}.`, 'success');
      onChanged();
    } catch (e) { notify(errMsg(e, 'Could not change the plan days.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <section className={`${CARD} space-y-4 p-5`} aria-labelledby="sf-h">
      <div><h2 id="sf-h" className="font-display text-base font-bold">Planned days and real days</h2><p className={`text-xs ${MUTED}`}>Last {fit.weeks} weeks. Outlined days are in your plan.</p></div>
      <ol className="grid grid-cols-7 gap-1.5">
        {fit.perDay.map((d) => (
          <li key={d.day} className="text-center" aria-label={`${d.day}: trained in ${Math.round(d.rate * 100)}% of weeks${d.planned ? ', planned' : ''}`}>
            <div aria-hidden="true" className={`relative mx-auto h-14 w-full max-w-10 overflow-hidden rounded-lg bg-black/6 dark:bg-white/8 ${d.planned ? 'outline-2 outline-[#5b8a22] dark:outline-[#B7F36B]' : ''}`}><div className="absolute inset-x-0 bottom-0 bg-[#6f9f34]/70 dark:bg-[#B7F36B]/70" style={{ height: `${d.rate * 100}%` }} /></div>
            <span aria-hidden="true" className={`mt-1 block text-xs ${MUTED}`}>{d.day}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm leading-relaxed">{s ? s.reason : `You trained on ${fit.keptPlanned} of ${fit.plannedTotal} planned days.`}</p>
      {s && (fit.planId
        ? <button type="button" disabled={busy} onClick={() => void apply()} className={BTN_PRIMARY}>{busy ? 'Saving…' : `Plan ${s.days.join(', ')} instead`}</button>
        : <button type="button" onClick={() => setConsumerTab('workouts')} className={BTN_GHOST}>Change days in your plans</button>)}
    </section>
  );
}
