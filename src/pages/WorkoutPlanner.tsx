import { planW, wt } from '../utils/units';
import { putBack } from '../utils/removals';
import React, { useEffect, useState } from 'react';
import { Copy, Link2, Pencil, Play, Plus, Repeat, Trash2 } from 'lucide-react';
import { AreaHeader } from '../components/AreaTabs';
import { BTN_GHOST } from '../components/nutrition/ui';
import { ProgrammeCard } from '../components/training/ProgrammeCard';
import { useApp, useSettled } from '../context/AppContext';
import { SkeletonCard } from '../components/Skeleton';
import { apiRequest } from '../utils/api';
import { WorkoutGenerator } from '../components/planner/WorkoutGenerator';
import { CircuitBuilder } from '../components/circuit/CircuitBuilder';
import { PlanEditor } from '../components/planner/PlanEditor';
import { FigureThumb } from '../components/figure/FigureThumb';
import { planUsage } from '../utils/planUsage';
import { planDraftKey, readPlanDraft, setsLine, weightsLine } from '../utils/setPlan';
import { browserStorage } from '../utils/workoutDraft';
import { buildPlanBody, estimatePlanSeconds, formatEstimate, stationsFromPlan, targetLabel } from '../utils/circuitLogic';
import type { ApiError } from '../utils/api';
import type { WorkoutPlan } from '../types/repwise';

type PlanType = 'strength' | 'own' | 'circuit';
const PLAN_TYPES: Array<{ id: PlanType; label: string }> = [{ id: 'strength', label: 'Build for me' }, { id: 'own', label: 'My own' }, { id: 'circuit', label: 'Circuit' }];
const readDraft = (userId?: string) => { try { return readPlanDraft(browserStorage()?.getItem(planDraftKey(userId ?? ''))); } catch { return null; } };

