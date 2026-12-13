import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  SkipForward,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StickFigurePlayer } from '../components/StickFigurePlayer';
import { apiRequest } from '../utils/api';
import { calculateSessionMetrics } from '../utils/fitnessMath';
import type { LoggedExercise, PersonalRecord, WorkoutPlan, WorkoutSession } from '../types/repwise';

export const ActiveWorkout: React.FC<{ plan: WorkoutPlan }> = ({ plan }) => {
  const {
    exercises,
    closeActiveWorkout,
    setSessions,
    setPersonalRecords,
    setConsumerTab,
    notify,
  } = useApp();

  const [exIndex, setExIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [sessionNotes, setSessionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<WorkoutSession | null>(null);

  const [loggedExercises, setLoggedExercises] = useState<LoggedExercise[]>(() =>
    plan.exercises.map((pe) => {
      const cat = exercises.find((e) => e.id === pe.exerciseId);
      const parsedReps = Number.parseInt(pe.reps, 10) || 10;
      const defaultWeight = pe.suggestedWeightKg ?? (cat?.equipment === 'Bodyweight' ? 0 : 20);
      return {
        exerciseId: pe.exerciseId,
        exerciseName: pe.exerciseName,
        muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
        sets: Array.from({ length: pe.sets }, (_, i) => ({
          setNumber: i + 1,
          reps: parsedReps,
          weightKg: defaultWeight,
          completed: false,
        })),
      };
    })
  );

  // Elapsed workout timer
  useEffect(() => {
    if (paused || completedSummary) return;
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [paused, completedSummary]);

  // Rest timer countdown
  useEffect(() => {
    if (paused || restRemaining <= 0 || completedSummary) return;
    const id = setInterval(() => setRestRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [paused, restRemaining, completedSummary]);

  const currentLogged = loggedExercises[exIndex];
  const currentCatalog = exercises.find((e) => e.id === currentLogged?.exerciseId) || exercises[0];
  const nextExercise = loggedExercises[exIndex + 1];

  const totalSetsCount = loggedExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedSetsCount = loggedExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0
  );
  const progressPct = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;

  const updateSetField = (setIdx: number, field: 'reps' | 'weightKg', value: number) => {
    setLoggedExercises((prev) =>
      prev.map((ex, i) =>
        i !== exIndex
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, [field]: Math.max(0, value) } : s)),
            }
      )
    );
  };

  const toggleSetCompleted = (setIdx: number) => {
    const wasCompleted = currentLogged.sets[setIdx].completed;
    setLoggedExercises((prev) =>
      prev.map((ex, i) =>
        i !== exIndex
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, completed: !s.completed } : s)),
            }
      )
    );
    if (!wasCompleted) {
      const restSec = plan.exercises[exIndex]?.restSec ?? 90;
      setRestRemaining(restSec);
    }
  };

  const addSet = () => {
    setLoggedExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIndex) return ex;
        const last = ex.sets[ex.sets.length - 1];
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              setNumber: ex.sets.length + 1,
              reps: last?.reps ?? 10,
              weightKg: last?.weightKg ?? 0,
              completed: false,
            },
          ],
        };
      })
    );
  };

  const handleFinishWorkout = async () => {
    // Auto-complete at least one set if user clicks finish immediately, or use checked sets
    const metrics = calculateSessionMetrics(loggedExercises);
    const payloadExercises =
      metrics.totalSets === 0
        ? loggedExercises.map((ex, idx) =>
            idx === 0
              ? { ...ex, sets: ex.sets.map((s, si) => (si === 0 ? { ...s, completed: true } : s)) }
              : ex
          )
        : loggedExercises;

    setSubmitting(true);
    try {
      const res = await apiRequest<{ session: WorkoutSession; personalRecords: PersonalRecord[] }>('/api/workouts', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          title: plan.title,
          durationSec: Math.max(60, elapsedSec),
          exercises: payloadExercises,
          notes: sessionNotes,
        }),
      });
      setSessions((prev) => [res.session, ...prev]);
      setPersonalRecords(res.personalRecords);
      setCompletedSummary(res.session);
      notify('Workout session saved to history.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save workout.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (completedSummary) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] p-7 space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">Session Complete</p>
            <h1 className="font-display text-3xl font-bold">{completedSummary.title}</h1>
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
              Logged and synced to your progress timeline.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3.5">
              <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Duration</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">
                {formatClock(completedSummary.durationSec)}
              </div>
            </div>
            <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3.5">
              <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Sets Done</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{completedSummary.totalSets}</div>
            </div>
            <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3.5">
              <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Total Reps</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">{completedSummary.totalReps}</div>
            </div>
            <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3.5">
              <div className="text-xs text-[#5A635C] dark:text-[#929B94]">Total Volume</div>
              <div className="font-mono-tabular text-xl font-bold mt-1">
                {completedSummary.totalVolumeKg.toLocaleString()} kg
              </div>
            </div>
          </div>

          {completedSummary.newPRs.length > 0 && (
            <div className="rounded-xl border border-[#B7F36B]/40 bg-[#B7F36B]/10 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#111412] dark:text-[#B7F36B]">
                <Trophy className="h-4 w-4" />
                <span>New Personal Records Set</span>
              </div>
              {completedSummary.newPRs.map((pr) => (
                <div key={pr.exerciseId} className="flex items-center justify-between text-sm">
                  <span>{pr.exerciseName}</span>
                  <span className="font-mono-tabular font-bold">
                    {pr.weightKg} kg × {pr.reps} ({pr.estimated1RM} kg 1RM)
                  </span>
                </div>
              ))}
            </div>
          )}

          {completedSummary.notes && (
            <div className="text-sm text-[#5A635C] dark:text-[#929B94]">
              <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">Notes: </span>
              {completedSummary.notes}
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                closeActiveWorkout();
                setConsumerTab('progress');
              }}
              className="flex-1 min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]"
            >
              View Progress Analytics
            </button>
            <button
              type="button"
              onClick={() => {
                closeActiveWorkout();
                setConsumerTab('home');
              }}
              className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Workout Top Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={closeActiveWorkout}
            aria-label="Exit active workout"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold truncate">{plan.title}</p>
            <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
              {formatClock(elapsedSec)} · {completedSetsCount}/{totalSetsCount} sets ({progressPct}%)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={handleFinishWorkout}
            disabled={submitting}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? 'Saving...' : 'Finish Workout'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
        <div className="h-full bg-[#B7F36B] transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Rest Timer Banner */}
      {restRemaining > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B7F36B]/50 bg-[#151917] px-5 py-3 text-[#F4F6F2]">
          <div className="flex items-center gap-2.5">
            <Timer className="h-5 w-5 text-[#B7F36B]" />
            <div>
              <p className="text-xs text-[#929B94]">Rest Timer</p>
              <p className="font-mono-tabular text-xl font-bold text-[#B7F36B]">{formatClock(restRemaining)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRestRemaining((r) => r + 15)}
              className="rounded-lg border border-white/15 px-3 py-1.5 font-mono-tabular text-xs font-semibold"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => setRestRemaining(0)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#B7F36B] px-3 py-1.5 text-xs font-semibold text-[#0B0D0C]"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Skip Rest</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Execution Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {currentCatalog && <StickFigurePlayer exercise={currentCatalog} />}
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                  Exercise {exIndex + 1} of {loggedExercises.length} · {currentLogged.muscleGroup}
                </p>
                <h2 className="font-display text-2xl font-bold">{currentLogged.exerciseName}</h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={exIndex === 0}
                  onClick={() => setExIndex((i) => Math.max(0, i - 1))}
                  aria-label="Previous exercise"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={exIndex >= loggedExercises.length - 1}
                  onClick={() => setExIndex((i) => Math.min(loggedExercises.length - 1, i + 1))}
                  aria-label="Next exercise"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sets Logger Table */}
            <div className="space-y-2">
              <div className="grid grid-cols-12 gap-2 px-2 text-[11px] font-medium text-[#5A635C] dark:text-[#929B94]">
                <span className="col-span-2">Set</span>
                <span className="col-span-4">Weight (kg)</span>
                <span className="col-span-4">Reps</span>
                <span className="col-span-2 text-right">Done</span>
              </div>

              {currentLogged.sets.map((s, si) => (
                <div
                  key={s.setNumber}
                  className={`grid grid-cols-12 items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                    s.completed
                      ? 'border-[#B7F36B]/50 bg-[#B7F36B]/10'
                      : 'border-black/8 dark:border-white/8'
                  }`}
                >
                  <span className="col-span-2 font-mono-tabular text-sm font-bold">{s.setNumber}</span>
                  <div className="col-span-4">
                    <input
                      type="number"
                      min={0}
                      step={2.5}
                      value={s.weightKg}
                      aria-label={`Set ${s.setNumber} weight in kg`}
                      onChange={(e) => updateSetField(si, 'weightKg', Number(e.target.value))}
                      className="w-full min-h-[38px] rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2.5 font-mono-tabular text-sm"
                    />
                  </div>
                  <div className="col-span-4">
                    <input
                      type="number"
                      min={0}
                      value={s.reps}
                      aria-label={`Set ${s.setNumber} repetitions`}
                      onChange={(e) => updateSetField(si, 'reps', Number(e.target.value))}
                      className="w-full min-h-[38px] rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2.5 font-mono-tabular text-sm"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => toggleSetCompleted(si)}
                      aria-label={`Mark set ${s.setNumber} ${s.completed ? 'incomplete' : 'complete'}`}
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition ${
                        s.completed
                          ? 'bg-[#B7F36B] text-[#0B0D0C]'
                          : 'border border-black/15 dark:border-white/15 text-[#929B94]'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addSet}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Set</span>
            </button>
          </div>

          {/* Session Notes & Next Exercise Preview */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 space-y-2">
              <label htmlFor="session-notes" className="text-xs font-semibold">
                Session Notes
              </label>
              <textarea
                id="session-notes"
                rows={2}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="Form cues, energy level, or weight notes..."
                className="w-full rounded-xl border border-black/10 dark:border-white/10 bg-transparent p-2.5 text-xs focus:border-[#B7F36B] focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 flex flex-col justify-between">
              <div>
                <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Up Next</p>
                <p className="font-display text-base font-bold mt-1">
                  {nextExercise ? nextExercise.exerciseName : 'Final Exercise — Ready to Finish'}
                </p>
              </div>
              {nextExercise && (
                <button
                  type="button"
                  onClick={() => setExIndex((i) => i + 1)}
                  className="mt-3 text-left text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
                >
                  Jump to {nextExercise.exerciseName} →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
