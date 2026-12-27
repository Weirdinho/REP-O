import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  Link2Off,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  SkipForward,
  Timer,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StickFigurePlayer } from '../components/StickFigurePlayer';
import { ModalSheet } from '../components/ModalSheet';
import { apiRequest } from '../utils/api';
import { announceBadges } from '../utils/badgeToast';
import type { BadgeUnlock } from '../types/engagement.ts';
import { calculateSessionMetrics } from '../utils/fitnessMath';
import { findAlternatives } from '../utils/alternatives';
import { DEFAULT_FILTERS, filterExercises, userEquipmentTags } from '../utils/exerciseFilters';
import {
  MAX_REPS,
  MAX_WEIGHT_KG,
  SET_TYPE_LABEL,
  buildPreviousMap,
  clampNumber,
  nextInSuperset,
  nextSetType,
  normalizeGroups,
  previousForSet,
  shouldStartRest,
  toggleSupersetWithNext,
} from '../utils/workoutLogic';
import type {
  Exercise,
  LoggedExercise,
  LoggedSet,
  PersonalRecord,
  SetType,
  WorkoutPlan,
  WorkoutSession,
} from '../types/repwise';

type SessionExercise = LoggedExercise & { key: string; restSec: number };

let keyCounter = 0;
const newKey = () => `ex-${Date.now().toString(36)}-${keyCounter++}`;

const formatClock = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

const makeSets = (count: number, reps: number, weightKg: number): LoggedSet[] =>
  Array.from({ length: Math.max(1, count) }, (_, i) => ({
    setNumber: i + 1,
    type: 'normal' as SetType,
    reps,
    weightKg,
    completed: false,
  }));

const SET_CHIP_STYLE: Record<SetType, string> = {
  normal: 'border-black/15 dark:border-white/15',
  warmup: 'border-dashed border-amber-500/70 text-amber-600 dark:text-amber-300 bg-amber-500/10',
  drop: 'border-sky-500/60 text-sky-700 dark:text-sky-300 bg-sky-500/10',
  failure: 'border-red-500/60 text-red-700 dark:text-red-300 bg-red-500/10',
};

/** Numeric text field that lets the user clear/retype freely, rejects negatives and clamps to a sensible range. */
const NumField: React.FC<{
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  max: number;
  min?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
}> = ({ value, onCommit, label, max, min = 0, integer, allowEmpty, placeholder }) => {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === undefined ? '' : String(value));
  }, [value]);

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      placeholder={placeholder}
      aria-label={label}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        if (!(integer ? /^\d*$/ : /^\d*\.?\d{0,2}$/).test(raw)) return; // no negatives, letters or exponents
        setText(raw);
        if (raw === '' || raw === '.') {
          if (allowEmpty) onCommit(undefined);
          return;
        }
        onCommit(clampNumber(Number(raw), min, max, integer));
      }}
      onBlur={() => {
        focused.current = false;
        setText(value === undefined ? '' : String(value));
      }}
      className="w-full min-h-[44px] rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F36B]/60"
    />
  );
};

interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export const ActiveWorkout: React.FC<{ plan: WorkoutPlan }> = ({ plan }) => {
  const {
    user,
    exercises,
    sessions,
    closeActiveWorkout,
    markWorkoutSaved,
    setSessions,
    setPersonalRecords,
    setConsumerTab,
    notify,
  } = useApp();

  const previousMap = useMemo(() => buildPreviousMap(sessions), [sessions]);
  const ownedEquipment = useMemo(
    () => userEquipmentTags(user?.profile.availableEquipment ?? []),
    [user?.profile.availableEquipment]
  );
  const isPro = user?.planTier === 'pro';

  const [exIndex, setExIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [sessionNotes, setSessionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<WorkoutSession | null>(null);
  const [showRpe, setShowRpe] = useState<Record<string, boolean>>({});
  const [swapOpen, setSwapOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const [loggedExercises, setLoggedExercises] = useState<SessionExercise[]>(() => {
    const groups = normalizeGroups(plan.exercises.map((pe) => pe.supersetGroup));
    return plan.exercises.map((pe, i) => {
      const cat = exercises.find((e) => e.id === pe.exerciseId);
      const parsedReps = clampNumber(Number.parseInt(pe.reps, 10) || 10, 1, MAX_REPS, true);
      const prevFirst = previousMap.get(pe.exerciseId)?.sets.find((s) => s.type !== 'warmup');
      const defaultWeight =
        pe.suggestedWeightKg ?? prevFirst?.weightKg ?? (cat?.equipment === 'Bodyweight' ? 0 : 20);
      return {
        key: newKey(),
        restSec: pe.restSec || 90,
        ...(groups[i] ? { supersetGroup: groups[i] } : {}),
        exerciseId: pe.exerciseId,
        exerciseName: pe.exerciseName,
        muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
        sets: makeSets(pe.sets, parsedReps, defaultWeight),
      };
    });
  });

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

  const completedSetsCount = loggedExercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0
  );

  // Warn before the tab is closed/reloaded mid-workout.
  useEffect(() => {
    if (completedSummary) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [completedSummary]);

  const safeIndex = Math.min(exIndex, Math.max(0, loggedExercises.length - 1));
  const currentLogged = loggedExercises[safeIndex];
  const currentCatalog: Exercise | undefined = exercises.find((e) => e.id === currentLogged?.exerciseId);
  const nextExercise = loggedExercises[safeIndex + 1];
  const groups = loggedExercises.map((e) => e.supersetGroup);

  const totalSetsCount = loggedExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const progressPct = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;

  const prev = currentLogged ? previousMap.get(currentLogged.exerciseId) : undefined;

  const patchCurrent = (fn: (ex: SessionExercise) => SessionExercise) =>
    setLoggedExercises((list) => list.map((ex, i) => (i === safeIndex ? fn(ex) : ex)));

  const patchSet = (setIdx: number, patch: Partial<LoggedSet>) =>
    patchCurrent((ex) => ({ ...ex, sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, ...patch } : s)) }));

  const toggleSetCompleted = (setIdx: number) => {
    const target = currentLogged.sets[setIdx];
    if (!target.completed && target.reps < 1) {
      notify('Enter at least 1 rep before ticking the set.', 'error');
      return;
    }
    const nowCompleted = !target.completed;
    const updated = loggedExercises.map((ex, i) =>
      i !== safeIndex
        ? ex
        : { ...ex, sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, completed: nowCompleted } : s)) }
    );
    setLoggedExercises(updated);
    if (!nowCompleted) return;

    // Rest only after the last exercise of a superset round (or immediately for a normal exercise).
    if (shouldStartRest(groups, safeIndex)) setRestRemaining(currentLogged.restSec || 90);
    else setRestRemaining(0);
    const open = updated.map((ex) => ex.sets.some((s) => !s.completed));
    const next = nextInSuperset(groups, open, safeIndex);
    if (next !== null) setExIndex(next);
  };

  const addSet = () =>
    patchCurrent((ex) => {
      const last = ex.sets[ex.sets.length - 1];
      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            setNumber: ex.sets.length + 1,
            type: 'normal',
            reps: last?.reps ?? 10,
            weightKg: last?.weightKg ?? 0,
            completed: false,
          },
        ],
      };
    });

  const removeSet = (setIdx: number) =>
    patchCurrent((ex) => ({
      ...ex,
      sets: ex.sets.filter((_, i) => i !== setIdx).map((s, i) => ({ ...s, setNumber: i + 1 })),
    }));

  const usePreviousForSet = (setIdx: number) => {
    const p = previousForSet(prev, currentLogged.sets, setIdx);
    if (p) patchSet(setIdx, { weightKg: p.weightKg, reps: p.reps });
  };

  const usePreviousForAll = () =>
    patchCurrent((ex) => ({
      ...ex,
      sets: ex.sets.map((s, i) => {
        if (s.completed) return s;
        const p = previousForSet(prev, ex.sets, i);
        return p ? { ...s, weightKg: p.weightKg, reps: p.reps } : s;
      }),
    }));

  const toggleSuperset = () =>
    setLoggedExercises((list) => {
      const g = toggleSupersetWithNext(
        list.map((e) => e.supersetGroup),
        safeIndex
      );
      return list.map((e, i) => {
        const { supersetGroup: _drop, ...rest } = e;
        return g[i] ? { ...rest, supersetGroup: g[i] } : rest;
      });
    });

  const applyGroups = (list: SessionExercise[]) => {
    const g = normalizeGroups(list.map((e) => e.supersetGroup));
    return list.map((e, i) => {
      const { supersetGroup: _drop, ...rest } = e;
      return g[i] ? { ...rest, supersetGroup: g[i] } : rest;
    });
  };

  const sessionDefaults = (cat: Exercise) => {
    const prevFirst = previousMap.get(cat.id)?.sets.find((s) => s.type !== 'warmup');
    const reps = clampNumber(Number.parseInt(cat.recommendedReps, 10) || 10, 1, MAX_REPS, true);
    const weight = prevFirst?.weightKg ?? (cat.equipment === 'Bodyweight' ? 0 : 20);
    return { reps, weight };
  };

  const swapExercise = (cat: Exercise) => {
    const { reps, weight } = sessionDefaults(cat);
    patchCurrent((ex) => ({
      ...ex,
      exerciseId: cat.id,
      exerciseName: cat.name,
      muscleGroup: cat.muscleGroup,
      // keep the planned number of sets, restart them for the new movement
      sets: makeSets(ex.sets.length, reps, weight),
    }));
    setSwapOpen(false);
    notify(`Swapped to ${cat.name}.`, 'success');
  };

  const addExercise = (cat: Exercise) => {
    const { reps, weight } = sessionDefaults(cat);
    const entry: SessionExercise = {
      key: newKey(),
      restSec: cat.recommendedRestSec || 90,
      exerciseId: cat.id,
      exerciseName: cat.name,
      muscleGroup: cat.muscleGroup,
      sets: makeSets(cat.recommendedSets || 3, reps, weight),
    };
    setLoggedExercises((list) => [...list, entry]);
    setExIndex(loggedExercises.length);
    setAddOpen(false);
    setAddQuery('');
    notify(`Added ${cat.name}.`, 'success');
  };

  const doRemoveCurrent = () => {
    setLoggedExercises((list) => applyGroups(list.filter((_, i) => i !== safeIndex)));
    setExIndex((i) => Math.max(0, Math.min(i, loggedExercises.length - 2)));
    setConfirm(null);
  };

  const requestRemove = () => {
    if (loggedExercises.length <= 1) return;
    const done = currentLogged.sets.filter((s) => s.completed).length;
    if (done === 0) {
      doRemoveCurrent();
      return;
    }
    setConfirm({
      title: `Remove ${currentLogged.exerciseName}?`,
      body: `${done} completed ${done === 1 ? 'set' : 'sets'} on this exercise will not be saved.`,
      confirmLabel: 'Remove exercise',
      onConfirm: doRemoveCurrent,
    });
  };

  const requestExit = () =>
    setConfirm({
      title: 'Discard this workout?',
      body:
        completedSetsCount > 0
          ? `You have ${completedSetsCount} completed ${completedSetsCount === 1 ? 'set' : 'sets'} that haven't been saved. Leaving now throws them away.`
          : 'Nothing has been logged yet. Leaving now ends this session without saving.',
      confirmLabel: 'Discard workout',
      onConfirm: () => {
        setConfirm(null);
        closeActiveWorkout();
      },
    });

  const handleFinishWorkout = async () => {
    // Only sets the athlete actually ticked are recorded; warm-ups don't count towards totals.
    if (calculateSessionMetrics(loggedExercises).totalSets === 0) {
      notify('Mark at least one working set (not a warm-up) as done before finishing.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payloadExercises: LoggedExercise[] = loggedExercises
        .filter((ex) => ex.sets.some((s) => s.completed))
        .map((ex) => ({
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          muscleGroup: ex.muscleGroup,
          ...(ex.supersetGroup ? { supersetGroup: ex.supersetGroup } : {}),
          sets: ex.sets.map((s, i) => ({
            setNumber: i + 1,
            type: s.type ?? 'normal',
            reps: s.reps,
            weightKg: s.weightKg,
            completed: s.completed,
            ...(s.rpe !== undefined ? { rpe: s.rpe } : {}),
          })),
        }));
      const res = await apiRequest<{ session: WorkoutSession; personalRecords: PersonalRecord[]; newBadges?: BadgeUnlock[] }>('/api/workouts', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          title: plan.title,
          durationSec: Math.max(60, elapsedSec),
          exercises: payloadExercises,
          notes: sessionNotes,
        }),
      });
      announceBadges(notify, res.newBadges);
      setSessions((prev) => [res.session, ...prev]);
      setPersonalRecords(res.personalRecords);
      setCompletedSummary(res.session);
      markWorkoutSaved();
      notify('Workout session saved to history.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save workout.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (completedSummary) {
    const warmupCount = loggedExercises.reduce(
      (acc, ex) => acc + ex.sets.filter((s) => s.completed && s.type === 'warmup').length,
      0
    );
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] p-5 sm:p-7 space-y-6">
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

          {warmupCount > 0 && (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
              {warmupCount} warm-up {warmupCount === 1 ? 'set was' : 'sets were'} logged but not counted in sets,
              volume or personal records.
            </p>
          )}

          {completedSummary.newPRs.length > 0 ? (
            <div
              role="status"
              className="rounded-xl border border-[#B7F36B]/40 bg-[#B7F36B]/10 p-4 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#111412] dark:text-[#B7F36B]">
                <Trophy className="h-4 w-4" />
                <span>
                  {completedSummary.newPRs.length === 1
                    ? 'New personal record!'
                    : `${completedSummary.newPRs.length} new personal records!`}
                </span>
              </div>
              {completedSummary.newPRs.map((pr) => (
                <div key={pr.exerciseId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{pr.exerciseName}</span>
                  <span className="font-mono-tabular font-bold shrink-0">
                    {pr.weightKg} kg × {pr.reps} ({pr.estimated1RM} kg 1RM)
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">No new personal records this session.</p>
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

  const availableCatalog = exercises.filter((e) => !(e.isPro && !isPro));
  const hiddenPro = exercises.length - availableCatalog.length;
  const addResults = filterExercises(availableCatalog, { ...DEFAULT_FILTERS, query: addQuery }).slice(0, 40);

  const addModal = (
        <ModalSheet
          title="Add exercise"
          description="Search the library and add an exercise to this workout."
          onClose={() => setAddOpen(false)}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#929B94]" />
            <input
              data-autofocus
              type="search"
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              aria-label="Search exercises"
              placeholder="Search by name, muscle or equipment"
              className="w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent pl-10 pr-3 text-sm focus:border-[#B7F36B] focus:outline-none"
            />
          </div>
          {addResults.length === 0 ? (
            <p className="mt-4 text-sm text-[#5A635C] dark:text-[#929B94]">
              No exercises match “{addQuery}”.
            </p>
          ) : (
            <ul className="mt-3 space-y-2" aria-label="Exercise results">
              {addResults.map((ex) => (
                <li key={ex.id}>
                  <button
                    type="button"
                    onClick={() => addExercise(ex)}
                    className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 p-3 text-left hover:border-[#B7F36B]"
                  >
                    <span className="block font-display text-sm font-bold">{ex.name}</span>
                    <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                      {ex.muscleGroup} · {ex.equipment}
                      {loggedExercises.some((l) => l.exerciseId === ex.id) ? ' · already in workout' : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hiddenPro > 0 && (
            <p className="mt-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
              {hiddenPro} Pro-only exercises are hidden on the free plan.
            </p>
          )}
        </ModalSheet>
      
  );

  if (!currentLogged) {
    return (
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-6 space-y-3">
        <p className="text-sm">This routine has no exercises yet.</p>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
        >
          <Plus className="h-4 w-4" /> Add exercise
        </button>
        <button
          type="button"
          onClick={closeActiveWorkout}
          className="ml-2 min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-4 text-sm font-semibold"
        >
          Back
        </button>
        {addOpen && addModal}
      </div>
    );
  }

  const groupMembers = (g?: number) =>
    g ? loggedExercises.filter((e) => e.supersetGroup === g).map((e) => e.exerciseName) : [];
  const inSuperset = !!currentLogged.supersetGroup;
  const linkedWithNext = inSuperset && nextExercise?.supersetGroup === currentLogged.supersetGroup;
  const rpeOpen = !!showRpe[currentLogged.key];
  const restHint =
    inSuperset && !shouldStartRest(groups, safeIndex)
      ? `Superset: rest starts after ${
          [...loggedExercises].reverse().find((e) => e.supersetGroup === currentLogged.supersetGroup)?.exerciseName
        }.`
      : null;

  // Strip segments: consecutive exercises of the same superset are bracketed together.
  const segments: Array<{ group?: number; items: number[] }> = [];
  loggedExercises.forEach((ex, i) => {
    const last = segments[segments.length - 1];
    if (ex.supersetGroup && last && last.group === ex.supersetGroup) last.items.push(i);
    else segments.push({ group: ex.supersetGroup, items: [i] });
  });

  const alternatives = currentCatalog
    ? findAlternatives(currentCatalog, availableCatalog, { owned: ownedEquipment, limit: 8 })
    : [];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Workout Top Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] px-3 sm:px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={requestExit}
            aria-label="Exit active workout"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 dark:border-white/10"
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
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={handleFinishWorkout}
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C] disabled:opacity-60"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? 'Saving...' : 'Finish'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-label="Workout progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPct}
        className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden"
      >
        <div className="h-full bg-[#B7F36B] transition-all duration-300" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Rest Timer Banner */}
      {restRemaining > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B7F36B]/50 bg-[#151917] px-4 sm:px-5 py-3 text-[#F4F6F2]">
          <div className="flex items-center gap-2.5">
            <Timer className="h-5 w-5 text-[#B7F36B]" />
            <div>
              <p className="text-xs text-[#929B94]">Rest Timer</p>
              <p className="font-mono-tabular text-xl font-bold text-[#B7F36B]" role="timer" aria-label="Rest remaining">
                {formatClock(restRemaining)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRestRemaining((r) => r + 15)}
              className="min-h-[44px] rounded-lg border border-white/15 px-3.5 font-mono-tabular text-xs font-semibold"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => setRestRemaining(0)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C]"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>Skip Rest</span>
            </button>
          </div>
        </div>
      )}

      {/* Exercise strip: jump anywhere, supersets are bracketed */}
      <nav aria-label="Workout exercises" className="flex items-stretch gap-2 overflow-x-auto pb-1">
        {segments.map((seg) => (
          <div
            key={seg.items[0]}
            className={`flex shrink-0 items-stretch gap-1.5 ${
              seg.group
                ? 'rounded-xl border border-[#B7F36B]/60 bg-[#B7F36B]/8 p-1 pl-2'
                : ''
            }`}
          >
            {seg.group && (
              <span className="flex items-center text-[10px] font-bold uppercase tracking-wide text-[#3d6b0f] dark:text-[#B7F36B] [writing-mode:vertical-rl] rotate-180">
                Superset
              </span>
            )}
            {seg.items.map((i) => {
              const ex = loggedExercises[i];
              const done = ex.sets.every((s) => s.completed);
              return (
                <button
                  key={ex.key}
                  type="button"
                  onClick={() => setExIndex(i)}
                  aria-current={i === safeIndex ? 'step' : undefined}
                  className={`flex min-h-[44px] max-w-[11rem] items-center gap-1.5 rounded-lg border px-3 text-left text-xs font-semibold ${
                    i === safeIndex
                      ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]'
                      : 'border-black/12 dark:border-white/12 bg-white dark:bg-[#151917]'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5 shrink-0" aria-label="All sets done" /> : (
                    <span className="font-mono-tabular opacity-70">{i + 1}</span>
                  )}
                  <span className="truncate">{ex.exerciseName}</span>
                </button>
              );
            })}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-black/25 dark:border-white/25 px-3 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add exercise</span>
        </button>
      </nav>

      {/* Main Execution Split */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {currentCatalog && <StickFigurePlayer exercise={currentCatalog} />}
        </div>

        <div className="lg:col-span-7 space-y-4 sm:space-y-5">
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                  Exercise {safeIndex + 1} of {loggedExercises.length} · {currentLogged.muscleGroup}
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold break-words">{currentLogged.exerciseName}</h2>
                {inSuperset && (
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[#B7F36B]/20 px-2 py-0.5 text-[11px] font-bold text-[#3d6b0f] dark:text-[#B7F36B]">
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    Superset: {groupMembers(currentLogged.supersetGroup).join(' + ')}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => setExIndex(Math.max(0, safeIndex - 1))}
                  aria-label="Previous exercise"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= loggedExercises.length - 1}
                  onClick={() => setExIndex(Math.min(loggedExercises.length - 1, safeIndex + 1))}
                  aria-label="Next exercise"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Exercise actions */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSwapOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Swap exercise</span>
              </button>
              {nextExercise && (
                <button
                  type="button"
                  onClick={toggleSuperset}
                  aria-pressed={linkedWithNext}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                    linkedWithNext
                      ? 'border-[#B7F36B] bg-[#B7F36B]/15'
                      : 'border-black/12 dark:border-white/12'
                  }`}
                >
                  {linkedWithNext ? <Link2Off className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  <span>{linkedWithNext ? 'Unlink superset' : `Superset with ${nextExercise.exerciseName}`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRpe((m) => ({ ...m, [currentLogged.key]: !rpeOpen }))}
                aria-pressed={rpeOpen}
                className={`inline-flex min-h-[44px] items-center rounded-xl border px-3 text-xs font-semibold ${
                  rpeOpen ? 'border-[#B7F36B] bg-[#B7F36B]/15' : 'border-black/12 dark:border-white/12'
                }`}
              >
                {rpeOpen ? 'Hide RPE' : 'Add RPE'}
              </button>
              <button
                type="button"
                onClick={requestRemove}
                disabled={loggedExercises.length <= 1}
                title={loggedExercises.length <= 1 ? 'A workout needs at least one exercise' : undefined}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold text-red-600 dark:text-red-300 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove</span>
              </button>
            </div>

            {restHint && <p className="text-xs text-[#5A635C] dark:text-[#929B94]">{restHint}</p>}

            {/* Previous performance summary */}
            {prev && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/4 dark:bg-white/4 px-3 py-2">
                <p className="text-xs text-[#5A635C] dark:text-[#929B94] min-w-0">
                  <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">
                    Last time (
                    {new Date(prev.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    ):
                  </span>{' '}
                  <span className="font-mono-tabular">
                    {prev.sets
                      .filter((s) => s.type !== 'warmup')
                      .map((s) => `${fmtKg(s.weightKg)}×${s.reps}`)
                      .join(', ') || 'warm-ups only'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={usePreviousForAll}
                  className="min-h-[44px] rounded-lg border border-[#B7F36B]/60 px-3 text-xs font-semibold text-[#111412] dark:text-[#B7F36B]"
                >
                  Use previous for all
                </button>
              </div>
            )}

            {/* Sets Logger */}
            <div className="space-y-2">
              <div className="grid grid-cols-[3.5rem_1fr_1fr_2.75rem] gap-2 px-1 text-[11px] font-medium text-[#5A635C] dark:text-[#929B94]">
                <span>Set</span>
                <span>Weight (kg)</span>
                <span>Reps</span>
                <span className="text-right">Done</span>
              </div>

              {currentLogged.sets.map((s, si) => {
                const type = s.type ?? 'normal';
                const p = previousForSet(prev, currentLogged.sets, si);
                return (
                  <div
                    key={si}
                    className={`rounded-xl border px-2 py-2 transition ${
                      s.completed
                        ? 'border-[#B7F36B]/50 bg-[#B7F36B]/10'
                        : type === 'warmup'
                          ? 'border-dashed border-amber-500/50 bg-amber-500/5'
                          : 'border-black/8 dark:border-white/8'
                    }`}
                  >
                    <div className="grid grid-cols-[3.5rem_1fr_1fr_2.75rem] items-center gap-2">
                      <button
                        type="button"
                        onClick={() => patchSet(si, { type: nextSetType(type) })}
                        aria-label={`Set ${si + 1} type: ${SET_TYPE_LABEL[type]}. Tap to change.`}
                        className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg border leading-tight ${SET_CHIP_STYLE[type]}`}
                      >
                        <span className="font-mono-tabular text-sm font-bold">{si + 1}</span>
                        <span className="text-[10px] font-semibold">{SET_TYPE_LABEL[type]}</span>
                      </button>
                      <NumField
                        value={s.weightKg}
                        max={MAX_WEIGHT_KG}
                        label={`Set ${si + 1} weight in kg`}
                        onCommit={(v) => patchSet(si, { weightKg: v ?? 0 })}
                      />
                      <NumField
                        value={s.reps}
                        max={MAX_REPS}
                        integer
                        label={`Set ${si + 1} repetitions`}
                        onCommit={(v) => patchSet(si, { reps: v ?? 0 })}
                      />
                      <button
                        type="button"
                        onClick={() => toggleSetCompleted(si)}
                        aria-pressed={s.completed}
                        aria-label={`Mark set ${si + 1} ${s.completed ? 'incomplete' : 'complete'}`}
                        className={`inline-flex h-11 w-11 items-center justify-center justify-self-end rounded-xl transition ${
                          s.completed
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/15 dark:border-white/15 text-[#929B94]'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>

                    {(p || rpeOpen || type === 'warmup') && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1">
                        {p && (
                          <button
                            type="button"
                            onClick={() => usePreviousForSet(si)}
                            aria-label={`Use previous for set ${si + 1}: ${fmtKg(p.weightKg)} kilograms for ${p.reps} reps`}
                            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs text-[#5A635C] dark:text-[#929B94]"
                          >
                            <span>Prev</span>
                            <span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">
                              {fmtKg(p.weightKg)} kg × {p.reps}
                            </span>
                            <span className="rounded-md border border-[#B7F36B]/60 px-2 py-1 font-semibold text-[#111412] dark:text-[#B7F36B]">
                              Use
                            </span>
                          </button>
                        )}
                        {rpeOpen && (
                          <label className="inline-flex items-center gap-2 text-xs text-[#5A635C] dark:text-[#929B94]">
                            RPE
                            <span className="w-20">
                              <NumField
                                value={s.rpe}
                                min={1}
                                max={10}
                                allowEmpty
                                placeholder="1–10"
                                label={`Set ${si + 1} RPE, 1 to 10`}
                                onCommit={(v) => patchSet(si, { rpe: v })}
                              />
                            </span>
                          </label>
                        )}
                        {type === 'warmup' && (
                          <span className="text-[11px] text-amber-700 dark:text-amber-300">
                            Warm-up — not counted in volume or PRs
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
              Tap a set's tag to cycle Normal → Warm-up → Drop → Failure. Warm-up sets don't count toward volume,
              set totals or personal records.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addSet}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Set</span>
              </button>
              {currentLogged.sets.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeSet(currentLogged.sets.length - 1)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
                >
                  <span>Remove last set</span>
                </button>
              )}
            </div>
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
                  onClick={() => setExIndex(safeIndex + 1)}
                  className="mt-3 min-h-[44px] text-left text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
                >
                  Jump to {nextExercise.exerciseName} →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Swap exercise */}
      {swapOpen && (
        <ModalSheet
          title="Swap exercise"
          description={`Replace ${currentLogged.exerciseName}. Your ${currentLogged.sets.length} planned sets are kept.`}
          onClose={() => setSwapOpen(false)}
        >
          {currentLogged.sets.some((s) => s.completed) && (
            <p className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
              Sets you've already ticked on {currentLogged.exerciseName} will be reset.
            </p>
          )}
          {alternatives.length === 0 ? (
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
              No suitable alternatives found for this exercise. Try “Add exercise” to pick anything from the library.
            </p>
          ) : (
            <ul className="space-y-2">
              {alternatives.map((alt, i) => (
                <li key={alt.exercise.id}>
                  <button
                    type="button"
                    data-autofocus={i === 0 ? '' : undefined}
                    onClick={() => swapExercise(alt.exercise)}
                    className="w-full min-h-[44px] rounded-xl border border-black/10 dark:border-white/10 p-3 text-left hover:border-[#B7F36B]"
                  >
                    <span className="block font-display text-sm font-bold">{alt.exercise.name}</span>
                    <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                      {alt.exercise.muscleGroup} · {alt.exercise.equipment}
                    </span>
                    <span className="mt-1 block text-xs font-semibold text-[#3d6b0f] dark:text-[#B7F36B]">
                      {alt.reason}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ownedEquipment.size <= 1 && (
            <p className="mt-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
              Add your equipment in your profile to get alternatives you can do with what you own.
            </p>
          )}
        </ModalSheet>
      )}

      {addOpen && addModal}

      {/* Confirm discard / remove */}
      {confirm && (
        <ModalSheet title={confirm.title} description={confirm.body} onClose={() => setConfirm(null)}>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              data-autofocus
              onClick={() => setConfirm(null)}
              className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold"
            >
              Keep going
            </button>
            <button
              type="button"
              onClick={confirm.onConfirm}
              className="min-h-[44px] rounded-xl bg-red-600 px-5 text-sm font-semibold text-white"
            >
              {confirm.confirmLabel}
            </button>
          </div>
        </ModalSheet>
      )}
    </div>
  );
};