export const WorkoutPlanner: React.FC = () => {
  const {
    user,
    plans,
    setPlans,
    startWorkoutPlan,
    openExerciseDetail,
    openPro,
    planLimits,
    notify,
    removeWithUndo,
    tabIntent,
    clearTabIntent,
  } = useApp();
  useEffect(() => {
    if (!tabIntent?.section) return;
    if (tabIntent.section === 'new') document.getElementById('plan-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    clearTabIntent();
  }, [tabIntent, clearTabIntent]);

  const [selectedPlan, setSelectedPlan] = useState<WorkoutPlan | null>(null);
  // A workout that was being made by hand is opened again where it was left.
  const [planType, setPlanType] = useState<PlanType>(() => (readDraft(user?.id) ? 'own' : 'strength'));
  const [editing, setEditing] = useState<WorkoutPlan | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [listUpgrade, setListUpgrade] = useState<string | null>(null);

  const handleDeletePlan = (plan: WorkoutPlan) => {
    const { id } = plan, at = plans.findIndex((p) => p.id === id);
    setPlans((prev) => prev.filter((p) => p.id !== id));
    setListUpgrade(null);
    if (selectedPlan?.id === id) setSelectedPlan(null);
    if (editing?.id === id) setEditing(null);
    removeWithUndo(`${plan.title} deleted.`, {
      path: `/api/plans/${id}`,
      affects: /^\/api\/(plans|today|training)/,
      restore: () => setPlans((prev) => putBack(prev, plan, at)),
      failedText: `${plan.title} could not be deleted. It is back in your list.`,
      done: () => browserStorage()?.removeItem(planDraftKey(user?.id ?? '', id)),
    });
  };

  const handleDuplicateCircuit = async (plan: WorkoutPlan) => {
    if (!plan.circuit) return;
    setListUpgrade(null);
    setDuplicatingId(plan.id);
    try {
      const body = buildPlanBody({
        title: `${plan.title} (copy)`.slice(0, 120),
        stations: stationsFromPlan(plan),
        circuit: plan.circuit,
        scheduledDays: plan.scheduledDays,
        base: { goal: plan.goal, experience: plan.experience, location: plan.location },
      });
      const res = await apiRequest<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: JSON.stringify(body) });
      setPlans((prev) => putBack(prev, res.plan, 0));
      setSelectedPlan(res.plan);
      notify('Circuit duplicated.', 'success');
    } catch (err) {
      const apiErr = err as ApiError;
      const msg = err instanceof Error ? err.message : 'Could not duplicate circuit.';
      if (apiErr.status === 403 && apiErr.data?.upgradeRequired) setListUpgrade(msg);
      else notify(msg, 'error');
    } finally {
      setDuplicatingId(null);
    }
  };

  // The saved plans (the thing people open this page for) come first and the builder sits below them.
  const isPro = user?.planTier === 'pro', usage = planUsage(plans.length, isPro, planLimits.savedPlans);
  const unfinished = planType === 'own' && !editing && !!readDraft(user?.id);
  const builderOrder = plans.length > 0 ? 'order-3' : '';
  // Editing starts from the newest version, not from the copy of the last visit.
  const settled = useSettled(8000), newest = editing && (plans.find((p) => p.id === editing.id) ?? editing);
  return (
    <div className="flex flex-col gap-6">
      <div className="order-1">
        <AreaHeader area="workouts" title="Workouts" current="workouts">
          {plans.length > 0 && (
            <button type="button" onClick={() => document.getElementById('plan-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className={BTN_GHOST}>
              {unfinished ? <Pencil className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}{unfinished ? 'Continue plan' : 'New plan'}
            </button>
          )}
        </AreaHeader>
      </div>

      <div id="plan-builder" role="radiogroup" aria-label="New plan type" className={`inline-flex self-start rounded-xl bg-black/5 dark:bg-white/5 p-1 ${builderOrder}`}>
        {PLAN_TYPES.map(({ id: k, label }) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={planType === k}
            onClick={() => {
              setPlanType(k);
              setEditing(null);
            }}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold ${
              planType === k ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {planType !== 'strength' && editing && !settled ? <div className={builderOrder}><SkeletonCard lines={5} label="Opening your plan" /></div> : planType === 'circuit' && (
        <div className={builderOrder}>
        <CircuitBuilder
          key={editing?.id ?? 'new'}
          initial={newest}
          onDone={(plan) => {
            setEditing(null);
            setPlanType('strength');
            if (plan) setSelectedPlan(plan);
          }}
        />
        </div>
      )}

      {planType === 'own' && (!editing || settled) && (
        <div className={builderOrder}>
          <PlanEditor
            key={editing?.id ?? 'new'}
            initial={newest}
            onDone={(plan) => {
              setEditing(null);
              if (plan) { setSelectedPlan(plan); document.getElementById('saved-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
            }}
          />
        </div>
      )}

      {planType === 'strength' && (
        <div className={builderOrder}>
          <WorkoutGenerator onSaved={(saved) => setSelectedPlan(saved[0])} />
        </div>
      )}

      {/* Saved Workout Plans */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 order-2">
        <div className="lg:col-span-5 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="saved-plans" className="scroll-mt-24 font-display text-lg font-bold">Saved plans{isPro && plans.length > 0 ? ` (${plans.length})` : ''}</h2>
            {!isPro && <p data-testid="plan-usage" className="font-mono-tabular text-sm font-semibold">{usage.label}</p>}
          </div>
          {usage.note && !listUpgrade && <p className="text-sm text-[#5A635C] dark:text-[#929B94]">{usage.note}</p>}
          {listUpgrade && (
            <div role="alert" className="rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{listUpgrade}</p>
              <button
                type="button"
                onClick={() => openPro('saved_plans')}
                className="min-h-[44px] rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
              >
                See what Pro adds
              </button>
            </div>
          )}
          {plans.length === 0 ? (
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 text-sm text-[#5A635C] dark:text-[#929B94]">
              No saved plans yet. Make your first one with the builder on this page.
            </div>
          ) : (
            plans.map((plan) => {
              const isSelected = (selectedPlan?.id ?? plans[0]?.id) === plan.id;
              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl border p-4 transition ${
                    isSelected
                      ? 'border-[#B7F36B] bg-white dark:bg-[#151917]'
                      : 'border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPlan(plan)}
                      className="text-left flex-1 min-w-0"
                    >
                      {plan.kind === 'circuit' && plan.circuit && (
                        <span className="mb-1 inline-flex items-center gap-1 rounded-md bg-[#B7F36B]/20 px-2 py-0.5 text-[11px] font-bold text-[#3d6b0f] dark:text-[#B7F36B]">
                          <Repeat className="h-3 w-3" aria-hidden="true" /> Circuit
                        </span>
                      )}
                      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                        {plan.kind === 'circuit' && plan.circuit
                          ? `${plan.circuit.rounds} ${plan.circuit.rounds === 1 ? 'round' : 'rounds'} · ${formatEstimate(estimatePlanSeconds(plan))}`
                          : `${plan.split} · ${plan.durationMin} min`}
                        {plan.scheduledDays.length ? ` · ${plan.scheduledDays.join(', ')}` : ''}
                      </p>
                      <h3 className="font-display text-base font-bold mt-0.5 truncate">{plan.title}</h3>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(plan);
                        setPlanType(plan.kind === 'circuit' ? 'circuit' : 'own');
                      }}
                      aria-label={`Edit ${plan.title}`}
                      className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-[#B7F36B]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {plan.kind === 'circuit' && (
                        <button
                          type="button"
                          onClick={() => handleDuplicateCircuit(plan)}
                          disabled={duplicatingId === plan.id}
                          aria-label={`Duplicate ${plan.title}`}
                          className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-[#B7F36B] disabled:opacity-50"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(plan)}
                      aria-label={`Delete ${plan.title}`}
                      className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                      {plan.kind === 'circuit' ? `${plan.exercises.length} stations` : `${plan.exercises.length} exercises`}
                      {plan.kind !== 'circuit' && new Set(plan.exercises.map((e) => e.supersetGroup).filter(Boolean)).size > 0 &&
                        ` · ${new Set(plan.exercises.map((e) => e.supersetGroup).filter(Boolean)).size} superset${
                          new Set(plan.exercises.map((e) => e.supersetGroup).filter(Boolean)).size === 1 ? '' : 's'
                        }`}
                    </span>
                    <button
                      type="button"
                      onClick={() => startWorkoutPlan(plan)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Start</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selected Workout Plan Details */}
        <div className="lg:col-span-7">
          {(selectedPlan || plans[0]) && (
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
              {(() => {
                const active = selectedPlan || plans[0];
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                          {active.kind === 'circuit' && active.circuit
                            ? `Circuit · ${active.circuit.rounds} rounds · ${active.circuit.intensity} · ${formatEstimate(estimatePlanSeconds(active))}`
                            : `${active.goal} · ${active.experience} · ${active.location}`}
                        </p>
                        <h2 className="font-display text-2xl font-bold mt-0.5">{active.title}</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => startWorkoutPlan(active)}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Start Session</span>
                      </button>
                    </div>

                    {active.kind === 'circuit' && active.circuit && (
                      <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                        Rest {active.circuit.restBetweenExercisesSec}s between exercises ·{' '}
                        {active.circuit.restBetweenRoundsSec}s between rounds
                      </p>
                    )}

                    {active.generation && (
                      <div className="space-y-2 text-sm">
                        <p>{active.generation.summary}</p>
                        {active.generation.limitations.map((l) => <p key={l} className="text-amber-800 dark:text-amber-300">{l}</p>)}
                        <p><span className="font-semibold">Warm-up ({active.generation.estimate.warmupMin} min): </span>{active.generation.warmup.join(' ')}</p>
                      </div>
                    )}

                    <div className="divide-y divide-black/8 dark:divide-white/8">
                      {active.exercises.map((ex, i) => (
                        <div
                          key={`${ex.exerciseId}-${i}`}
                          className={`py-3.5 flex items-center justify-between gap-3 sm:gap-4 ${
                            ex.supersetGroup ? 'border-l-4 border-[#B7F36B] pl-3' : ''
                          }`}
                        >
                          <FigureThumb id={ex.exerciseId} />
                          <div className="min-w-0 flex-1">
                            {ex.supersetGroup && active.exercises[i - 1]?.supersetGroup !== ex.supersetGroup && (
                              <span className="mb-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#3d6b0f] dark:text-[#B7F36B]">
                                <Link2 className="h-3 w-3" aria-hidden="true" /> Superset ·{' '}
                                {active.exercises.filter((x) => x.supersetGroup === ex.supersetGroup).length} exercises
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openExerciseDetail(ex.exerciseId)}
                              className="hit relative font-display text-sm font-bold hover:text-[#3d6b0f] dark:hover:text-[#B7F36B] text-left"
                            >
                              {i + 1}. {ex.exerciseName}
                            </button>
                            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                              {ex.targetMuscles.join(' · ')}
                              {ex.notes ? ` — ${ex.notes}` : ''}
                            </p>
                            {ex.why && <p className="mt-1 text-xs text-[#5A635C] dark:text-[#929B94]"><span className="font-semibold">Why: </span>{ex.why}</p>}
                          </div>
                          <div className="max-w-[50%] shrink-0 text-right font-mono-tabular text-xs">
                            <div className="font-semibold">
                              {active.kind === 'circuit'
                                ? targetLabel(stationsFromPlan(active)[i])
                                : setsLine(ex)}
                            </div>
                            {active.kind === 'circuit' ? (
                              ex.suggestedWeightKg ? (
                                <div className="text-[#5A635C] dark:text-[#929B94]">{wt(planW(ex.suggestedWeightKg))}</div>
                              ) : null
                            ) : (
                              <div className="text-[#5A635C] dark:text-[#929B94]">{weightsLine(ex) ? <span className="block">{weightsLine(ex)}</span> : null}{ex.restSec}s rest</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    {active.generation && (
                      <div className="space-y-2 text-sm">
                        <p><span className="font-semibold">Cooldown ({active.generation.estimate.cooldownMin} min): </span>{active.generation.cooldown.join(' ')}</p>
                        <p><span className="font-semibold">Progress: </span>{active.generation.progression}</p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {plans.length > 0 && <div className="order-4"><ProgrammeCard /></div>}
    </div>
  );
};
