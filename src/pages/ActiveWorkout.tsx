import { plannedRest } from '../utils/preferences';
import { fromW, localizeResponse, maxW, startWeightKg, stepW, toW, vol, wUnit, wt } from '../utils/units';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Link2,
  Link2Off,
  Pause,
  Play,
  Plus,
  Repeat,
  Copy,
  Search,
  Timer,
  Minus,
  StickyNote,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExerciseFigure } from '../components/figure/ExerciseFigure';
import { FigureThumb } from '../components/figure/FigureThumb';
import { ExerciseAnatomyPanel } from '../components/anatomy/ExerciseAnatomyPanel';
import { ModalSheet } from '../components/ModalSheet';
import { NumField } from '../components/workout/NumField';
import { SetCount } from '../components/workout/SetInputs';
import { PlateCalculatorModal } from '../components/workout/PlateCalculatorModal';
import { SuggestedTarget } from '../components/workout/SuggestedTarget';
import { apiRequest } from '../utils/api';
import { FeedbackCard } from '../components/workout/FeedbackCard';
import { ShareWorkout } from '../components/workout/ShareWorkout';
import { RestTimer } from '../components/workout/RestTimer';
import { WorkoutResults } from '../components/workout/WorkoutResults';
import { announceRestDone, primeRestSound } from '../utils/restAlert';
import { restFor } from '../utils/exercisePrefs';
import { buildWorkoutSummary, type WorkoutSummary } from '../utils/workoutSummary';
import { resolveExerciseMuscles } from '../data/anatomy/resolve';
import { stepEntry } from '../utils/numberEntry';
import { guideFor, guideText, isTimed, openingSets, resizeRows, setsLine, weightSteps, weightsLine } from '../utils/setPlan';
import { missingInSet } from '../utils/workoutDraftCore';
import type { ApiError } from '../utils/api';
import type { PreviousPerformance as ApiPreviousPerformance } from '../utils/progressionEngine';
import { newClientId, syncRunner } from '../utils/syncQueue';
import {
  addRest, browserStorage, clearDraft, completeSet, elapsedSec, endRest, loadDraft, markNextSetStarted, newTimers,
  pauseRest, pauseTimers, restRemainingSec, resumeRest, resumeTimers, saveDraft, startRest, timersOnResume, DRAFT_VERSION,
  type DraftExercise, type DraftTimers, type OpenSet, type WorkoutDraft,
} from '../utils/workoutDraft';
import { clearResumeRequest, peekResumeRequest } from '../utils/workoutResume';
import { applyTarget, parseSuggestions, type Suggestion } from '../utils/workoutSuggest';
import { RewardPanel } from '../components/workout/RewardPanel';
import { minimumWarning, missedMinimums, onFinishScreen, recordsTitle } from '../utils/rewards';
import type { RewardSummary } from '../types/engagement.ts';
import { calculateSessionMetrics } from '../utils/fitnessMath';
import { findAlternatives } from '../utils/alternatives';
import { homeCheck } from '../utils/workoutGen/metadata';
import { DEFAULT_FILTERS, filterExercises, userEquipmentTags } from '../utils/exerciseFilters';
import {
  MAX_EXERCISE_NOTE,
  MAX_REPS,
  MAX_WEIGHT_KG,
  REST_CHOICES,
  SET_TYPE_HINT,
  SET_TYPE_LABEL,
  SET_TYPE_ORDER,
  currentSetIndex,
  buildPreviousMap,
  isValidTempo,
  nextInSuperset,
  normalizeGroups,
  previousForSet,
  sanitizeTempoInput,
  shouldStartRest,
  toggleSupersetWithNext,
} from '../utils/workoutLogic';
import type {
  Exercise,
  LoggedExercise,
  PersonalRecord,
  SetTarget,
  SetType,
  WorkoutPlan,
  WorkoutSession,
} from '../types/repwise';

type SessionExercise = DraftExercise;

let keyCounter = 0;
const newKey = () => `ex-${Date.now().toString(36)}-${keyCounter++}`;

const formatClock = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

/** Sets as the workout opens. A number nobody has given yet stays missing and its box stays empty. */
const makeSets = (targets: SetTarget[]): OpenSet[] =>
  targets.map((t, i) => ({ setNumber: i + 1, type: 'normal' as SetType, reps: t.reps, weightKg: t.weightKg, completed: false }));
/** "60 kg × 8" as far as it is known. */
const setText = (s: OpenSet): string => [s.weightKg ? wt(s.weightKg) : '', s.reps ? (s.weightKg ? `${s.reps}` : `${s.reps} reps`) : ''].filter(Boolean).join(' × ');

const SET_CHIP_STYLE: Record<SetType, string> = {
  normal: 'border-black/15 dark:border-white/15',
  warmup: 'border-dashed border-amber-500/70 text-amber-600 dark:text-amber-300 bg-amber-500/10',
  drop: 'border-sky-500/60 text-sky-700 dark:text-sky-300 bg-sky-500/10',
  backoff: 'border-teal-500/60 text-teal-700 dark:text-teal-300 bg-teal-500/10',
  failure: 'border-red-500/60 text-red-700 dark:text-red-300 bg-red-500/10',
  restpause: 'border-violet-500/60 text-violet-700 dark:text-violet-300 bg-violet-500/10',
};

interface SaveResponse {
  session: WorkoutSession;
  personalRecords?: PersonalRecord[];
  rewards?: RewardSummary | null;
  duplicate?: boolean;
}

interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  /** False for a question that throws nothing away. */
  destructive?: boolean;
  onConfirm: () => void;
}

