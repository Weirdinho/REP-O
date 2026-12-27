import { track } from '@/lib/telemetry';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Pressable, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { clearDraft, createDraftWriter, loadDraft, saveDraft } from '@/lib/workoutDraft';
import { queueStorage, submittingNow, useSyncStatus } from '@/lib/syncQueue';
import type { SavedWorkoutResult } from '@/lib/syncQueue';
import { findAlternatives } from '@shared/utils/alternatives';
import { DEFAULT_FILTERS, filterExercises, userEquipmentTags } from '@shared/utils/exerciseFilters';
import { announceBadges } from '@shared/utils/badgeToast';
import { syncRunner } from '@shared/utils/syncQueue';
import {
  DRAFT_VERSION, NO_REST, actualRestSince, addRest, buildWorkoutBody, elapsedSec, hasWorkingSet, isValidTempo, localSummary,
  makeClientId, parseRir, pauseRest, pauseTimer, restLeftSec, resumeRest, resumeTimer, settleRestored, startRest,
  type DraftItem, type DraftSet, type RestState, type TimerState, type WorkoutDraft,
} from '@shared/utils/workoutDraftCore';
import {
  applySuggestionToSets, recommendationFor, suggestionView, type RecommendationRow,
} from '@shared/utils/suggestion';
import type { Exercise, LoggedSetType, WorkoutPlan, WorkoutSession, PersonalRecord } from '@shared/types/repwise';
import { StickFigure } from '@/components/StickFigure';
import { PlateSheet } from '@/components/workout/PlateSheet';
import { SuggestionCard } from '@/components/workout/SuggestionCard';
import { SyncStatusPill } from '@/components/SyncStatus';
import {
  Button, Card, ConfirmSheet, EmptyState, Field, Header, Icon, IconButton, ListRow, Loading, ProgressBar, Screen, Sheet, Text, success, tap,
} from '@/components/ui';

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const num = (v: string) => Math.max(0, Number(v.replace(',', '.')) || 0);

type Item = DraftItem;
const SET_TYPES: Array<{ value: LoggedSetType; label: string; short: string; hint: string }> = [
  { value: 'normal', label: 'Normal', short: '', hint: 'A regular working set. Counts toward volume and PRs.' },
  { value: 'warmup', label: 'Warm-up', short: 'W', hint: 'Not counted toward volume, set totals or personal records.' },
  { value: 'drop', label: 'Drop set', short: 'D', hint: 'Reduced weight straight after a working set. Counts toward volume.' },
  { value: 'failure', label: 'Failure', short: 'F', hint: 'Taken to technical failure. Counts toward volume.' },
  { value: 'restpause', label: 'Rest-pause', short: 'R', hint: 'A short pause (10-20 s), then more reps with the same weight. Counts toward volume.' },
];
const typeOf = (s: Pick<DraftSet, 'type'>): LoggedSetType => s.type ?? 'normal';
let keySeq = 0;
const newKey = () => `ex${Date.now().toString(36)}${++keySeq}`;

/** Superset groups must be runs of ≥2 consecutive exercises: renumber runs 1..n and clear singletons. */
function normalizeGroups(items: Item[]): Item[] {
  const out = items.map((e) => ({ ...e }));
  let n = 0;
  let i = 0;
  while (i < out.length) {
    const g = out[i].supersetGroup;
    let j = i + 1;
    if (g !== undefined) while (j < out.length && out[j].supersetGroup === g) j++;
    if (g !== undefined && j - i >= 2) {
      n += 1;
      for (let k = i; k < j; k++) out[k].supersetGroup = n;
    } else {
      for (let k = i; k < j; k++) delete out[k].supersetGroup;
    }
    i = j;
  }
  return out;
}
const groupLetter = (g: number) => String.fromCharCode(64 + ((g - 1) % 26) + 1);


export default function WorkoutScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const { plans, featuredPlan, activePlan, user } = useApp();
  const userId = user?.id;
  // A workout that was in progress when the app closed (per signed-in user) is restored here.
  const [saved, setSaved] = useState<{ ready: boolean; draft: WorkoutDraft | null }>({ ready: false, draft: null });
  useEffect(() => {
    let live = true;
    if (!userId) { setSaved({ ready: true, draft: null }); return; }
    void loadDraft(userId).then((d) => { if (live) setSaved({ ready: true, draft: d }); });
    return () => { live = false; };
  }, [userId]);

  if (!saved.ready) return <Screen><Loading label="Loading workout" /></Screen>;
  const draft = saved.draft;
  const plan =
    plans.find((p) => p.id === planId) ??
    (featuredPlan?.id === planId ? featuredPlan : null) ??
    (activePlan?.id === planId ? activePlan : null) ??
    (draft?.planId === planId ? draft.plan : null);
  if (!plan) {
    return (
      <Screen>
        <Header title="Workout" onBack={() => router.back()} />
        <EmptyState icon="alert-circle-outline" title="Workout not found" body="This plan may have been deleted." action={{ label: 'Go back', onPress: () => router.back() }} />
      </Screen>
    );
  }
  // Circuits run on their own screen (other entry points such as Home still link here).
  if (plan.kind === 'circuit') return <Redirect href={`/workout/circuit/${plan.id}`} />;
  // Another workout is unfinished: never silently overwrite it.
  if (draft && draft.planId !== plan.id && userId) {
    return (
      <DraftConflict
        draft={draft}
        onResume={() => router.replace(`/workout/${draft.planId}`)}
        onDiscard={async () => { await clearDraft(userId); setSaved({ ready: true, draft: null }); }}
      />
    );
  }
  return <ActiveWorkout plan={plan} initial={draft && draft.planId === plan.id ? draft : null} />;
}

