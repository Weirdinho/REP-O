import type { PlanFeatureId } from '../data/planFeatures';
import { useMemo, useState } from 'react';
import { Check, ListPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { planFromReply } from '../utils/coachPlan';
import type { WorkoutPlan } from '../types/repwise';
import { BTN_GHOST, MUTED, errMsg } from './nutrition/ui';

/** Under a coach reply that holds a workout: saves it as one of the person's own plans. */
export function SaveCoachPlan({ content }: { content: string }) {
  const { exercises, setPlans, setConsumerTab, notify, openPro } = useApp();
  const draft = useMemo(() => planFromReply(content, exercises), [content, exercises]);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  if (!draft) return null;
  const save = async () => {
    setState('busy');
    try {
      const { plan } = await apiRequest<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: JSON.stringify({ title: draft.title, exercises: draft.exercises, scheduledDays: [], source: 'ai' }) });
      setPlans((p) => [plan, ...p.filter((x) => x.id !== plan.id)]);
      setState('saved');
    } catch (e) { setState('idle'); notify(errMsg(e, 'Could not save this workout.'), 'error'); const gate = (e as { data?: { gate?: PlanFeatureId } }).data?.gate; if (gate) openPro(gate); }
  };
  return (
    <div className="mt-3 border-t border-black/8 pt-3 dark:border-white/8">
      {state === 'saved' ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-sm"><Check className="h-4 w-4" aria-hidden="true" />Saved to your plans.<button type="button" onClick={() => setConsumerTab('workouts')} className="min-h-[44px] font-semibold underline underline-offset-2">Open plans</button></p>
      ) : (
        <button type="button" disabled={state === 'busy'} onClick={() => void save()} className={BTN_GHOST}><ListPlus className="h-4 w-4" aria-hidden="true" />{state === 'busy' ? 'Saving…' : 'Save as a plan'}</button>
      )}
      {draft.skipped.length > 0 && <p className={`mt-2 text-xs ${MUTED}`}>Not in the exercise library, so left out: {draft.skipped.join(', ')}.</p>}
    </div>
  );
}
