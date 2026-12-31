import { planW, wt } from '../utils/units';
import React, { useState } from 'react';
import { Copy, Info, Link2, Link2Off, Pencil, Play, Plus, RefreshCw, Repeat, Save, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { buildStructuredPlan } from '../utils/fitnessMath';
import { normalizeGroups, toggleSupersetWithNext } from '../utils/workoutLogic';
import { CircuitBuilder } from '../components/circuit/CircuitBuilder';
import { buildPlanBody, estimatePlanSeconds, formatEstimate, stationsFromPlan, targetLabel } from '../utils/circuitLogic';
import type { ApiError } from '../utils/api';
import type {
  FitnessExperience,
  FitnessGoal,
  MuscleGroup,
  TrainingSplit,
  WorkoutLocation,
  WorkoutPlan,
} from '../types/repwise';

const SPLITS: TrainingSplit[] = [
  'Push/Pull/Legs',
  'Upper/Lower',
  'Full Body',
  'Bro Split',
  'Strength Program',
  'Home Bodyweight',
];

const MUSCLES: MuscleGroup[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Abs & Core',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Full Body',
];

export const WorkoutPlanner: React.FC = () => {
  const {
    user,
    exercises,
    plans,
    setPlans,
    startWorkoutPlan,
    openExerciseDetail,
    integrations,
    setConsumerTab,
    openTab,
    notify,
  } = useApp();

  const [goal, setGoal] = useState<FitnessGoal>(user?.profile.goal ?? 'Muscle building');
  const [experience, setExperience] = useState<FitnessExperience>(user?.profile.experience ?? 'Intermediate');
  const [location, setLocation] = useState<WorkoutLocation>(user?.profile.location ?? 'Both');
  const [split, setSplit] = useState<TrainingSplit>('Upper/Lower');
  const [durationMin, setDurationMin] = useState<number>(user?.profile.sessionDurationMin ?? 45);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(user?.profile.daysPerWeek ?? 4);
  const [targetMuscles, setTargetMuscles] = useState<MuscleGroup[]>(
    user?.profile.targetMuscles ?? ['Chest', 'Back', 'Quadriceps']
  );

  const [draftPlan, setDraftPlan] = useState<Omit<WorkoutPlan, 'id' | 'createdAt'> | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<WorkoutPlan | null>(null);
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);
  const [planType, setPlanType] = useState<'strength' | 'circuit'>('strength');
  const [editingCircuit, setEditingCircuit] = useState<WorkoutPlan | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [listUpgrade, setListUpgrade] = useState<string | null>(null);

  const toggleMuscle = (m: MuscleGroup) => {
    setTargetMuscles((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleGenerateWithAI = async () => {
    setAiError(null);
    setGenerating(true);
    try {
      const res = await apiRequest<{ configured: boolean; planDraft: Omit<WorkoutPlan, 'id' | 'createdAt'> }>(
        '/api/ai/workout-plan',
        {
          method: 'POST',
          body: JSON.stringify({
            goal,
            experience,
            location,
            availableEquipment: user?.profile.availableEquipment ?? [],
            targetMuscles,
            durationMin,
            split,
            daysPerWeek,
          }),
        }
      );
      setDraftPlan(res.planDraft);
      notify('AI workout routine generated.', 'success');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI generation unavailable.');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateStructured = () => {
    setAiError(null);
    const built = buildStructuredPlan(
      {
        goal,
        experience,
        location,
        availableEquipment: user?.profile.availableEquipment ?? [],
        targetMuscles,
        durationMin,
        split,
        daysPerWeek,
      },
      exercises
    );
    setDraftPlan(built);
    notify('Structured routine built from your training profile.', 'success');
  };

  const handleSaveDraft = async () => {
    if (!draftPlan) return;
    setSaving(true);
    setUpgradePrompt(null);
    try {
      const groups = normalizeGroups(draftPlan.exercises.map((e) => e.supersetGroup));
      const body = {
        ...draftPlan,
        exercises: draftPlan.exercises.map(({ supersetGroup: _g, ...rest }, i) =>
          groups[i] ? { ...rest, supersetGroup: groups[i] } : rest
        ),
      };
      const res = await apiRequest<{ plan: WorkoutPlan }>('/api/plans', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setPlans((prev) => [res.plan, ...prev]);
      setSelectedPlan(res.plan);
      setDraftPlan(null);
      notify('Workout plan saved to your library.', 'success');
    } catch (err) {
      const apiErr = err as ApiError;
      const msg = err instanceof Error ? err.message : 'Could not save plan.';
      if (apiErr.status === 403 && apiErr.data?.upgradeRequired) {
        setUpgradePrompt(msg);
      } else {
        notify(msg, 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async (id: string) => {
    try {
      await apiRequest(`/api/plans/${id}`, { method: 'DELETE' });
      setPlans((prev) => prev.filter((p) => p.id !== id));
      if (selectedPlan?.id === id) setSelectedPlan(null);
      notify('Workout plan deleted.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete plan.', 'error');
    }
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
      setPlans((prev) => [res.plan, ...prev]);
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

  const updateDraftExercise = (idx: number, field: 'sets' | 'reps' | 'restSec', val: number | string) => {
    if (!draftPlan) return;
    const next = [...draftPlan.exercises];
    next[idx] = { ...next[idx], [field]: val };
    setDraftPlan({ ...draftPlan, exercises: next });
  };

  const toggleDraftSuperset = (idx: number) => {
    if (!draftPlan) return;
    const g = toggleSupersetWithNext(
      draftPlan.exercises.map((e) => e.supersetGroup),
      idx
    );
    setDraftPlan({
      ...draftPlan,
      exercises: draftPlan.exercises.map(({ supersetGroup: _g, ...rest }, i) =>
        g[i] ? { ...rest, supersetGroup: g[i] } : rest
      ),
    });
  };

  // On phones the saved routines (the thing people open this page for) come first and the builder sits below them.
  const builderOrder = plans.length > 0 ? 'max-lg:order-3' : '';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 max-lg:order-1">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Personalized Routine Builder · {plans.length} Saved Plans
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Workout Planner</h1>
        </div>
        {plans.length > 0 && (
          <button
            type="button"
            onClick={() => document.getElementById('routine-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="min-h-[44px] rounded-xl border border-black/15 px-3.5 text-xs font-semibold dark:border-white/15 lg:hidden"
          >
            + New routine
          </button>
        )}
        <div role="group" aria-label="Workout area" className="inline-flex rounded-xl bg-black/5 dark:bg-white/5 p-1">
          <button
            type="button"
            aria-pressed="true"
            className="min-h-[44px] rounded-lg bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C]"
          >
            Strength &amp; circuits
          </button>
          <button
            type="button"
            aria-pressed="false"
            onClick={() => openTab('cardio')}
            className="min-h-[44px] rounded-lg px-3.5 text-xs font-semibold text-[#5A635C] dark:text-[#929B94]"
          >
            Cardio
          </button>
        </div>
      </div>

      <div id="routine-builder" role="radiogroup" aria-label="New plan type" className={`inline-flex self-start rounded-xl bg-black/5 dark:bg-white/5 p-1 ${builderOrder}`}>
        {(['strength', 'circuit'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={planType === k}
            onClick={() => {
              setPlanType(k);
              if (k === 'strength') setEditingCircuit(null);
            }}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-semibold ${
              planType === k ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
            }`}
          >
            {k === 'strength' ? 'Strength' : 'Circuit'}
          </button>
        ))}
      </div>

      {planType === 'circuit' && (
        <div className={builderOrder}>
        <CircuitBuilder
          key={editingCircuit?.id ?? 'new'}
          initial={editingCircuit}
          onDone={(plan) => {
            setEditingCircuit(null);
            setPlanType('strength');
            if (plan) setSelectedPlan(plan);
          }}
        />
        </div>
      )}

      {/* Configurator */}
      {planType === 'strength' && (
      <div className={`rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 sm:p-6 space-y-5 ${builderOrder}`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="wp-split" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
              Training Split
            </label>
            <select
              id="wp-split"
              value={split}
              onChange={(e) => setSplit(e.target.value as TrainingSplit)}
              className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
            >
              {SPLITS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="wp-goal" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
              Fitness Goal
            </label>
            <select
              id="wp-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value as FitnessGoal)}
              className="w-full min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm"
            >
              {(['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness'] as FitnessGoal[]).map(
                (g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                )
              )}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="wp-loc" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
              Location & Level
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                id="wp-loc"
                value={location}
                onChange={(e) => setLocation(e.target.value as WorkoutLocation)}
                className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
              >
                <option value="Both">Both</option>
                <option value="Gym">Gym</option>
                <option value="Home">Home</option>
              </select>
              <select
                aria-label="Experience level"
                value={experience}
                onChange={(e) => setExperience(e.target.value as FitnessExperience)}
                className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="wp-dur" className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
              Duration & Frequency
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                id="wp-dur"
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
              >
                {[25, 35, 45, 60, 75].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
              <select
                aria-label="Days per week"
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                className="min-h-[42px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-2.5 text-xs"
              >
                {[2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>
                    {d}d/wk
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Target Muscle Priority</span>
          <div className="flex flex-wrap gap-1.5">
            {MUSCLES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => toggleMuscle(m)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  targetMuscles.includes(m)
                    ? 'bg-[#B7F36B] text-[#0B0D0C]'
                    : 'bg-black/5 dark:bg-white/5 text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {aiError && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 dark:border-white/8 pt-4">
          <p className="text-[11px] text-[#5A635C] dark:text-[#929B94] max-w-md">
            Training routines are informational guidance—not medical prescriptions or guaranteed fitness outcomes.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleGenerateStructured}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/15 dark:border-white/15 px-4 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Plus className="h-4 w-4" />
              <span>Build Split Routine</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateWithAI}
              disabled={generating}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-xs font-semibold text-[#0B0D0C] hover:brightness-95 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {generating
                  ? 'Generating AI Plan...'
                  : integrations.geminiConfigured
                  ? 'Generate with REPWISE AI'
                  : 'Generate with AI (Unavailable)'}
              </span>
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Generated Draft Preview & Editor */}
      {planType === 'strength' && draftPlan && (
        <div className="max-lg:order-1">
        <div className="rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">
                {draftPlan.source === 'ai' ? 'AI Generated Routine Draft' : 'Custom Split Draft'}
              </p>
              <input
                type="text"
                value={draftPlan.title}
                aria-label="Workout plan title"
                onChange={(e) => setDraftPlan({ ...draftPlan, title: e.target.value })}
                className="mt-1 font-display text-xl font-bold bg-transparent border-b border-transparent focus:border-[#B7F36B] focus:outline-none"
              />
              <p className="text-xs text-[#5A635C] dark:text-[#929B94] mt-1">
                {draftPlan.split} · {draftPlan.durationMin} min · Days: {draftPlan.scheduledDays.join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={draftPlan.source === 'ai' ? handleGenerateWithAI : handleGenerateStructured}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Plan'}</span>
              </button>
            </div>
          </div>

          {upgradePrompt && (
            <div role="alert" className="rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{upgradePrompt}</p>
              <button
                type="button"
                onClick={() => setConsumerTab('pricing')}
                className="min-h-[44px] rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
              >
                See REPWISE Pro
              </button>
            </div>
          )}

          <div>
            {draftPlan.exercises.map((ex, idx) => {
              const linkedNext = !!ex.supersetGroup && draftPlan.exercises[idx + 1]?.supersetGroup === ex.supersetGroup;
              const linkedPrev = !!ex.supersetGroup && draftPlan.exercises[idx - 1]?.supersetGroup === ex.supersetGroup;
              const isLast = idx === draftPlan.exercises.length - 1;
              return (
              <React.Fragment key={`${ex.exerciseId}-${idx}`}>
              <div
                className={`py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  ex.supersetGroup ? 'border-l-4 border-[#B7F36B] pl-3' : ''
                } ${linkedPrev ? '' : 'border-t border-black/8 dark:border-white/8 first:border-t-0'}`}
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => openExerciseDetail(ex.exerciseId)}
                    className="font-display text-sm font-bold hover:text-[#B7F36B] text-left"
                  >
                    {ex.exerciseName}
                  </button>
                  <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                    {ex.targetMuscles.join(' · ')}
                    {ex.suggestedWeightKg ? ` · Suggested ${wt(planW(ex.suggestedWeightKg))}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
                    Sets
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={ex.sets}
                      onChange={(e) => updateDraftExercise(idx, 'sets', Number(e.target.value))}
                      className="ml-1.5 w-14 rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2 py-1 font-mono-tabular text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
                    Reps
                    <input
                      type="text"
                      value={ex.reps}
                      onChange={(e) => updateDraftExercise(idx, 'reps', e.target.value)}
                      className="ml-1.5 w-16 rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2 py-1 font-mono-tabular text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
                    Rest(s)
                    <input
                      type="number"
                      step={15}
                      min={15}
                      value={ex.restSec}
                      onChange={(e) => updateDraftExercise(idx, 'restSec', Number(e.target.value))}
                      className="ml-1.5 w-16 rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2 py-1 font-mono-tabular text-xs"
                    />
                  </label>
                </div>
              </div>
              {!isLast && (
                <div className={`flex ${linkedNext ? 'border-l-4 border-[#B7F36B] pl-3' : ''}`}>
                  <button
                    type="button"
                    onClick={() => toggleDraftSuperset(idx)}
                    aria-pressed={linkedNext}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                      linkedNext
                        ? 'bg-[#B7F36B]/20 text-[#3d6b0f] dark:text-[#B7F36B]'
                        : 'text-[#5A635C] dark:text-[#929B94] hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {linkedNext ? <Link2Off className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                    <span>
                      {linkedNext ? 'Linked as superset — tap to unlink' : `Superset ${ex.exerciseName} with next`}
                    </span>
                  </button>
                </div>
              )}
              </React.Fragment>
              );
            })}
          </div>
        </div>
        </div>
      )}

      {/* Saved Workout Plans */}
      <div className="grid gap-5 lg:grid-cols-12 max-lg:order-2">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-lg font-bold">Saved Routines</h2>
          {listUpgrade && (
            <div role="alert" className="rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{listUpgrade}</p>
              <button
                type="button"
                onClick={() => setConsumerTab('pricing')}
                className="min-h-[44px] rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
              >
                See REPWISE Pro
              </button>
            </div>
          )}
          {plans.length === 0 ? (
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 text-sm text-[#5A635C] dark:text-[#929B94]">
              No saved routines yet. Build or generate one above.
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
                    {plan.kind === 'circuit' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCircuit(plan);
                            setPlanType('circuit');
                          }}
                          aria-label={`Edit ${plan.title}`}
                          className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-[#B7F36B]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateCircuit(plan)}
                          disabled={duplicatingId === plan.id}
                          aria-label={`Duplicate ${plan.title}`}
                          className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-[#B7F36B] disabled:opacity-50"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(plan.id)}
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

                    <div className="divide-y divide-black/8 dark:divide-white/8">
                      {active.exercises.map((ex, i) => (
                        <div
                          key={`${ex.exerciseId}-${i}`}
                          className={`py-3.5 flex items-center justify-between gap-4 ${
                            ex.supersetGroup ? 'border-l-4 border-[#B7F36B] pl-3' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            {ex.supersetGroup && active.exercises[i - 1]?.supersetGroup !== ex.supersetGroup && (
                              <span className="mb-0.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#3d6b0f] dark:text-[#B7F36B]">
                                <Link2 className="h-3 w-3" aria-hidden="true" /> Superset ·{' '}
                                {active.exercises.filter((x) => x.supersetGroup === ex.supersetGroup).length} exercises
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openExerciseDetail(ex.exerciseId)}
                              className="font-display text-sm font-bold hover:text-[#B7F36B] text-left"
                            >
                              0{i + 1}. {ex.exerciseName}
                            </button>
                            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                              {ex.targetMuscles.join(' · ')}
                              {ex.notes ? ` — ${ex.notes}` : ''}
                            </p>
                          </div>
                          <div className="text-right font-mono-tabular text-xs shrink-0">
                            <div className="font-semibold">
                              {active.kind === 'circuit'
                                ? targetLabel(stationsFromPlan(active)[i])
                                : `${ex.sets} × ${ex.reps}`}
                            </div>
                            {active.kind === 'circuit' ? (
                              ex.suggestedWeightKg ? (
                                <div className="text-[#5A635C] dark:text-[#929B94]">{wt(planW(ex.suggestedWeightKg))}</div>
                              ) : null
                            ) : (
                              <div className="text-[#5A635C] dark:text-[#929B94]">{ex.restSec}s rest</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