const DraftConflict: React.FC<{ draft: WorkoutDraft; onResume: () => void; onDiscard: () => void | Promise<void> }> = ({ draft, onResume, onDiscard }) => {
  const [confirm, setConfirm] = useState(false);
  return (
    <Screen>
      <Header title="Workout in progress" onBack={() => router.back()} />
      <Card>
        <Text v="heading">{draft.plan.title}</Text>
        <Text tone="soft">You have an unfinished workout on this device. Resume it, or discard it to start a different one.</Text>
        <Button title="Resume workout" icon="play" onPress={onResume} />
        <Button title="Discard it and start this one" variant="secondary" onPress={() => setConfirm(true)} />
      </Card>
      <ConfirmSheet
        visible={confirm}
        title="Discard the unfinished workout?"
        body="The sets you logged in it will be deleted from this device."
        confirmLabel="Discard workout"
        destructive
        onConfirm={() => { setConfirm(false); void onDiscard(); }}
        onClose={() => setConfirm(false)}
      />
    </Screen>
  );
};

const ToolButton: React.FC<{ icon: React.ComponentProps<typeof Icon>['name']; label: string; onPress: () => void; danger?: boolean }> = ({ icon, label, onPress, danger }) => {
  const t = useTheme();
  const c = danger ? t.danger : t.text;
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: danger ? t.danger : t.border, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={16} color={c} />
      <Text v="caption" style={{ color: c }}>{label}</Text>
    </Pressable>
  );
};


interface SavedOffline { clientId: string; title: string; durationSec: number; sets: number; reps: number; volumeKg: number }