export const ActiveWorkout: React.FC<{ plan: WorkoutPlan }> = ({ plan }) => {
  const {
    user,
    exercises,
    sessions,
    closeActiveWorkout,
    registerBackAsk,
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

  const userId = user?.id;
  const storage = useMemo(() => browserStorage(), []);
  // A draft is only restored when the athlete chose "Resume workout" for this plan.
  const [resumedDraft] = useState<WorkoutDraft | null>(() => {
    if (!userId || !peekResumeRequest(plan.id)) return null;
    const d = loadDraft(storage, userId);
    return d && d.plan.id === plan.id ? d : null;
  });
  useEffect(() => {
    clearResumeRequest();
  }, []);

  const [exIndex, setExIndex] = useState(resumedDraft?.exIndex ?? 0);
  // Timestamp-based timers: wall-clock instants, not counters, so a throttled/backgrounded tab is still right.
  const [timers, setTimers] = useState<DraftTimers>(() =>
    resumedDraft ? timersOnResume(resumedDraft.timers, resumedDraft.savedAt, Date.now()) : newTimers(Date.now())
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [sessionNotes, setSessionNotes] = useState(resumedDraft?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<WorkoutSession | null>(null);
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  // The id of this workout for the server, kept until what it contains changes: a second try is the same workout, not another one.
  const finishId = useRef<{ id: string; of: string } | null>(null);
  useEffect(() => () => { if (finishId.current) onFinishScreen.delete(finishId.current.id); }, []);
  const [queuedClientId, setQueuedClientId] = useState<string | null>(null);
  const [showRpe, setShowRpe] = useState<Record<string, boolean>>({});
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({});
  const [plateSet, setPlateSet] = useState<number | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [apiPrev, setApiPrev] = useState<Record<string, ApiPreviousPerformance | null>>({});
  const [prevStatus, setPrevStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [suggestions, setSuggestions] = useState<Map<string, Suggestion>>(new Map());
  const [sugBusy, setSugBusy] = useState(false);
  const [typeFor, setTypeFor] = useState<number | null>(null);
  /** The set that cannot be ticked yet, and what it is missing. */
  const [needs, setNeeds] = useState<{ key: string; set: number; field: 'reps' | 'weight'; message: string } | null>(null);
  /** How much − and + change the weight, when the person picked another step than the usual one. */
  const [steps, setSteps] = useState<Record<string, number>>({});
  const [restOpen, setRestOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState<Record<string, boolean>>({});
  /** Exercises whose rest was changed in this workout; a late reply from the server must not undo that. */
  const restTouched = useRef(new Set<string>());
  const [restDone, setRestDone] = useState(false);
  const [results, setResults] = useState<WorkoutSummary | null>(null);
  const [resultsError, setResultsError] = useState(false);
  const [resultsTick, setResultsTick] = useState(0);

  const autoRest = user?.profile.workoutPrefs?.autoRest !== false;
  const paused = timers.pausedAtMs != null;
  const elapsed = elapsedSec(timers, nowMs);
  const restRemaining = restRemainingSec(timers, nowMs);

  const [loggedExercises, setLoggedExercises] = useState<SessionExercise[]>(() => {
    if (resumedDraft) return resumedDraft.exercises;
    const groups = normalizeGroups(plan.exercises.map((pe) => pe.supersetGroup));
    return plan.exercises.map((pe, i) => {
      const cat = exercises.find((e) => e.id === pe.exerciseId);
      const prevFirst = previousMap.get(pe.exerciseId)?.sets.find((s) => s.type !== 'warmup');
      return {
        key: newKey(),
        restSec: plannedRest(user?.profile.workoutPrefs, pe.restSec) || 90,
        ...(groups[i] ? { supersetGroup: groups[i] } : {}),
        exerciseId: pe.exerciseId,
        exerciseName: pe.exerciseName,
        muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
        sets: makeSets(openingSets(pe, prevFirst?.weightKg, cat?.equipment)),
      };
    });
  });

  // Display tick; every value shown is recomputed from timestamps, so skipped ticks (background tab) cost nothing.
  useEffect(() => {
    if (completedSummary) return;
    const refresh = () => setNowMs(Date.now());
    const id = setInterval(refresh, 1000);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [completedSummary]);

  // ---- Draft persistence (offline-safe): debounced write on every change, heartbeat, and flush when hidden ----
  const finishedRef = useRef(false);
  const draftRef = useRef<WorkoutDraft | null>(null);
  draftRef.current = userId
    ? {
        version: DRAFT_VERSION,
        userId,
        savedAt: 0,
        plan,
        exIndex,
        notes: sessionNotes,
        exercises: loggedExercises,
        timers,
      }
    : null;
  const flushDraft = React.useCallback(() => {
    if (finishedRef.current || !draftRef.current) return;
    saveDraft(storage, { ...draftRef.current, savedAt: Date.now() });
  }, [storage]);
  useEffect(() => {
    const id = setTimeout(flushDraft, 300);
    return () => clearTimeout(id);
  }, [loggedExercises, sessionNotes, exIndex, timers, flushDraft]);
  useEffect(() => {
    const beat = setInterval(flushDraft, 15_000);
    const onHide = () => document.visibilityState === 'hidden' && flushDraft();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      clearInterval(beat);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushDraft);
      flushDraft();
    };
  }, [flushDraft]);

  // ---- Previous performance from the server (falls back to the locally loaded history when offline) ----
  const exerciseIdsKey = useMemo(
    () => [...new Set(loggedExercises.map((e) => e.exerciseId))].slice(0, 40).join(','),
    [loggedExercises]
  );
  useEffect(() => {
    if (!exerciseIdsKey) return;
    let cancelled = false;
    setPrevStatus('loading');
    apiRequest<{ previous: Record<string, ApiPreviousPerformance | null> }>(
      `/api/workouts/previous?exerciseIds=${encodeURIComponent(exerciseIdsKey)}`
    )
      .then((r) => {
        if (cancelled) return;
        setApiPrev((m) => ({ ...m, ...(r.previous ?? {}) }));
        setPrevStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setPrevStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseIdsKey]);

  // ---- Suggested targets (Free and Pro payloads share the fields used here) ----
  useEffect(() => {
    let cancelled = false;
    apiRequest<unknown>('/api/training/recommendations')
      .then((r) => {
        if (!cancelled) setSuggestions(parseSuggestions(r));
      })
      .catch(() => {
        /* no suggestion is better than a wrong one */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- Remembered rest per exercise (the person's own choice wins over the plan) ----
  const restPrefs = useRef<Record<string, number>>({});
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ rest?: Record<string, number> }>('/api/exercises/prefs')
      .then((r) => {
        if (cancelled || !r.rest) return;
        restPrefs.current = r.rest;
        setLoggedExercises((list) => list.map((ex) => (restTouched.current.has(ex.exerciseId) ? ex : { ...ex, restSec: restFor(r.rest, ex.exerciseId, ex.restSec) })));
      })
      .catch(() => undefined); // offline: the plan's rest is used
    return () => { cancelled = true; };
  }, []);

  // ---- Rest finished: chime, vibration, and a short "go" state ----
  const prevRest = useRef(restRemaining);
  const nextLabelRef = useRef('');
  useEffect(() => {
    const ended = prevRest.current > 0 && restRemaining === 0 && timers.restEndsAtMs != null;
    prevRest.current = restRemaining;
    if (!ended || completedSummary) return;
    announceRestDone(nextLabelRef.current);
    setRestDone(true);
  }, [restRemaining, timers.restEndsAtMs, completedSummary]);
  useEffect(() => {
    if (!restDone) return;
    const id = setTimeout(() => setRestDone(false), 8000);
    return () => clearTimeout(id);
  }, [restDone]);

  // ---- Finish screen: compare with last time. A workout still waiting to sync is compared on this device. ----
  useEffect(() => {
    if (!completedSummary) return;
    setResultsError(false);
    if (completedSummary.id.startsWith('local-')) {
      const byId = new Map(exercises.map((e) => [e.id, e]));
      setResults(localizeResponse('/api/workouts/local/summary', buildWorkoutSummary({
        session: completedSummary, history: sessions, weeklyTarget: user?.profile.daysPerWeek ?? 3,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        resolveMuscles: (id, hint) => resolveExerciseMuscles(byId.get(id) ?? { id, muscleGroup: hint.muscleGroup, secondaryMuscles: [] }),
      })));
      return;
    }
    let cancelled = false;
    apiRequest<{ summary: WorkoutSummary }>(`/api/workouts/${encodeURIComponent(completedSummary.id)}/summary`)
      .then((r) => !cancelled && setResults(r.summary))
      .catch(() => !cancelled && setResultsError(true));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedSummary?.id, resultsTick]);

  // A workout finished offline: show the server's numbers (PRs) once it syncs while this screen is open.
  useEffect(() => {
    if (!queuedClientId) return;
    return syncRunner.onSynced(({ clientId, result }) => {
      const res = result as Partial<SaveResponse> | null;
      if (clientId === queuedClientId && res?.session) {
        setCompletedSummary(res.session);
        setRewards(res.rewards ?? null);
        setQueuedClientId(null);
      }
    });
  }, [queuedClientId]);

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
  const plannedNow = plan.exercises.find((e) => e.exerciseId === currentLogged?.exerciseId);
  const guide = guideFor(plannedNow ?? { reps: '' }, currentCatalog?.recommendedReps), timed = isTimed(guide);
  const step = (currentLogged && steps[currentLogged.key]) || stepW(currentCatalog?.equipment);
  const nextExercise = loggedExercises[safeIndex + 1];
  const groups = loggedExercises.map((e) => e.supersetGroup);

  const totalSetsCount = loggedExercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const progressPct = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;

  // Server previous performance (warm-ups already left out); local history is the offline fallback.
  const prev = useMemo(() => {
    if (!currentLogged) return undefined;
    const api = apiPrev[currentLogged.exerciseId];
    if (api && api.sets.length > 0) {
      return {
        date: api.date,
        sets: api.sets.map((x) => ({ type: x.type as SetType, weightKg: x.weightKg, reps: x.reps })),
      };
    }
    return previousMap.get(currentLogged.exerciseId);
  }, [currentLogged, apiPrev, previousMap]);
  const suggestion = currentLogged ? suggestions.get(currentLogged.exerciseId) : undefined;

  const patchCurrent = (fn: (ex: SessionExercise) => SessionExercise) =>
    setLoggedExercises((list) => list.map((ex, i) => (i === safeIndex ? fn(ex) : ex)));

  const patchSet = (setIdx: number, patch: Partial<OpenSet>) => {
    setNeeds(null);
    patchCurrent((ex) => ({ ...ex, sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, ...patch } : s)) }));
  };
  /** Shows which number a set is missing. With a mouse or keyboard the box is also ready to type in; on a phone the keyboard stays away, because + and − are right there. */
  const ask = (exKey: string, setIdx: number, gap: { field: 'reps' | 'weight'; message: string }) => {
    setNeeds({ key: exKey, set: setIdx, ...gap });
    if (window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => document.getElementById(`${exKey}-${setIdx}-${gap.field}`)?.focus());
  };

  const toggleSetCompleted = (setIdx: number) => {
    const target = currentLogged.sets[setIdx];
    const gap = target.completed ? null : missingInSet(target);
    if (gap) return ask(currentLogged.key, setIdx, gap);
    setNeeds(null);
    const nowCompleted = !target.completed;
    const tickMs = Date.now();
    primeRestSound();
    setRestDone(false);
    // Rest only after the last exercise of a superset round (or immediately for a normal exercise).
    const restSec = nowCompleted && autoRest && shouldStartRest(groups, safeIndex) ? currentLogged.restSec || 90 : 0;
    // The rest taken BEFORE this set (since the previous completed set) is stored on this set.
    const done = nowCompleted ? completeSet(timers, tickMs, restSec) : null;
    if (done) setTimers(done.timers);
    const updated = loggedExercises.map((ex, i) =>
      i !== safeIndex
        ? ex
        : {
            ...ex,
            sets: ex.sets.map((s, si) => {
              if (si !== setIdx) return s;
              const { actualRestSec: _old, ...rest } = s;
              return {
                ...rest,
                completed: nowCompleted,
                ...(done?.actualRestSec !== undefined ? { actualRestSec: done.actualRestSec } : {}),
              };
            }),
          }
    );
    setLoggedExercises(updated);
    setNowMs(tickMs);
    if (!nowCompleted) return;

    const open = updated.map((ex) => ex.sets.some((s) => !s.completed));
    const next = nextInSuperset(groups, open, safeIndex);
    if (next !== null) setExIndex(next);
  };

  /** Sets that were taken away in this workout, so choosing the higher number again brings their values back. */
  const spareSets = useRef<Record<string, OpenSet[]>>({});
  const setCount = (n: number) => {
    const { key, sets } = currentLogged, spare = [...sets, ...(spareSets.current[key] ?? []).slice(sets.length)];
    spareSets.current[key] = spare;
    const next = resizeRows(sets, n, (last) => ({ setNumber: 0, type: 'normal' as SetType, reps: last?.reps, weightKg: last?.weightKg, completed: false }), spare);
    patchCurrent((ex) => ({ ...ex, sets: next.map((s, i) => ({ ...s, setNumber: i + 1 })) }));
  };

  const removeSet = (setIdx: number) => {
    delete spareSets.current[currentLogged.key];
    patchCurrent((ex) => ({
      ...ex,
      sets: ex.sets.filter((_, i) => i !== setIdx).map((s, i) => ({ ...s, setNumber: i + 1 })),
    }));
  };

  /** One press of a quick button. An empty box starts from the set above, then from last time, then from the plan. */
  const nudge = (setIdx: number, field: 'weight' | 'reps', dir: 1 | -1) => {
    startNextSet();
    const s = currentLogged.sets[setIdx], above = currentLogged.sets.slice(0, setIdx).reverse(), last = previousForSet(prev, currentLogged.sets, setIdx);
    if (field === 'reps') return patchSet(setIdx, { reps: stepEntry(s.reps, dir, { step: 1, min: 1, max: MAX_REPS, from: above.find((x) => x.reps)?.reps ?? last?.reps ?? (Number.parseInt(guideText(guide), 10) || undefined) }) });
    const from = above.find((x) => x.weightKg)?.weightKg || last?.weightKg || startWeightKg(currentCatalog?.equipment);
    const next = stepEntry(s.weightKg === undefined ? undefined : toW(s.weightKg), dir, { step, max: maxW(MAX_WEIGHT_KG), floor: 0, from: from ? toW(from) : undefined });
    patchSet(setIdx, { weightKg: next === undefined ? undefined : fromW(next) });
  };
  const copyDown = (setIdx: number) =>
    patchCurrent((ex) => ({ ...ex, sets: ex.sets.map((s, i) => (i > setIdx && !s.completed && (s.type ?? 'normal') !== 'warmup' ? { ...s, reps: ex.sets[setIdx].reps, weightKg: ex.sets[setIdx].weightKg } : s)) }));

  const changeRest = (sec: number) => {
    const id = currentLogged.exerciseId;
    restTouched.current.add(id);
    restPrefs.current = { ...restPrefs.current, [id]: sec };
    setLoggedExercises((list) => list.map((ex) => (ex.exerciseId === id ? { ...ex, restSec: sec } : ex)));
    setRestOpen(false);
    apiRequest(`/api/exercises/${encodeURIComponent(id)}/rest`, { method: 'PUT', body: JSON.stringify({ restSec: sec }) })
      .then(() => notify(`Rest for ${currentLogged.exerciseName} is now ${formatClock(sec)}. Remembered for next time.`, 'success'))
      .catch(() => notify('Rest changed for this workout. It could not be saved for next time (offline?).', 'info'));
  };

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

  const startNextSet = () => setTimers((t) => markNextSetStarted(t, Date.now()));

  const respondToSuggestion = async (
    sg: Suggestion,
    body: { action: 'accept' | 'modify' | 'dismiss'; nextWeightKg?: number },
    after: (res: 'ok' | 'gone' | 'failed') => void
  ) => {
    setSugBusy(true);
    try {
      await apiRequest(`/api/training/recommendations/${encodeURIComponent(sg.recommendationId)}/respond`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      after('ok');
    } catch (err) {
      const status = (err as ApiError).status;
      if (status === 404 || status === 409) after('gone');
      else {
        notify('Could not record your answer (offline?). The target is still applied here.', 'info');
        after('failed');
      }
    } finally {
      setSugBusy(false);
    }
  };

  const setSuggestion = (id: string, next: Suggestion | null) =>
    setSuggestions((m) => {
      const c = new Map(m);
      if (next) c.set(id, next);
      else c.delete(id);
      return c;
    });

  const acceptSuggestion = () => {
    if (!suggestion) return;
    patchCurrent((ex) => ({ ...ex, sets: applyTarget(ex.sets, suggestion.weightKg, suggestion.reps) }));
    void respondToSuggestion(suggestion, { action: 'accept' }, (r) =>
      setSuggestion(suggestion.exerciseId, r === 'gone' ? null : { ...suggestion, status: 'accepted' })
    );
  };

  const modifySuggestion = (weightKg: number, reps: number) => {
    if (!suggestion) return;
    patchCurrent((ex) => ({ ...ex, sets: applyTarget(ex.sets, weightKg, reps) }));
    void respondToSuggestion(suggestion, { action: 'modify', nextWeightKg: weightKg }, (r) =>
      setSuggestion(suggestion.exerciseId, r === 'gone' ? null : { ...suggestion, weightKg, reps, status: 'modified' })
    );
  };

  const dismissSuggestion = () => {
    if (!suggestion) return;
    setSuggestion(suggestion.exerciseId, null);
    void respondToSuggestion(suggestion, { action: 'dismiss' }, () => undefined);
  };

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

  const newSets = (cat: Exercise, count: number) => {
    const prevFirst = previousMap.get(cat.id)?.sets.find((s) => s.type !== 'warmup');
    return makeSets(openingSets({ sets: count, reps: cat.recommendedReps }, prevFirst?.weightKg, cat.equipment));
  };

  const swapExercise = (cat: Exercise) => {
    delete spareSets.current[currentLogged.key];
    setNeeds(null);
    patchCurrent((ex) => ({
      ...ex,
      exerciseId: cat.id,
      exerciseName: cat.name,
      muscleGroup: cat.muscleGroup,
      note: undefined,
      restSec: restFor(restPrefs.current, cat.id, ex.restSec),
      // keep the planned number of sets, restart them for the new movement
      sets: newSets(cat, ex.sets.length),
    }));
    setSwapOpen(false);
    notify(`Swapped to ${cat.name}.`, 'success');
  };

  const addExercise = (cat: Exercise) => {
    const entry: SessionExercise = {
      key: newKey(),
      restSec: restFor(restPrefs.current, cat.id, plannedRest(user?.profile.workoutPrefs, cat.recommendedRestSec)),
      exerciseId: cat.id,
      exerciseName: cat.name,
      muscleGroup: cat.muscleGroup,
      sets: newSets(cat, cat.recommendedSets || 3),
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
        finishedRef.current = true;
        clearDraft(storage, userId);
        closeActiveWorkout();
      },
    });

  // Back (the phone's button, a swipe from the edge, the browser's arrow) asks the same question as the cross. Nothing is thrown away without it.
  const exitRef = useRef(requestExit);
  exitRef.current = requestExit;
  useEffect(() => {
    registerBackAsk(() => exitRef.current());
    return () => registerBackAsk(null);
  }, [registerBackAsk]);

  const handleFinishWorkout = async (evenIfShort = false) => {
    // Only sets the athlete actually ticked are recorded; warm-ups don't count towards totals.
    if (!loggedExercises.some((ex) => ex.sets.some((s) => s.completed && s.type !== 'warmup'))) {
      notify('Mark at least one working set (not a warm-up) as done before finishing.', 'error');
      return;
    }
    for (const [at, ex] of loggedExercises.entries()) {
      // A number that was cleared after the set was ticked: ask for it instead of saving a 0 the person never entered.
      const open = ex.sets.findIndex((s) => s.completed && missingInSet(s));
      if (open >= 0) {
        setExIndex(at);
        ask(ex.key, open, missingInSet(ex.sets[open])!);
        notify(`${ex.exerciseName}, set ${open + 1}: ${missingInSet(ex.sets[open])!.message}`, 'error');
        return;
      }
      const bad = ex.sets.findIndex((s) => s.tempo && !isValidTempo(s.tempo));
      if (bad >= 0) {
        notify(`${ex.exerciseName}, set ${bad + 1}: tempo must look like 3-1-1-0 (four parts, each 0-9 or X).`, 'error');
        return;
      }
    }

    // Said while there is still time to do something about it, not only afterwards.
    const below = evenIfShort ? null : minimumWarning({ durationSec: elapsedSec(timers, Date.now()), totalSets: calculateSessionMetrics(loggedExercises as LoggedExercise[]).totalSets });
    if (below) {
      setConfirm({ ...below, confirmLabel: 'Finish now', destructive: false, onConfirm: () => { setConfirm(null); void handleFinishWorkout(true); } });
      return;
    }

    setSubmitting(true);
    try {
      const finishedAtMs = Date.now();
      const payloadExercises: LoggedExercise[] = loggedExercises
        .filter((ex) => ex.sets.some((s) => s.completed))
        .map((ex) => ({
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          muscleGroup: ex.muscleGroup,
          ...(ex.supersetGroup ? { supersetGroup: ex.supersetGroup } : {}),
          ...(ex.note?.trim() ? { note: ex.note.trim() } : {}),
          sets: ex.sets.map((s, i) => ({
            setNumber: i + 1,
            type: s.type ?? 'normal',
            // Sets that were not done are stored as not done, with whatever numbers they had.
            reps: s.reps ?? 0,
            weightKg: s.weightKg ?? 0,
            completed: s.completed,
            ...(s.rpe !== undefined ? { rpe: s.rpe } : {}),
            ...(s.rir !== undefined ? { rir: s.rir } : {}),
            ...(s.tempo ? { tempo: s.tempo.trim().toUpperCase() } : {}),
            ...(s.completed && s.actualRestSec !== undefined ? { actualRestSec: s.actualRestSec } : {}),
          })),
        }));
      const durationSec = Math.max(60, elapsedSec(timers, finishedAtMs));
      // Stable id generated at finish: a retried (or doubly fired) save can never create a second session.
      const of = JSON.stringify(payloadExercises);
      if (finishId.current?.of !== of) finishId.current = { id: newClientId(), of };
      const clientId = finishId.current.id;
      onFinishScreen.add(clientId);
      const completedAt = new Date(finishedAtMs).toISOString();
      const payload = {
        clientId,
        planId: plan.id,
        title: plan.title,
        durationSec,
        exercises: payloadExercises,
        notes: sessionNotes,
        completedAt,
      };
      const outcome = await syncRunner.submit(payload, plan.title);

      if (outcome.status === 'rejected') {
        // Definitive validation error: show it and keep the draft so nothing is lost.
        notify(outcome.message || 'The server rejected this workout.', 'error');
        return;
      }
      if (outcome.status === 'storage_failed') {
        notify(
          'Could not reach the server and this browser cannot store the workout offline. Keep this screen open and try Finish again once you are back online.',
          'error'
        );
        return;
      }

      finishedRef.current = true;
      clearDraft(storage, userId);
      markWorkoutSaved();
      if (outcome.status === 'synced') {
        const res = outcome.result as SaveResponse;
        setCompletedSummary(res.session);
        setRewards(res.rewards ?? null);
      } else {
        // Queued (offline / server trouble): summary is computed locally, PRs and badges follow after the sync.
        const metrics = calculateSessionMetrics(payloadExercises);
        setCompletedSummary({
          id: `local-${clientId}`,
          userId: userId ?? '',
          planId: plan.id,
          title: plan.title,
          durationSec,
          ...metrics,
          exercises: payloadExercises,
          notes: sessionNotes,
          newPRs: [],
          completedAt,
        });
        setQueuedClientId(clientId);
        notify('Workout saved on this device. It will sync automatically when you are back online.', 'info');
      }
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
            <p className="repwise-reveal inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C]"><Check className="h-6 w-6" strokeWidth={3} aria-hidden="true" /><span className="sr-only">Workout complete</span></p>
            <h1 className="font-display text-3xl font-bold">{completedSummary.title}</h1>
            <p className="text-sm text-[#5A635C] dark:text-[#929B94]">
              {queuedClientId
                ? 'Saved on this device. It will sync automatically when you are back online.'
                : `${completedSummary.exercises.length} ${completedSummary.exercises.length === 1 ? 'exercise' : 'exercises'} done and saved.`}
            </p>
          </div>

          <RewardPanel rewards={rewards} sessionId={completedSummary.id} missed={missedMinimums(completedSummary)} waiting={!!queuedClientId} />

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
                {vol(completedSummary.totalVolumeKg)}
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
                  {recordsTitle(completedSummary.newPRs)}
                </span>
              </div>
              {completedSummary.newPRs.map((pr) => (
                <div key={pr.exerciseId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{pr.exerciseName}</span>
                  <span className="font-mono-tabular font-bold shrink-0">
                    {wt(pr.weightKg)} × {pr.reps} ({wt(pr.estimated1RM)} 1RM)
                  </span>
                </div>
              ))}
            </div>
          ) : queuedClientId ? (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]" role="status">
              Personal records are checked after this workout syncs.
            </p>
          ) : (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">No new personal records this session.</p>
          )}

          <WorkoutResults summary={results} error={resultsError} onRetry={() => setResultsTick((n) => n + 1)} />

          {!completedSummary.id.startsWith('local-') && <FeedbackCard sessionId={completedSummary.id} />}
          {!completedSummary.id.startsWith('local-') && <ShareWorkout sessionId={completedSummary.id} />}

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
              See progress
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

  const addResults = filterExercises(exercises, { ...DEFAULT_FILTERS, query: addQuery }).slice(0, 40);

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
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 p-2.5 text-left hover:border-[#B7F36B]"
                  >
                    <FigureThumb exercise={ex} />
                    <span className="min-w-0">
                      <span className="block font-display text-sm font-bold">{ex.name}</span>
                      <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                        {ex.muscleGroup} · {ex.equipment}
                        {loggedExercises.some((l) => l.exerciseId === ex.id) ? ' · already in workout' : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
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
  const nowSet = currentSetIndex(currentLogged.sets);
  const lastNote = apiPrev[currentLogged.exerciseId]?.note;
  const showNote = noteOpen[currentLogged.key] ?? !!currentLogged.note;
  nextLabelRef.current = nowSet >= 0
    ? `Set ${nowSet + 1}: ${[setText(currentLogged.sets[nowSet]), currentLogged.exerciseName].filter(Boolean).join(', ')}`
    : nextExercise ? `Next: ${nextExercise.exerciseName}` : 'That was the last set';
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
    ? findAlternatives(currentCatalog, exercises, { owned: ownedEquipment, canDo: homeCheck(plan, user?.profile), limit: 8 })
    : [];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Workout Top Control Strip */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] px-3 sm:px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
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
              {formatClock(elapsed)} · {completedSetsCount}/{totalSetsCount} sets
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTimers((t) => (t.pausedAtMs != null ? resumeTimers(t, Date.now()) : pauseTimers(t, Date.now())))}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span className={paused ? '' : 'sr-only sm:not-sr-only'}>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleFinishWorkout()}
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

      {(restRemaining > 0 || restDone) && (
        <RestTimer
          remaining={restRemaining}
          total={timers.restTotalSec ?? currentLogged.restSec}
          paused={paused || timers.restPausedAtMs != null}
          finished={restRemaining === 0}
          next={nextLabelRef.current}
          onAdd={(sec) => setTimers((t) => addRest(t, Date.now(), sec))}
          onTogglePause={() => setTimers((t) => (t.pausedAtMs != null ? resumeTimers(t, Date.now()) : t.restPausedAtMs != null ? resumeRest(t, Date.now()) : pauseRest(t, Date.now())))}
          onSkip={() => { setRestDone(false); setTimers((t) => endRest(t, Date.now())); }}
        />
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
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="order-2 min-w-0 lg:order-1 lg:col-span-5">
          {currentCatalog && (
            <div className="space-y-3">
              {/* The figure shows the movement and lights the muscles; their names are listed once, in the panel below. */}
              <ExerciseFigure exercise={currentCatalog} legend={false} />
              <details className="group rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#B7F36B] [&::-webkit-details-marker]:hidden">
                  <span>Muscles worked</span>
                  <span aria-hidden="true" className="text-xs text-[#5A635C] dark:text-[#929B94] group-open:hidden">Show</span>
                </summary>
                <div className="px-2 pb-2">
                  <ExerciseAnatomyPanel key={currentCatalog.id} exercise={currentCatalog} compact className="!border-0 !p-2" />
                </div>
              </details>
            </div>
          )}
        </div>

        <div className="order-1 min-w-0 lg:order-2 lg:col-span-7 space-y-4 sm:space-y-5">
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                Exercise {safeIndex + 1} of {loggedExercises.length} · {currentLogged.muscleGroup}
              </p>
              <div className="order-last col-span-2 flex items-center gap-3">
              {/* On a phone the moving figure is further down, so the movement is shown here too. */}
              {currentCatalog && <FigureThumb exercise={currentCatalog} size={64} className="lg:hidden" />}
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl sm:text-2xl font-bold break-words">{currentLogged.exerciseName}</h2>
                {plannedNow && <p className="mt-0.5 text-sm text-[#5A635C] dark:text-[#929B94]"><span className="font-semibold">Plan: {setsLine(plannedNow)}{weightsLine(plannedNow) ? ` at ${weightsLine(plannedNow)}` : ''}.</span>{plannedNow.notes ? ` ${plannedNow.notes}` : ''}</p>}
                {inSuperset && (
                  <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[#B7F36B]/20 px-2 py-0.5 text-[11px] font-bold text-[#3d6b0f] dark:text-[#B7F36B]">
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    Superset: {groupMembers(currentLogged.supersetGroup).join(' + ')}
                  </p>
                )}
              </div>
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

            {/* Exercise actions: one scrollable row on phones so the sets stay near the top of the screen. */}
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>button]:shrink-0">
              <button
                type="button"
                onClick={() => setSwapOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
              >
                <Repeat className="h-3.5 w-3.5" />
                <span>Swap exercise</span>
              </button>
              <button
                type="button"
                onClick={() => setRestOpen(true)}
                aria-label={`Rest ${formatClock(currentLogged.restSec || 90)} between sets. Change`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3 text-xs font-semibold"
              >
                <Timer className="h-3.5 w-3.5" />
                <span className="font-mono-tabular">Rest {formatClock(currentLogged.restSec || 90)}</span>
              </button>
              {!autoRest && restRemaining === 0 && !paused && (
                <button type="button" onClick={() => { primeRestSound(); setRestDone(false); const at = Date.now(); setNowMs(at); setTimers((t) => startRest(t, at, currentLogged.restSec || 90)); }} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#B7F36B] px-3 text-xs font-semibold">
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start rest</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setNoteOpen((m) => ({ ...m, [currentLogged.key]: !showNote }))}
                aria-expanded={showNote}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${currentLogged.note ? 'border-[#B7F36B] bg-[#B7F36B]/15' : 'border-black/12 dark:border-white/12'}`}
              >
                <StickyNote className="h-3.5 w-3.5" />
                <span>Note</span>
              </button>
              {nextExercise && (
                <button
                  type="button"
                  onClick={toggleSuperset}
                  aria-pressed={linkedWithNext}
                  aria-label={linkedWithNext ? 'Unlink superset' : `Superset with ${nextExercise.exerciseName}`}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                    linkedWithNext
                      ? 'border-[#B7F36B] bg-[#B7F36B]/15'
                      : 'border-black/12 dark:border-white/12'
                  }`}
                >
                  {linkedWithNext ? <Link2Off className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  <span className="sm:hidden">{linkedWithNext ? 'Unlink' : 'Superset'}</span>
                  <span className="hidden sm:inline">{linkedWithNext ? 'Unlink superset' : `Superset with ${nextExercise.exerciseName}`}</span>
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

            {(showNote || lastNote) && (
              <div className="space-y-2">
                {lastNote && (
                  <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                    <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">Your note last time:</span> {lastNote}
                  </p>
                )}
                {showNote && (
                  <textarea
                    rows={2}
                    maxLength={MAX_EXERCISE_NOTE}
                    value={currentLogged.note ?? ''}
                    onChange={(e) => { const v = e.target.value; patchCurrent((ex) => ({ ...ex, note: v || undefined })); }}
                    aria-label={`Note for ${currentLogged.exerciseName}`}
                    placeholder="Seat height, grip, how it felt. You will see this next time."
                    className="w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent p-2.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                  />
                )}
              </div>
            )}

            {restHint && <p className="text-xs text-[#5A635C] dark:text-[#929B94]">{restHint}</p>}

            {/* Suggested target from the member's own history (nothing is shown without enough data) */}
            {suggestion && (
              <SuggestedTarget
                key={`${currentLogged.exerciseId}:${suggestion.recommendationId}`}
                suggestion={suggestion}
                busy={sugBusy}
                onAccept={acceptSuggestion}
                onModify={modifySuggestion}
                onDismiss={dismissSuggestion}
              />
            )}

            {/* Previous performance summary */}
            {prev && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-black/4 dark:bg-white/4 px-3 py-1.5">
                <p className="text-xs text-[#5A635C] dark:text-[#929B94] min-w-0">
                  <span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">
                    Last time (
                    {new Date(prev.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    ):
                  </span>{' '}
                  <span className="font-mono-tabular">
                    {prev.sets
                      .filter((s) => s.type !== 'warmup')
                      .map((s) => `${toW(s.weightKg)}×${s.reps}`)
                      .join(', ') || 'warm-ups only'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={usePreviousForAll}
                  aria-label="Use for all open sets: last time’s numbers"
                  className="min-h-[44px] shrink-0 rounded-lg px-3 text-xs font-semibold text-[#111412] dark:text-[#B7F36B] hover:underline"
                >
                  Use for all
                </button>
              </div>
            )}

            {!prev && (
              <p className="rounded-xl bg-black/4 dark:bg-white/4 px-3 py-2 text-xs text-[#5A635C] dark:text-[#929B94]" role="status">
                {prevStatus === 'loading'
                  ? 'Loading your last performance…'
                  : prevStatus === 'error'
                    ? 'Last performance is unavailable right now (offline?).'
                    : 'No previous session for this exercise yet.'}
              </p>
            )}

            {/* Sets Logger */}
            <div className="space-y-2">
              <div className="grid grid-cols-[3.5rem_1fr_1fr_3rem] gap-2 px-1 text-[11px] font-medium text-[#5A635C] dark:text-[#929B94]">
                <span>Set</span>
                <span>Weight ({wUnit()})</span>
                <span>{timed ? 'Seconds' : 'Reps'}</span>
                <span className="text-right">Done</span>
              </div>

              {currentLogged.sets.map((s, si) => {
                const type = s.type ?? 'normal';
                const p = previousForSet(prev, currentLogged.sets, si);
                const detailKey = `${currentLogged.key}:${si}`;
                const detailsOpen = openDetails[detailKey] ?? (s.rir !== undefined || !!s.tempo);
                const need = needs?.key === currentLogged.key && needs.set === si ? needs : null;
                const canCopy = si === nowSet && currentLogged.sets.some((x, j) => j > si && !x.completed && x.type !== 'warmup' && (x.reps !== s.reps || x.weightKg !== s.weightKg)) && (s.reps !== undefined || s.weightKg !== undefined);
                return (
                  <div
                    key={`${currentLogged.key}:${currentLogged.exerciseId}:${si}`}
                    aria-current={si === nowSet ? 'step' : undefined}
                    className={`rounded-xl border px-2 py-2 transition ${
                      s.completed
                        ? 'border-[#B7F36B]/50 bg-[#B7F36B]/10'
                        : si === nowSet
                          ? 'border-[#B7F36B] shadow-[0_0_0_1px_#B7F36B]'
                        : type === 'warmup'
                          ? 'border-dashed border-amber-500/50 bg-amber-500/5'
                          : 'border-black/8 dark:border-white/8'
                    }`}
                  >
                    <div className="grid grid-cols-[3.5rem_1fr_1fr_3rem] items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTypeFor(si)}
                        aria-label={`Set ${si + 1} ${SET_TYPE_LABEL[type]}. Change type or remove`}
                        className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg border leading-tight ${SET_CHIP_STYLE[type]}`}
                      >
                        <span className="font-mono-tabular text-sm font-bold">{si + 1}</span>{' '}
                        <span className={`font-semibold ${type === 'restpause' ? 'text-[9px]' : 'text-[10px]'}`}>{SET_TYPE_LABEL[type]}</span>
                      </button>
                      <NumField
                        id={`${currentLogged.key}-${si}-weight`}
                        value={s.weightKg}
                        show={toW}
                        store={fromW}
                        placeholder={wUnit()}
                        invalid={need?.field === 'weight'}
                        max={maxW(MAX_WEIGHT_KG)}
                        label={`Set ${si + 1} weight in ${wUnit()}`}
                        onFocusField={s.completed ? undefined : startNextSet}
                        onCommit={(weightKg) => patchSet(si, { weightKg })}
                      />
                      <NumField
                        id={`${currentLogged.key}-${si}-reps`}
                        value={s.reps}
                        max={MAX_REPS}
                        integer
                        placeholder={guideText(guide)}
                        invalid={need?.field === 'reps'}
                        label={`Set ${si + 1} repetitions`}
                        onFocusField={s.completed ? undefined : startNextSet}
                        onCommit={(reps) => patchSet(si, { reps })}
                      />
                      <button
                        type="button"
                        onClick={() => toggleSetCompleted(si)}
                        aria-pressed={s.completed}
                        aria-label={`Mark set ${si + 1} ${s.completed ? 'incomplete' : 'complete'}`}
                        {...(s.completed ? {} : { 'data-shortcut': 'set-done' })}
                        className={`inline-flex h-12 w-12 items-center justify-center justify-self-end rounded-xl transition active:scale-95 ${
                          s.completed
                            ? 'bg-[#B7F36B] text-[#0B0D0C]'
                            : 'border border-black/15 dark:border-white/15 text-[#929B94]'
                        }`}
                      >
                        <Check className="h-5 w-5" />
                      </button>
                    </div>

                    {need && (
                      <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-1 text-sm font-semibold text-red-700 dark:text-red-300">
                        <span>{need.message.charAt(0).toUpperCase() + need.message.slice(1)}</span>
                        {need.field === 'weight' && <button type="button" onClick={() => patchSet(si, { weightKg: 0 })} className="min-h-[44px] rounded-lg bg-black/5 px-3 text-xs text-[#111412] dark:bg-white/[0.07] dark:text-[#F4F6F2]">No weight (0)</button>}
                      </div>
                    )}

                    {si === nowSet && (
                      <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label={`Quick adjust set ${si + 1}`}>
                        {([
                          [`${step} ${wUnit()}`, -1, 'weight', `${step} ${wUnit()} less`],
                          [`${step} ${wUnit()}`, 1, 'weight', `${step} ${wUnit()} more`],
                          [timed ? '1 s' : '1 rep', -1, 'reps', timed ? '1 second less' : '1 rep less'],
                          [timed ? '1 s' : '1 rep', 1, 'reps', timed ? '1 second more' : '1 rep more'],
                        ] as Array<[string, 1 | -1, 'weight' | 'reps', string]>).map(([label, dir, field, aria]) => (
                          <button key={aria} type="button" aria-label={aria} onClick={() => nudge(si, field, dir)} className="inline-flex min-h-[44px] items-center justify-center gap-0.5 whitespace-nowrap rounded-lg bg-black/5 dark:bg-white/[0.07] font-mono-tabular text-[11px] font-semibold transition min-[360px]:gap-1 min-[360px]:text-xs hover:bg-black/10 dark:hover:bg-white/[0.12] active:scale-95">
                            {dir < 0 ? <Minus className="h-3.5 w-3.5" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}{label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-1">
                      {p && (
                        <button
                          type="button"
                          onClick={() => usePreviousForSet(si)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs text-[#5A635C] dark:text-[#929B94]"
                        >
                          <span>Last:</span>
                          <span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">
                            {wt(p.weightKg)} × {p.reps}
                          </span>
                          <span className="rounded-md border border-[#B7F36B]/60 px-2 py-1 font-semibold text-[#111412] dark:text-[#B7F36B]">
                            Use
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPlateSet(si)}
                        aria-label={`Plates for set ${si + 1}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#5A635C] dark:text-[#929B94]"
                      >
                        <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Plates</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenDetails((m) => ({ ...m, [detailKey]: !detailsOpen }))}
                        aria-expanded={detailsOpen}
                        aria-label={`Set ${si + 1} details: RIR, tempo`}
                        className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#5A635C] dark:text-[#929B94]"
                      >
                        <span>Details</span>
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${detailsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                      {si === nowSet && (
                        <label className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#5A635C] dark:text-[#929B94]">
                          <span>Step</span>
                          <select value={step} aria-label="Weight step for the − and + buttons" onChange={(e) => { const v = Number(e.target.value); setSteps((m) => ({ ...m, [currentLogged.key]: v })); }} className="min-h-[44px] rounded-lg bg-white px-1 font-mono-tabular text-[#111412] dark:bg-[#151917] dark:text-[#F4F6F2]">
                            {[...new Set([...weightSteps(), step])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n} {wUnit()}</option>)}
                          </select>
                        </label>
                      )}
                      {canCopy && (
                        <button type="button" onClick={() => copyDown(si)} aria-label="Copy down: use these numbers for the sets below" className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />Copy down
                        </button>
                      )}
                      {type === 'warmup' && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-300">
                          Warm-up — not counted in volume or PRs
                        </span>
                      )}
                    </div>

                    {(detailsOpen || rpeOpen) && (
                      <div className="mt-1 grid grid-cols-3 gap-2 pl-1">
                        <label className="space-y-1 text-[11px] text-[#5A635C] dark:text-[#929B94]">
                          RPE
                          <NumField
                            value={s.rpe}
                            min={1}
                            max={10}
                            placeholder="1–10"
                            label={`Set ${si + 1} RPE, 1 to 10`}
                            onCommit={(v) => patchSet(si, { rpe: v })}
                          />
                        </label>
                        {detailsOpen && (
                          <>
                            <label className="space-y-1 text-[11px] text-[#5A635C] dark:text-[#929B94]">
                              RIR
                              <NumField
                                value={s.rir}
                                max={10}
                                integer
                                placeholder="0–10"
                                label={`Set ${si + 1} reps in reserve, 0 to 10`}
                                onCommit={(v) => patchSet(si, { rir: v })}
                              />
                            </label>
                            <label className="space-y-1 text-[11px] text-[#5A635C] dark:text-[#929B94]">
                              Tempo
                              <input
                                type="text"
                                inputMode="text"
                                value={s.tempo ?? ''}
                                placeholder="3-1-1-0"
                                maxLength={7}
                                aria-label={`Set ${si + 1} tempo, like 3-1-1-0`}
                                aria-invalid={!!s.tempo && !isValidTempo(s.tempo)}
                                onChange={(e) => {
                                  const v = sanitizeTempoInput(e.target.value);
                                  patchSet(si, { tempo: v === '' ? undefined : v });
                                }}
                                className={`w-full min-h-[44px] rounded-lg border bg-transparent px-2.5 font-mono-tabular text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F36B]/60 ${
                                  s.tempo && !isValidTempo(s.tempo) ? 'border-red-500/70' : 'border-black/12 dark:border-white/12 focus:border-[#B7F36B]'
                                }`}
                              />
                            </label>
                            {s.tempo && !isValidTempo(s.tempo) && (
                              <p className="col-span-3 text-[11px] text-red-600 dark:text-red-300">
                                Tempo needs four parts, each 0-9 or X (for example 3-1-1-0).
                              </p>
                            )}
                            {s.actualRestSec !== undefined && (
                              <p className="col-span-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
                                Rest before this set: {formatClock(s.actualRestSec)} (recorded automatically)
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
              Tap a set's number to change its type or remove it. Warm-up sets don't count toward volume, set totals or personal records.
            </p>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold" aria-hidden="true">Number of sets</p>
              <SetCount name={currentLogged.exerciseName} value={currentLogged.sets.length} min={Math.max(1, currentLogged.sets.map((s) => s.completed).lastIndexOf(true) + 1)} onChange={setCount} />
            </div>
          </div>

          {/* Session Notes & Next Exercise Preview */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      {plateSet !== null && currentLogged.sets[plateSet] && (
        <PlateCalculatorModal
          initialKg={currentLogged.sets[plateSet].weightKg}
          exerciseName={currentLogged.exerciseName}
          onClose={() => setPlateSet(null)}
          onUse={(kg) => {
            patchSet(plateSet, { weightKg: kg });
            setPlateSet(null);
          }}
        />
      )}

      {typeFor !== null && currentLogged.sets[typeFor] && (
        <ModalSheet title={`Set ${typeFor + 1}`} description="Choose what kind of set this is." onClose={() => setTypeFor(null)}>
          <div className="space-y-2" role="radiogroup" aria-label="Set type">
            {SET_TYPE_ORDER.map((o) => {
              const on = (currentLogged.sets[typeFor].type ?? 'normal') === o;
              return (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  {...(on ? { 'data-autofocus': '' } : {})}
                  onClick={() => { patchSet(typeFor, { type: o }); setTypeFor(null); }}
                  className={`w-full min-h-[52px] rounded-xl px-3.5 py-2 text-left transition ${on ? 'bg-[#B7F36B]/20 shadow-[inset_0_0_0_1.5px_#B7F36B]' : 'bg-black/4 dark:bg-white/[0.05] hover:bg-black/8 dark:hover:bg-white/[0.09]'}`}
                >
                  <span className="block text-sm font-bold">{SET_TYPE_LABEL[o]}</span>
                  <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">{SET_TYPE_HINT[o]}</span>
                </button>
              );
            })}
          </div>
          {currentLogged.sets.length > 1 && (
            <button type="button" onClick={() => { removeSet(typeFor); setTypeFor(null); }} className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-red-600 dark:text-red-300 hover:bg-red-500/10">
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove this set
            </button>
          )}
        </ModalSheet>
      )}

      {restOpen && (
        <ModalSheet title="Rest between sets" description={`For ${currentLogged.exerciseName}. Remembered the next time you do it.`} onClose={() => setRestOpen(false)}>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Rest length">
            {REST_CHOICES.map((sec) => {
              const on = (currentLogged.restSec || 90) === sec;
              return (
                <button key={sec} type="button" role="radio" aria-checked={on} {...(on ? { 'data-autofocus': '' } : {})} onClick={() => changeRest(sec)} className={`min-h-[52px] rounded-xl font-mono-tabular text-base font-bold transition active:scale-95 ${on ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'bg-black/5 dark:bg-white/[0.07] hover:bg-black/10 dark:hover:bg-white/[0.12]'}`}>
                  {formatClock(sec)}
                </button>
              );
            })}
          </div>
        </ModalSheet>
      )}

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
                    className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 p-2.5 text-left hover:border-[#B7F36B]"
                  >
                    <FigureThumb exercise={alt.exercise} size={64} />
                    <span className="min-w-0">
                      <span className="block font-display text-sm font-bold">{alt.exercise.name}</span>
                      <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">
                        {alt.exercise.muscleGroup} · {alt.exercise.equipment}
                      </span>
                      <span className="mt-1 block text-xs font-semibold text-[#3d6b0f] dark:text-[#B7F36B]">{alt.reason}</span>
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
              className={`min-h-[44px] rounded-xl px-5 text-sm font-semibold ${confirm.destructive === false ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'bg-red-600 text-white'}`}
            >
              {confirm.confirmLabel}
            </button>
          </div>
        </ModalSheet>
      )}
    </div>
  );
};
