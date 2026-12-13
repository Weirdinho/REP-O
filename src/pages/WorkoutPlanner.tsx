import React, { useState } from 'react';
import { Info, Play, Plus, RefreshCw, Save, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { buildStructuredPlan } from '../utils/fitnessMath';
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
    try {
      const res = await apiRequest<{ plan: WorkoutPlan }>('/api/plans', {
        method: 'POST',
        body: JSON.stringify(draftPlan),
      });
      setPlans((prev) => [res.plan, ...prev]);
      setSelectedPlan(res.plan);
      setDraftPlan(null);
      notify('Workout plan saved to your library.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save plan.';
      notify(msg, 'error');
      if (msg.toLowerCase().includes('upgrade')) {
        setConsumerTab('pricing');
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

  const updateDraftExercise = (idx: number, field: 'sets' | 'reps' | 'restSec', val: number | string) => {
    if (!draftPlan) return;
    const next = [...draftPlan.exercises];
    next[idx] = { ...next[idx], [field]: val };
    setDraftPlan({ ...draftPlan, exercises: next });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Personalized Routine Builder · {plans.length} Saved Plans
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Workout Planner</h1>
        </div>
      </div>

      {/* Configurator */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-5">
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
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300 flex items-start gap-2">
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
                  : 'Generate with AI (Requires Key)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Generated Draft Preview & Editor */}
      {draftPlan && (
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

          <div className="divide-y divide-black/8 dark:divide-white/8">
            {draftPlan.exercises.map((ex, idx) => (
              <div key={`${ex.exerciseId}-${idx}`} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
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
                    {ex.suggestedWeightKg ? ` · Suggested ${ex.suggestedWeightKg} kg` : ''}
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
            ))}
          </div>
        </div>
      )}

      {/* Saved Workout Plans */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-3">
          <h2 className="font-display text-lg font-bold">Saved Routines</h2>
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
                      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                        {plan.split} · {plan.durationMin} min · {plan.scheduledDays.join(', ')}
                      </p>
                      <h3 className="font-display text-base font-bold mt-0.5 truncate">{plan.title}</h3>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePlan(plan.id)}
                      aria-label={`Delete ${plan.title}`}
                      className="p-2 text-[#929B94] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                      {plan.exercises.length} exercises
                    </span>
                    <button
                      type="button"
                      onClick={() => startWorkoutPlan(plan)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C]"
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
                          {active.goal} · {active.experience} · {active.location}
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

                    <div className="divide-y divide-black/8 dark:divide-white/8">
                      {active.exercises.map((ex, i) => (
                        <div key={`${ex.exerciseId}-${i}`} className="py-3.5 flex items-center justify-between gap-4">
                          <div className="min-w-0">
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
                              {ex.sets} × {ex.reps}
                            </div>
                            <div className="text-[#5A635C] dark:text-[#929B94]">{ex.restSec}s rest</div>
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