function ActiveWorkout({ plan, initial }: { plan: WorkoutPlan; initial: WorkoutDraft | null }) {
  useKeepAwake();
  const t = useTheme();
  const { exercises, user, sessions, setActivePlan, setSessions, setPersonalRecords, refreshUserData, notify } = useApp();
  const userId = user?.id ?? null;
  const sync = useSyncStatus();

  const restored = useMemo(() => (initial ? settleRestored(initial, Date.now()) : null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [exIndex, setExIndex] = useState(restored?.exIndex ?? 0);
  const [now, setNow] = useState(Date.now());
  const [timer, setTimer] = useState<TimerState>(restored?.timer ?? { baseSec: 0, runningSince: Date.now() });
  const [rest, setRest] = useState<RestState>(restored?.rest ?? NO_REST);
  const [lastSetDoneAt, setLastSetDoneAt] = useState<number | null>(restored?.lastSetDoneAt ?? null);
  const [notes, setNotes] = useState(restored?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<WorkoutSession | null>(null);
  const [offline, setOffline] = useState<SavedOffline | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [logged, setLogged] = useState<Item[]>(() =>
    restored
      ? restored.items
      : normalizeGroups(plan.exercises.map((pe) => {
          const cat = exercises.find((e) => e.id === pe.exerciseId);
          const reps = Number.parseInt(pe.reps, 10) || 10;
          const weight = pe.suggestedWeightKg ?? (cat?.equipment === 'Bodyweight' ? 0 : 20);
          return {
            key: newKey(),
            restSec: pe.restSec ?? 90,
            supersetGroup: pe.supersetGroup,
            exerciseId: pe.exerciseId,
            exerciseName: pe.exerciseName,
            muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
            sets: Array.from({ length: pe.sets }, (_, i): DraftSet => ({ setNumber: i + 1, type: 'normal', reps, weightKg: weight, completed: false })),
          };
        })),
  );
  const [rev, setRev] = useState(0); // bumps input keys when values are changed programmatically
  const [typeSheet, setTypeSheet] = useState<number | null>(null);
  const [detailsOpen, setDetailsOpen] = useState<string[]>(restored?.detailsOpen ?? []);
  const [plateFor, setPlateFor] = useState<number | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [heartbeat, setHeartbeat] = useState(0);
  const startedAt = useRef(restored?.startedAt ?? Date.now());
  const clientIdRef = useRef<string | undefined>(restored?.clientId);
  const writer = useMemo(() => createDraftWriter(), []);

  useEffect(() => {
    setActivePlan(plan);
    return () => setActivePlan(null);
  }, [plan, setActivePlan]);
  // A resumed draft is the same workout, so only a fresh start counts.
  useEffect(() => {
    if (!restored) track('workout_started', { kind: plan.kind === 'circuit' ? 'circuit' : 'strength', exercise_count: plan.exercises?.length });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const finished = !!summary || !!offline;
  const paused = timer.runningSince === null;
  const elapsed = elapsedSec(timer, now);
  const restLeft = restLeftSec(rest, now);

  // Timers are timestamps; this interval only repaints. Re-sync the instant the app returns to the foreground.
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setNow(Date.now()); });
    return () => { clearInterval(id); sub.remove(); };
  }, [finished]);

  // Save-in-progress heartbeat so a crash never costs more than ~30 s of clock.
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setHeartbeat((h) => h + 1), 30_000);
    return () => clearInterval(id);
  }, [finished]);

  const prevRest = useRef(restLeft);
  useEffect(() => {
    if (prevRest.current > 0 && restLeft === 0 && !finished) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setRest(NO_REST);
    }
    prevRest.current = restLeft;
  }, [restLeft, finished]);

  // ---------- persisted draft ----------
  const latest = useRef<WorkoutDraft | null>(null);
  latest.current = userId
    ? {
        v: DRAFT_VERSION, userId, planId: plan.id, plan, startedAt: startedAt.current, savedAt: Date.now(), clientId: clientIdRef.current,
        items: logged, exIndex, notes, timer, rest, lastSetDoneAt, detailsOpen,
      }
    : null;
  useEffect(() => {
    if (finished || !userId) return;
    writer.schedule(() => latest.current as WorkoutDraft);
  }, [logged, exIndex, notes, timer, rest, lastSetDoneAt, detailsOpen, heartbeat, finished, userId, writer]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') void writer.flush(); });
    return () => { sub.remove(); void writer.flush(); };
  }, [writer]);

  const exit = useCallback(() => {
    setActivePlan(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [setActivePlan]);

  // Android hardware back asks before leaving a session in progress.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (finished) exit();
      else setConfirmExit(true);
      return true;
    });
    return () => sub.remove();
  }, [finished, exit]);

  const cur = logged[exIndex];
  const catalog = exercises.find((e) => e.id === cur?.exerciseId);
  const next = logged[exIndex + 1];
  const total = logged.reduce((a, e) => a + e.sets.length, 0);
  const done = logged.reduce((a, e) => a + e.sets.filter((s) => s.completed).length, 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  // ---------- Last performance (server, with the loaded history as an offline fallback) ----------
  const [prevMap, setPrevMap] = useState<Record<string, Array<{ weightKg: number; reps: number }> | null>>({});
  const askedPrev = useRef(new Set<string>());
  const idsKey = useMemo(() => Array.from(new Set(logged.map((e) => e.exerciseId))).join(','), [logged]);
  useEffect(() => {
    if (!userId) return;
    const want = idsKey.split(',').filter((id) => id && !askedPrev.current.has(id)).slice(0, 40);
    if (!want.length) return;
    want.forEach((id) => askedPrev.current.add(id));
    api<{ previous: Record<string, { sets: Array<{ weightKg: number; reps: number }> } | null> }>(
      `/api/workouts/previous?exerciseIds=${encodeURIComponent(want.join(','))}`,
    )
      .then((res) => {
        setPrevMap((m) => {
          const n = { ...m };
          for (const id of want) n[id] = res.previous?.[id]?.sets?.map((s) => ({ weightKg: s.weightKg, reps: s.reps })) ?? null;
          return n;
        });
      })
      .catch(() => want.forEach((id) => askedPrev.current.delete(id))); // offline: try again later, fall back to local history
  }, [idsKey, userId]);

  const prevSets = useMemo(() => {
    if (!cur) return [] as Array<{ weightKg: number; reps: number }>;
    const fromServer = prevMap[cur.exerciseId];
    if (fromServer?.length) return fromServer;
    for (const sess of sessions) {
      const ex = sess.exercises.find((e) => e.exerciseId === cur.exerciseId);
      const work = ex?.sets.filter((s) => s.completed && s.type !== 'warmup') ?? [];
      if (work.length) return work.map((s) => ({ weightKg: s.weightKg, reps: s.reps }));
    }
    return [];
  }, [sessions, prevMap, cur?.exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Suggested next target ----------
  const [recs, setRecs] = useState<RecommendationRow[] | null>(null);
  const [recBusy, setRecBusy] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    api<{ recommendations: RecommendationRow[] }>('/api/training/recommendations')
      .then((r) => { if (live) setRecs(r.recommendations ?? []); })
      .catch(() => {}); // offline or not available: simply no suggestion
    return () => { live = false; };
  }, [userId]);
  const rec = cur ? recommendationFor(recs, cur.exerciseId) : null;
  const sv = suggestionView(rec);

  const patchCur = (fn: (e: Item) => Item) =>
    setLogged((prev) => prev.map((e, i) => (i === exIndex ? fn(e) : e)));
  const patchSet = (si: number, p: Partial<DraftSet>) =>
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, ...p } : s)) }));
  const setField = (si: number, field: 'reps' | 'weightKg', v: number) => patchSet(si, { [field]: v });

  const respond = async (action: 'accept' | 'modify' | 'dismiss', kg?: number) => {
    if (!rec?.recommendationId || !sv) return;
    setRecBusy(true);
    try {
      await api(`/api/training/recommendations/${rec.recommendationId}/respond`, {
        method: 'POST',
        body: action === 'modify' ? { action, nextWeightKg: kg } : { action },
      });
      const status = action === 'accept' ? 'accepted' : action === 'modify' ? 'modified' : 'dismissed';
      setRecs((rs) => rs?.map((r) => (r.recommendationId === rec.recommendationId ? { ...r, status, userNextWeightKg: kg ?? r.userNextWeightKg } : r)) ?? rs);
      if (action !== 'dismiss') {
        patchCur((e) => ({ ...e, sets: applySuggestionToSets(e.sets, action === 'modify' ? kg ?? null : sv.weightKg, sv.reps) }));
        setRev((r) => r + 1);
        notify(action === 'accept' ? 'Suggestion applied to your remaining sets.' : 'Your weight is applied to your remaining sets.', 'success');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setRecs((rs) => rs?.map((r) => (r.recommendationId === rec.recommendationId ? { ...r, status: 'superseded' } : r)) ?? rs);
        notify('A newer workout replaced this suggestion.', 'info');
      } else {
        notify(errorMessage(err, 'Could not save your answer. Check your connection.'), 'error');
      }
    } finally {
      setRecBusy(false);
    }
  };

  const groupInfo = (idx: number) => {
    const g = logged[idx]?.supersetGroup;
    if (g === undefined) return { g: undefined, first: idx, last: idx };
    let first = idx, last = idx;
    while (first > 0 && logged[first - 1].supersetGroup === g) first--;
    while (last < logged.length - 1 && logged[last + 1].supersetGroup === g) last++;
    return { g, first, last };
  };
  const gi = groupInfo(exIndex);

  const toggle = (si: number) => {
    const was = cur.sets[si].completed;
    const n = Date.now();
    if (!was) {
      const ar = actualRestSince(lastSetDoneAt, n);
      patchSet(si, { completed: true, ...(ar !== undefined ? { actualRestSec: ar } : {}) });
      setLastSetDoneAt(n);
      success();
      // In a superset the rest starts only after the last exercise of the round.
      if (gi.g === undefined || exIndex === gi.last) setRest(startRest(logged[gi.last].restSec || 90, n));
    } else {
      patchSet(si, { completed: false });
    }
    setNow(n);
  };
  const togglePause = () => {
    const n = Date.now();
    if (paused) { setTimer((x) => resumeTimer(x, n)); setRest((r) => resumeRest(r, n)); }
    else { setTimer((x) => pauseTimer(x, n)); setRest((r) => pauseRest(r, n)); }
    setNow(n);
  };
  const addSet = () =>
    patchCur((e) => {
      const last = e.sets[e.sets.length - 1];
      return { ...e, sets: [...e.sets, { setNumber: e.sets.length + 1, type: 'normal', reps: last?.reps ?? 10, weightKg: last?.weightKg ?? 0, completed: false }] };
    });
  const prefill = (si: number, p: { weightKg: number; reps: number }) => {
    tap();
    patchSet(si, { weightKg: p.weightKg, reps: p.reps });
    setRev((r) => r + 1);
  };
  const toggleLink = () => {
    if (exIndex === 0) return;
    setLogged((prev) => {
      const linked = prev[exIndex].supersetGroup !== undefined && prev[exIndex].supersetGroup === prev[exIndex - 1].supersetGroup;
      const next2 = prev.map((e) => ({ ...e }));
      if (linked) {
        next2[exIndex].supersetGroup = undefined;
      } else {
        const g = next2[exIndex - 1].supersetGroup ?? Math.min(20, Math.max(0, ...next2.map((e) => e.supersetGroup ?? 0)) + 1);
        next2[exIndex - 1].supersetGroup = g;
        // joining pulls the whole group of this exercise into the previous one
        const old = next2[exIndex].supersetGroup;
        next2.forEach((e, i) => { if (i === exIndex || (old !== undefined && e.supersetGroup === old)) e.supersetGroup = g; });
      }
      return normalizeGroups(next2);
    });
  };
  const swapTo = (alt: Exercise) => {
    const bw = alt.equipment === 'Bodyweight';
    patchCur((e) => ({
      ...e,
      exerciseId: alt.id,
      exerciseName: alt.name,
      muscleGroup: alt.muscleGroup,
      sets: e.sets.map((s) => ({ ...s, completed: false, rpe: undefined, rir: undefined, tempo: undefined, actualRestSec: undefined, weightKg: bw ? 0 : s.weightKg })),
    }));
    setRev((r) => r + 1);
    setSwapOpen(false);
    notify(`Swapped to ${alt.name}.`, 'success');
  };
  const addExercise = (ex: Exercise) => {
    setLogged((prev) => [...prev, {
      key: newKey(),
      restSec: ex.recommendedRestSec,
      exerciseId: ex.id,
      exerciseName: ex.name,
      muscleGroup: ex.muscleGroup,
      sets: Array.from({ length: ex.recommendedSets }, (_, i): DraftSet => ({
        setNumber: i + 1, type: 'normal', reps: Number.parseInt(ex.recommendedReps, 10) || 10, weightKg: ex.equipment === 'Bodyweight' ? 0 : 20, completed: false,
      })),
    }]);
    setExIndex(logged.length);
    setAddOpen(false);
    setQuery('');
  };
  const removeCurrent = () => {
    setConfirmRemove(false);
    if (logged.length <= 1) {
      notify('A workout needs at least one exercise.', 'error');
      return;
    }
    setLogged((prev) => normalizeGroups(prev.filter((_, i) => i !== exIndex)));
    setExIndex((i) => Math.max(0, Math.min(i, logged.length - 2)));
    setRev((r) => r + 1);
  };

  const alternatives = useMemo(() => {
    if (!swapOpen || !catalog) return [];
    const owned = user?.profile.availableEquipment?.length ? userEquipmentTags(user.profile.availableEquipment) : undefined;
    return findAlternatives(catalog, exercises, { owned, limit: 8 });
  }, [swapOpen, catalog, exercises, user?.profile.availableEquipment]);
  const addResults = useMemo(
    () => (addOpen ? filterExercises(exercises, { ...DEFAULT_FILTERS, query }).slice(0, 40) : []),
    [addOpen, exercises, query],
  );

  const finish = async () => {
    if (submitting) return;
    if (!hasWorkingSet(logged)) {
      notify('Mark at least one working set as done (warm-ups don\'t count) before finishing.', 'error');
      return;
    }
    if (!userId) {
      notify('Sign in to save your workout.', 'error');
      return;
    }
    // One id for this workout, created now and persisted before the first attempt: every retry is the same workout.
    if (!clientIdRef.current) clientIdRef.current = makeClientId();
    const clientId = clientIdRef.current;
    const finishedAt = Date.now();
    const durationSec = elapsedSec(timer, finishedAt);
    const { body, errors } = buildWorkoutBody({
      planId: plan.id, title: plan.title, items: logged, notes, durationSec, clientId, completedAt: new Date(finishedAt).toISOString(),
    });
    if (errors.length) {
      notify(errors[0].message, 'error');
      setExIndex(errors[0].exerciseIndex);
      setDetailsOpen((o) => (o.includes(logged[errors[0].exerciseIndex].key) ? o : [...o, logged[errors[0].exerciseIndex].key]));
      return;
    }
    setSubmitting(true);
    if (latest.current) await saveDraft({ ...latest.current, clientId });
    submittingNow.add(clientId);
    try {
      // The shared runner stores the workout first, then tries once; a repeat of the same clientId can never duplicate it.
      const out = await syncRunner.submit(body as Record<string, unknown> & { clientId: string }, plan.title);
      if (out.status === 'synced') {
        const res = out.result as SavedWorkoutResult;
        writer.close();
        await clearDraft(userId);
        setSessions((prev) => (prev.some((s) => s.id === res.session.id) ? prev : [res.session, ...prev]));
        setPersonalRecords(res.personalRecords);
        setSummary(res.session);
        success();
        notify('Workout session saved to history.', 'success');
        announceBadges(notify, res.newBadges);
        void refreshUserData();
      } else if (out.status === 'queued') {
        // Offline / server trouble: it is in the sync queue. Only drop the draft once the queue write has reached disk.
        try {
          await queueStorage.settled();
        } catch {
          notify('Could not reach the server and could not store the workout on this device. Your sets are still here: try again.', 'error');
          return;
        }
        writer.close();
        await clearDraft(userId);
        const ls = localSummary(logged);
        setOffline({ clientId, title: plan.title, durationSec, sets: ls.sets, reps: ls.reps, volumeKg: ls.volumeKg });
        success();
        notify('Saved offline. It will sync automatically.', 'info');
      } else if (out.status === 'rejected') {
        // The server refused it (4xx): keep everything on screen so nothing is lost.
        notify(out.message || 'Failed to save workout.', 'error');
      } else {
        notify('Could not reach the server and could not store the workout on this device. Your sets are still here: try again.', 'error');
      }
    } finally {
      submittingNow.delete(clientId);
      setSubmitting(false);
    }
  };

  const discard = async () => {
    setConfirmExit(false);
    track('workout_abandoned', { kind: plan.kind === 'circuit' ? 'circuit' : 'strength', elapsed_min: Math.round((Date.now() - startedAt.current) / 60000) });
    writer.close();
    if (userId) await clearDraft(userId);
    exit();
  };
  const saveForLater = async () => {
    setConfirmExit(false);
    // Freeze the clock so the saved session doesn't keep counting while the app is closed.
    if (latest.current) await saveDraft({ ...latest.current, timer: pauseTimer(timer, Date.now()), rest: pauseRest(rest, Date.now()) });
    writer.close();
    exit();
  };

  if (offline) {
    const stillQueued = sync.items.find((i) => i.clientId === offline.clientId);
    const synced = !stillQueued;
    return (
      <Screen edges={['top', 'bottom']}>
        <Card style={{ borderColor: t.accent, padding: 20, gap: 16 }}>
          <View>
            <Text v="caption" tone="accent">{synced ? 'Synced' : stillQueued?.status === 'rejected' ? 'Needs attention' : 'Saved offline, will sync'}</Text>
            <Text v="display">{offline.title}</Text>
            <Text v="small" tone="muted">
              {synced
                ? 'Your workout has reached your history.'
                : stillQueued?.status === 'rejected'
                  ? `The server did not accept it${stillQueued.error ? `: ${stillQueued.error}` : '.'} It is kept on this device.`
                  : 'Your workout is stored on this device and uploads by itself when you are back online. You can close the app.'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['Duration', clock(offline.durationSec)],
              ['Sets Done', String(offline.sets)],
              ['Total Reps', String(offline.reps)],
              ['Volume', `${offline.volumeKg.toLocaleString()} kg`],
            ] as const).map(([l, v]) => (
              <View key={l} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12 }}>
                <Text v="small" tone="muted">{l}</Text>
                <Text v="heading" style={{ fontFamily: fonts.mono }}>{v}</Text>
              </View>
            ))}
          </View>
          {!synced ? <SyncStatusPill /> : null}
          {!synced && stillQueued?.status !== 'rejected' ? (
            <Button title={sync.syncing ? 'Syncing…' : 'Try syncing now'} icon="sync" variant="secondary" loading={sync.syncing} onPress={() => void syncRunner.flush(true)} />
          ) : null}
          <Button title="Done" variant={synced ? 'primary' : 'secondary'} onPress={exit} />
        </Card>
      </Screen>
    );
  }

  if (summary) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Card style={{ borderColor: t.accent, padding: 20, gap: 16 }}>
          <View>
            <Text v="caption" tone="accent">Session Complete</Text>
            <Text v="display">{summary.title}</Text>
            <Text v="small" tone="muted">Logged and synced to your progress timeline.</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['Duration', clock(summary.durationSec)],
              ['Sets Done', String(summary.totalSets)],
              ['Total Reps', String(summary.totalReps)],
              ['Volume', `${summary.totalVolumeKg.toLocaleString()} kg`],
            ] as const).map(([l, v]) => (
              <View key={l} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12 }}>
                <Text v="small" tone="muted">{l}</Text>
                <Text v="heading" style={{ fontFamily: fonts.mono }}>{v}</Text>
              </View>
            ))}
          </View>
          {summary.newPRs.length > 0 ? (
            <View style={{ borderRadius: 12, borderWidth: 1, borderColor: t.accent, padding: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="trophy" color={t.accentText} size={18} />
                <Text v="caption" tone="accent">New Personal Records Set</Text>
              </View>
              {summary.newPRs.map((pr) => (
                <View key={pr.exerciseId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1 }}>{pr.exerciseName}</Text>
                  <Text v="small" style={{ fontFamily: fonts.mono }}>{pr.weightKg} kg × {pr.reps} ({pr.estimated1RM} kg 1RM)</Text>
                </View>
              ))}
            </View>
          ) : null}
          {summary.notes ? <Text v="small" tone="muted"><Text v="small" style={{ fontFamily: fonts.bodyBold }}>Notes: </Text>{summary.notes}</Text> : null}
          <Button title="View Progress Analytics" onPress={() => { setActivePlan(null); router.replace('/progress'); }} />
          <Button title="Done" variant="secondary" onPress={exit} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
      contentStyle={{ gap: 14, paddingBottom: 24 }}
      footer={
        <View style={{ padding: 12 }}>
          <Button title={submitting ? 'Saving...' : 'Finish Workout'} icon="checkmark" loading={submitting} onPress={finish} />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <IconButton name="close" label="Exit active workout" onPress={() => setConfirmExit(true)} />
        <View style={{ flex: 1 }}>
          <Text v="heading" numberOfLines={1}>{plan.title}</Text>
          <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{clock(elapsed)} · {done}/{total} sets ({pct}%)</Text>
        </View>
        <Button title={paused ? 'Resume' : 'Pause'} icon={paused ? 'play' : 'pause'} variant="secondary" small onPress={togglePause} />
      </View>
      <ProgressBar value={pct / 100} />
      <SyncStatusPill />

      {restLeft > 0 ? (
        <View style={{ backgroundColor: '#151917', borderWidth: 1, borderColor: t.accent, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="timer-outline" color="#B7F36B" size={24} />
          <View style={{ flex: 1 }}>
            <Text v="small" style={{ color: '#929B94' }}>Rest Timer</Text>
            <Text v="title" style={{ color: '#B7F36B', fontFamily: fonts.mono }}>{clock(restLeft)}</Text>
          </View>
          <Button title="+15s" variant="secondary" small onPress={() => setRest((r) => addRest(r, 15, Date.now()))} />
          <Button title="Skip" icon="play-skip-forward" small onPress={() => setRest(NO_REST)} />
        </View>
      ) : null}

      {catalog ? <StickFigure exercise={catalog} maxHeight={240} autoPlay={!paused} /> : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ flex: 1 }}>
            <Text v="small" tone="muted">Exercise {exIndex + 1} of {logged.length} · {cur.muscleGroup}</Text>
            <Text v="title">{cur.exerciseName}</Text>
          </View>
          <IconButton name="chevron-back" label="Previous exercise" onPress={() => exIndex > 0 && setExIndex(exIndex - 1)} color={exIndex === 0 ? t.muted : undefined} style={{ width: 44, height: 44 }} />
          <IconButton name="chevron-forward" label="Next exercise" onPress={() => exIndex < logged.length - 1 && setExIndex(exIndex + 1)} color={exIndex >= logged.length - 1 ? t.muted : undefined} style={{ width: 44, height: 44 }} />
        </View>

        {gi.g !== undefined ? (
          <View style={{ borderRadius: 10, borderWidth: 1, borderColor: t.accent, padding: 10, gap: 2 }}>
            <Text v="caption" tone="accent">Superset {groupLetter(gi.g)} · {exIndex - gi.first + 1} of {gi.last - gi.first + 1}</Text>
            <Text v="small" tone="muted">
              {exIndex === gi.last
                ? 'Last exercise of the round — the rest timer starts after each set here.'
                : `No rest yet: go straight to ${logged[exIndex + 1].exerciseName}.`}
            </Text>
          </View>
        ) : null}

        {rec && sv ? (
          <SuggestionCard
            row={rec}
            view={sv}
            busy={recBusy}
            onAccept={() => void respond('accept')}
            onModify={(kg) => void respond('modify', kg)}
            onDismiss={() => void respond('dismiss')}
          />
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {exIndex > 0 ? (
            <ToolButton
              icon="link"
              label={cur.supersetGroup !== undefined && cur.supersetGroup === logged[exIndex - 1].supersetGroup ? 'Unlink superset' : 'Superset with previous'}
              onPress={toggleLink}
            />
          ) : null}
          <ToolButton icon="swap-horizontal" label="Swap exercise" onPress={() => setSwapOpen(true)} />
          <ToolButton
            icon="options-outline"
            label={detailsOpen.includes(cur.key) ? 'Hide details' : 'Set details'}
            onPress={() => setDetailsOpen((o) => (o.includes(cur.key) ? o.filter((k) => k !== cur.key) : [...o, cur.key]))}
          />
          <ToolButton icon="trash-outline" label="Remove" danger onPress={() => setConfirmRemove(true)} />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
          <Text v="caption" tone="muted" style={{ width: 44 }}>Set</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>Weight (kg)</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>Reps</Text>
          <Text v="caption" tone="muted" style={{ width: 44, textAlign: 'right' }}>Done</Text>
        </View>
        {cur.sets.map((s, si) => {
          const st = typeOf(s);
          const meta = SET_TYPES.find((x) => x.value === st)!;
          const warm = st === 'warmup';
          const workIdx = cur.sets.slice(0, si).filter((x) => typeOf(x) !== 'warmup').length;
          const label = meta.short || String(workIdx + 1);
          const prev = warm ? undefined : prevSets[workIdx];
          const fk = `${cur.key}-${si}-${rev}`;
          return (
            <View key={`${cur.key}-${si}`} style={{ gap: 2 }}>
              <View
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: 12, borderWidth: 1,
                  borderStyle: warm ? 'dashed' : 'solid',
                  borderColor: s.completed ? t.accent : t.border, backgroundColor: s.completed ? 'rgba(183,243,107,0.10)' : 'transparent',
                  opacity: warm && !s.completed ? 0.85 : 1,
                }}
              >
                <Pressable
                  onPress={() => { tap(); setTypeSheet(si); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Set ${si + 1}, ${meta.label}. Change set type`}
                  style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: st === 'normal' ? t.border : t.accent }}
                >
                  <Text v="bodyStrong" style={{ fontFamily: fonts.mono, color: st === 'normal' ? t.text : t.accentText }}>{label}</Text>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Field
                    keyboardType="decimal-pad"
                    defaultValue={String(s.weightKg)}
                    key={`w-${fk}`}
                    onChangeText={(v) => setField(si, 'weightKg', num(v))}
                    selectTextOnFocus
                    accessibilityLabel={`Set ${si + 1} weight in kg`}
                    style={{ minHeight: 44, fontFamily: fonts.mono }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    keyboardType="number-pad"
                    defaultValue={String(s.reps)}
                    key={`r-${fk}`}
                    onChangeText={(v) => setField(si, 'reps', Math.floor(num(v)))}
                    selectTextOnFocus
                    accessibilityLabel={`Set ${si + 1} repetitions`}
                    style={{ minHeight: 44, fontFamily: fonts.mono }}
                  />
                </View>
                <Pressable
                  onPress={() => toggle(si)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: s.completed }}
                  accessibilityLabel={`Mark set ${si + 1} ${s.completed ? 'incomplete' : 'complete'}`}
                  style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: s.completed ? t.accent : 'transparent', borderWidth: s.completed ? 0 : 1, borderColor: t.border }}
                >
                  <Icon name="checkmark" color={s.completed ? t.onAccent : t.muted} />
                </Pressable>
              </View>
              {warm ? (
                <Text v="caption" tone="muted" style={{ paddingHorizontal: 8 }}>Warm-up · not counted toward volume, sets or PRs</Text>
              ) : st !== 'normal' ? (
                <Text v="caption" tone="muted" style={{ paddingHorizontal: 8 }}>{meta.label}</Text>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {prev ? (
                  <Pressable
                    onPress={() => prefill(si, prev)}
                    accessibilityRole="button"
                    accessibilityLabel={`Last time ${prev.weightKg} kilograms for ${prev.reps} reps. Tap to copy`}
                    style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
                  >
                    <Text v="small" tone="muted">
                      Last: <Text v="small" tone="accent" style={{ fontFamily: fonts.mono }}>{prev.weightKg} kg × {prev.reps}</Text>  · tap to copy
                    </Text>
                  </Pressable>
                ) : <View style={{ flex: 1 }} />}
                {catalog?.equipment !== 'Bodyweight' ? (
                  <Pressable
                    onPress={() => { tap(); setPlateFor(si); }}
                    accessibilityRole="button"
                    accessibilityLabel={`Plate calculator for set ${si + 1}`}
                    style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 }}
                  >
                    <Icon name="barbell-outline" size={16} color={t.accentText} />
                    <Text v="small" tone="accent">Plates</Text>
                  </Pressable>
                ) : null}
              </View>
              {detailsOpen.includes(cur.key) ? (
                <View style={{ paddingHorizontal: 4, paddingBottom: 6, gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Field
                        label="RPE (1–10)"
                        keyboardType="decimal-pad"
                        defaultValue={s.rpe ? String(s.rpe) : ''}
                        key={`p-${fk}`}
                        placeholder="–"
                        maxLength={4}
                        onChangeText={(v) => {
                          const n = Number(v.replace(',', '.'));
                          patchSet(si, { rpe: v.trim() && Number.isFinite(n) && n >= 1 && n <= 10 ? n : undefined });
                        }}
                        accessibilityLabel={`Set ${si + 1} RPE`}
                        style={{ minHeight: 44, fontFamily: fonts.mono }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field
                        label="RIR (0–10)"
                        keyboardType="number-pad"
                        defaultValue={s.rir !== undefined ? String(s.rir) : ''}
                        key={`i-${fk}`}
                        placeholder="–"
                        maxLength={2}
                        onChangeText={(v) => patchSet(si, { rir: parseRir(v) })}
                        accessibilityLabel={`Set ${si + 1} reps in reserve`}
                        style={{ minHeight: 44, fontFamily: fonts.mono }}
                      />
                    </View>
                    <View style={{ flex: 1.2 }}>
                      <Field
                        label="Tempo"
                        defaultValue={s.tempo ?? ''}
                        key={`t-${fk}`}
                        placeholder="3-1-1-0"
                        maxLength={9}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        onChangeText={(v) => patchSet(si, { tempo: v.trim() ? v : undefined })}
                        accessibilityLabel={`Set ${si + 1} tempo, for example 3-1-1-0`}
                        style={{ minHeight: 44, fontFamily: fonts.mono }}
                      />
                    </View>
                  </View>
                  {s.tempo && !isValidTempo(s.tempo) ? <Text v="small" tone="danger">Tempo is four parts, each 0–9 or X, like 3-1-1-0.</Text> : null}
                  {s.actualRestSec !== undefined ? <Text v="caption" tone="muted">Rest before this set: {clock(s.actualRestSec)}</Text> : null}
                </View>
              ) : null}
            </View>
          );
        })}
        <Button title="Add Set" icon="add" variant="secondary" onPress={() => { tap(); addSet(); }} />
      </Card>

      <Field label="Session notes" multiline value={notes} onChangeText={setNotes} placeholder="Form cues, energy level, or weight notes..." style={{ minHeight: 70 }} />

      <Card>
        <Text v="small" tone="muted">Up Next</Text>
        <Text v="heading">{next ? next.exerciseName : 'Final Exercise — Ready to Finish'}</Text>
        {next ? <Button title={`Jump to ${next.exerciseName}`} variant="ghost" onPress={() => setExIndex(exIndex + 1)} /> : null}
        <Button title="Add exercise" icon="add" variant="secondary" onPress={() => setAddOpen(true)} />
      </Card>

      <Sheet visible={typeSheet !== null} onClose={() => setTypeSheet(null)} title="Set type">
        {SET_TYPES.map((o) => {
          const active = typeSheet !== null && typeOf(cur.sets[typeSheet] ?? { type: 'normal' }) === o.value;
          return (
            <Pressable
              key={o.value}
              onPress={() => { if (typeSheet !== null) patchSet(typeSheet, { type: o.value }); setTypeSheet(null); }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{ minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: active ? t.accent : t.border, padding: 12, justifyContent: 'center' }}
            >
              <Text v="bodyStrong">{o.label}{active ? '  ✓' : ''}</Text>
              <Text v="small" tone="muted">{o.hint}</Text>
            </Pressable>
          );
        })}
      </Sheet>

      <PlateSheet
        visible={plateFor !== null}
        onClose={() => setPlateFor(null)}
        weightKg={plateFor !== null ? cur.sets[plateFor]?.weightKg ?? 0 : 0}
        onUse={(kg) => { if (plateFor !== null) { patchSet(plateFor, { weightKg: kg }); setRev((r) => r + 1); } }}
      />

      <Sheet visible={swapOpen} onClose={() => setSwapOpen(false)} title={`Swap ${cur.exerciseName}`}>
        <Text v="small" tone="muted">Alternatives that train the same muscles{user?.profile.availableEquipment?.length ? ', ranked by the equipment you own' : ''}. Sets reset to not done.</Text>
        {alternatives.length === 0 ? (
          <Text tone="muted">No alternatives found for this exercise.</Text>
        ) : (
          alternatives.map((a) => (
            <ListRow key={a.exercise.id} icon="swap-horizontal" title={a.exercise.name} subtitle={`${a.reason} · ${a.exercise.equipment}`} onPress={() => swapTo(a.exercise)} />
          ))
        )}
      </Sheet>

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add exercise">
        <Field placeholder="Search exercises, muscles or equipment" value={query} onChangeText={setQuery} autoCorrect={false} accessibilityLabel="Search exercises" />
        {addResults.length === 0 ? (
          <Text tone="muted">No exercises match your search.</Text>
        ) : (
          addResults.map((e) => <ListRow key={e.id} icon="barbell-outline" title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}`} onPress={() => addExercise(e)} />)
        )}
      </Sheet>

      <ConfirmSheet
        visible={confirmRemove}
        title={`Remove ${cur.exerciseName}?`}
        body="Its sets are dropped from this session. They won't be saved."
        confirmLabel="Remove exercise"
        destructive
        onConfirm={removeCurrent}
        onClose={() => setConfirmRemove(false)}
      />

      <Sheet visible={confirmExit} onClose={() => setConfirmExit(false)} title="Leave this workout?">
        <Text tone="soft">Save it to carry on later (it stays on this device), or discard the sets you logged.</Text>
        <Button title="Save for later" icon="bookmark-outline" onPress={() => void saveForLater()} />
        <Button title="Keep training" variant="secondary" onPress={() => setConfirmExit(false)} />
        <Button title="Discard workout" variant="danger" onPress={() => void discard()} />
      </Sheet>
    </Screen>
  );
}
