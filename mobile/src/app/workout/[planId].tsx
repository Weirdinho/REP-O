import { fromW, localizeResponse, maxW, startWeightKg, stepW, toW, vol, wUnit, wt } from '@shared/utils/units';
import { stepEntry } from '@shared/utils/numberEntry';
import { guideFor, guideText, isTimed, openingSets, resizeRows, setsLine, weightSteps, weightsLine } from '@shared/utils/setPlan';
import { FigureThumb } from '@/components/FigureThumb';
import { LinkButton, NumEntry, SetCount } from '@/components/workout/SetInputs';
import { plannedRest } from '@shared/utils/preferences';
import { PushPrompt } from '@/components/PushPrompt';
import { FeedbackCard } from '@/components/workout/FeedbackCard';
import { ShareWorkout } from '@/components/workout/ShareWorkout';
import { RestTimer } from '@/components/workout/RestTimer';
import { WorkoutResults } from '@/components/workout/WorkoutResults';
import { scheduleRestNotice } from '@/lib/restNotice';
import { restFor } from '@shared/utils/exercisePrefs';
import { calculateSessionMetrics } from '@shared/utils/fitnessMath';
import { buildWorkoutSummary, type WorkoutSummary } from '@shared/utils/workoutSummary';
import { resolveExerciseMuscles } from '@shared/data/anatomy/resolve';
import { MAX_EXERCISE_NOTE, REST_CHOICES, SET_TYPE_HINT, SET_TYPE_LABEL, SET_TYPE_ORDER, MAX_REPS, MAX_WEIGHT_KG, currentSetIndex, nextInSuperset, shouldStartRest } from '@shared/utils/workoutLogic';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, BackHandler, Pressable, ScrollView, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp, useSettled } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { clearDraft, createDraftWriter, loadDraft, saveDraft } from '@/lib/workoutDraft';
import { queueStorage, submittingNow, useSyncStatus } from '@/lib/syncQueue';
import type { SavedWorkoutResult } from '@/lib/syncQueue';
import { findAlternatives } from '@shared/utils/alternatives';
import { homeCheck } from '@shared/utils/workoutGen/metadata';
import { DEFAULT_FILTERS, filterExercises, userEquipmentTags } from '@shared/utils/exerciseFilters';
import { minimumWarning, missedMinimums, onFinishScreen, recordsTitle } from '@shared/utils/rewards';
import type { RewardSummary } from '@shared/types/engagement';
import { RewardPanel } from '@/components/workout/RewardPanel';
import { syncRunner } from '@shared/utils/syncQueue';
import {
  DRAFT_VERSION, NO_REST, actualRestSince, addRest, buildWorkoutBody, elapsedSec, hasWorkingSet, isValidTempo, localSummary,
  makeClientId, missingInSet, pauseRest, pauseTimer, restLeftSec, resumeRest, resumeTimer, settleRestored, startRest,
  type DraftItem, type DraftSet, type RestState, type TimerState, type WorkoutDraft,
} from '@shared/utils/workoutDraftCore';
import {
  applySuggestionToSets, recommendationFor, suggestionView, type RecommendationRow,
} from '@shared/utils/suggestion';
import type { Exercise, LoggedSetType, SetTarget, WorkoutPlan, WorkoutSession, PersonalRecord } from '@shared/types/repwise';
import { ExerciseFigure } from '@/components/ExerciseFigure';
import { PlateSheet } from '@/components/workout/PlateSheet';
import { SuggestionCard } from '@/components/workout/SuggestionCard';
import { SyncStatusPill } from '@/components/SyncStatus';
import {
  Button, Card, ConfirmSheet, EmptyState, Field, Header, Icon, IconButton, ListRow, Loading, ProgressBar, Screen, Sheet, Text, success, tap,
} from '@/components/ui';

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
/** Sets as the workout opens. A number nobody has given yet stays missing and its box stays empty. */
const makeSets = (targets: SetTarget[]): DraftSet[] => targets.map((x, i) => ({ setNumber: i + 1, type: 'normal', reps: x.reps, weightKg: x.weightKg, completed: false }));
/** "60 kg × 8" as far as it is known. */
const setText = (s: DraftSet): string => [s.weightKg ? wt(s.weightKg) : '', s.reps ? (s.weightKg ? `${s.reps}` : `${s.reps} reps`) : ''].filter(Boolean).join(' × ');

type Item = DraftItem;
const SHORT: Record<LoggedSetType, string> = { normal: '', warmup: 'W', drop: 'D', backoff: 'B', failure: 'F', restpause: 'R' };
const SET_TYPES = SET_TYPE_ORDER.map((value) => ({ value, label: SET_TYPE_LABEL[value], short: SHORT[value], hint: SET_TYPE_HINT[value] }));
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

  const settled = useSettled(2500);
  if (!saved.ready || (!settled && !saved.draft)) return <Screen><Loading label="Loading workout" /></Screen>;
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
      style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: danger ? t.danger : t.border, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={16} color={c} />
      <Text v="caption" style={{ color: c }}>{label}</Text>
    </Pressable>
  );
};


/** First working weight from the most recent workout with this exercise, so nobody restarts from a guess. */
const lastWeight = (sessions: WorkoutSession[], id: string): number | undefined => {
  for (const s of sessions) {
    const w = s.exercises.find((e) => e.exerciseId === id)?.sets.find((x) => x.completed && x.type !== 'warmup');
    if (w) return w.weightKg;
  }
  return undefined;
};

/** The tick on the finish screen: one quick spring, or still when the phone asks for less motion. */
const DoneMark: React.FC = () => {
  const t = useTheme();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => (still ? v.setValue(1) : Animated.spring(v, { toValue: 1, speed: 10, bounciness: 14, useNativeDriver: true }).start()));
  }, [v]);
  return (
    <Animated.View accessible accessibilityLabel="Workout complete" style={{ width: 52, height: 52, borderRadius: 26, marginBottom: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent, transform: [{ scale: v }] }}>
      <Icon name="checkmark" size={28} color={t.onAccent} />
    </Animated.View>
  );
};

interface SavedOffline { clientId: string; title: string; durationSec: number; sets: number; reps: number; volumeKg: number; session: WorkoutSession }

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
          return {
            key: newKey(),
            restSec: plannedRest(user?.profile.workoutPrefs, pe.restSec) ?? 90,
            supersetGroup: pe.supersetGroup,
            exerciseId: pe.exerciseId,
            exerciseName: pe.exerciseName,
            muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
            sets: makeSets(openingSets(pe, lastWeight(sessions, pe.exerciseId), cat?.equipment)),
          };
        })),
  );
  /** The set that cannot be ticked yet, and what it is missing. */
  const [needs, setNeeds] = useState<{ key: string; set: number; field: 'reps' | 'weight'; message: string } | null>(null);
  /** How much − and + change the weight, when the person picked another step than the usual one. */
  const [steps, setSteps] = useState<Record<string, number>>({});
  const [stepSheet, setStepSheet] = useState(false);
  const spareSets = useRef<Record<string, DraftSet[]>>({});
  const [typeSheet, setTypeSheet] = useState<number | null>(null);
  const [detailsOpen, setDetailsOpen] = useState<string[]>(restored?.detailsOpen ?? []);
  const [plateFor, setPlateFor] = useState<number | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  // The text stays while the sheet slides away.
  const [below, setBelow] = useState({ open: false, title: 'Finish workout?', body: '' });
  const [rewards, setRewards] = useState<RewardSummary | null>(null);
  const [heartbeat, setHeartbeat] = useState(0);
  const [restSheet, setRestSheet] = useState(false);
  const [noteOpen, setNoteOpen] = useState<string[]>([]);
  const [restDone, setRestDone] = useState(false);
  const [results, setResults] = useState<WorkoutSummary | null>(null);
  const [resultsError, setResultsError] = useState(false);
  const [resultsTick, setResultsTick] = useState(0);
  const restPrefs = useRef<Record<string, number>>({});
  const restTouched = useRef(new Set<string>());
  const nextLabel = useRef('');
  const startedAt = useRef(restored?.startedAt ?? Date.now());
  const clientIdRef = useRef<string | undefined>(restored?.clientId);
  const writer = useMemo(() => createDraftWriter(), []);
  useEffect(() => () => { if (clientIdRef.current) onFinishScreen.delete(clientIdRef.current); }, []);
  // A workout finished offline: what it earned arrives when it syncs while this screen is still open.
  const offlineId = offline?.clientId;
  useEffect(() => {
    if (!offlineId) return;
    return syncRunner.onSynced(({ clientId, result }) => { if (clientId === offlineId) setRewards((result as SavedWorkoutResult)?.rewards ?? null); });
  }, [offlineId]);

  useEffect(() => {
    setActivePlan(plan);
    return () => setActivePlan(null);
  }, [plan, setActivePlan]);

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
      setRestDone(true);
    }
    prevRest.current = restLeft;
  }, [restLeft, finished]);

  useEffect(() => {
    if (!restDone) return;
    const id = setTimeout(() => setRestDone(false), 8000);
    return () => clearTimeout(id);
  }, [restDone]);
  // Locked phone or another app: the end of the rest arrives as a local notification (only if notifications are allowed).
  useEffect(() => {
    void scheduleRestNotice(finished ? null : rest.endsAt, nextLabel.current);
  }, [rest.endsAt, finished]);
  useEffect(() => () => { void scheduleRestNotice(null); }, []);

  // The person's own rest per exercise wins over the plan's.
  useEffect(() => {
    if (!userId) return;
    let live = true;
    api<{ rest?: Record<string, number> }>('/api/exercises/prefs')
      .then((p) => {
        if (!live || !p.rest) return;
        restPrefs.current = p.rest;
        setLogged((prev) => prev.map((e) => (restTouched.current.has(e.exerciseId) ? e : { ...e, restSec: restFor(p.rest, e.exerciseId, e.restSec) })));
      })
      .catch(() => {}); // offline: the plan's rest is used
    return () => { live = false; };
  }, [userId]);

  // Finish screen: compare with last time. A workout still waiting to sync is compared on this phone.
  const doneSession = summary ?? offline?.session ?? null;
  useEffect(() => {
    if (!doneSession) return;
    setResultsError(false);
    if (doneSession.id.startsWith('local-')) {
      const byId = new Map(exercises.map((e) => [e.id, e]));
      setResults(localizeResponse('/api/workouts/local/summary', buildWorkoutSummary({
        session: doneSession, history: sessions, weeklyTarget: user?.profile.daysPerWeek ?? 3,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        resolveMuscles: (id, hint) => resolveExerciseMuscles(byId.get(id) ?? { id, muscleGroup: hint.muscleGroup, secondaryMuscles: [] }),
      })));
      return;
    }
    let live = true;
    api<{ summary: WorkoutSummary }>(`/api/workouts/${encodeURIComponent(doneSession.id)}/summary`)
      .then((x) => { if (live) setResults(x.summary); })
      .catch(() => { if (live) setResultsError(true); });
    return () => { live = false; };
  }, [doneSession?.id, resultsTick]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const [lastNotes, setLastNotes] = useState<Record<string, string>>({});
  const askedPrev = useRef(new Set<string>());
  const idsKey = useMemo(() => Array.from(new Set(logged.map((e) => e.exerciseId))).join(','), [logged]);
  useEffect(() => {
    if (!userId) return;
    const want = idsKey.split(',').filter((id) => id && !askedPrev.current.has(id)).slice(0, 40);
    if (!want.length) return;
    want.forEach((id) => askedPrev.current.add(id));
    api<{ previous: Record<string, { sets: Array<{ weightKg: number; reps: number }>; note?: string } | null> }>(
      `/api/workouts/previous?exerciseIds=${encodeURIComponent(want.join(','))}`,
    )
      .then((res) => {
        setLastNotes((m) => ({ ...m, ...Object.fromEntries(want.flatMap((id) => (res.previous?.[id]?.note ? [[id, res.previous[id]!.note as string]] : []))) }));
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
  const patchSet = (si: number, p: Partial<DraftSet>) => {
    setNeeds(null);
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, ...p } : s)) }));
  };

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
    const gap = was ? null : missingInSet(cur.sets[si]);
    if (gap) {
      setNeeds({ key: cur.key, set: si, ...gap });
      AccessibilityInfo.announceForAccessibility(`Set ${si + 1}: ${gap.message}`);
      return;
    }
    if (!was) {
      const ar = actualRestSince(lastSetDoneAt, n);
      patchSet(si, { completed: true, ...(ar !== undefined ? { actualRestSec: ar } : {}) });
      setLastSetDoneAt(n);
      setRestDone(false);
      success();
      const groups = logged.map((e) => e.supersetGroup);
      // In a superset the rest starts only after the last exercise of the round, and the next exercise opens by itself.
      setRest(autoRest && shouldStartRest(groups, exIndex) ? startRest(cur.restSec || 90, n) : NO_REST);
      const open = logged.map((e, i) => e.sets.some((x, k) => !x.completed && !(i === exIndex && k === si)));
      const to = nextInSuperset(groups, open, exIndex);
      if (to !== null) setExIndex(to);
    } else {
      patchSet(si, { completed: false });
    }
    setNow(n);
  };
  const autoRest = user?.profile.workoutPrefs?.autoRest !== false;
  const changeRest = (sec: number) => {
    const { exerciseId: id, exerciseName } = cur;
    restTouched.current.add(id);
    restPrefs.current = { ...restPrefs.current, [id]: sec };
    setLogged((prev) => prev.map((e) => (e.exerciseId === id ? { ...e, restSec: sec } : e)));
    setRestSheet(false);
    api(`/api/exercises/${encodeURIComponent(id)}/rest`, { method: 'PUT', body: { restSec: sec } })
      .then(() => notify(`Rest for ${exerciseName} is now ${clock(sec)}. Remembered for next time.`, 'success'))
      .catch(() => notify('Rest changed for this workout. It could not be saved for next time (offline?).', 'info'));
  };
  const plannedNow = plan.exercises.find((e) => e.exerciseId === cur?.exerciseId);
  const guide = guideFor(plannedNow ?? { reps: '' }, catalog?.recommendedReps), timed = isTimed(guide);
  const step = (cur && steps[cur.key]) || stepW(catalog?.equipment);
  /** One press of a quick button. An empty box starts from the set above, then from last time, then from the plan. */
  const nudge = (si: number, field: 'weight' | 'reps', dir: 1 | -1) => {
    tap();
    const s = cur.sets[si], above = cur.sets.slice(0, si).reverse(), last = prevSets[Math.min(si, prevSets.length - 1)];
    if (field === 'reps') return patchSet(si, { reps: stepEntry(s.reps, dir, { step: 1, min: 1, max: MAX_REPS, from: above.find((x) => x.reps)?.reps ?? last?.reps ?? (Number.parseInt(guideText(guide), 10) || undefined) }) });
    const from = above.find((x) => x.weightKg)?.weightKg || last?.weightKg || startWeightKg(catalog?.equipment);
    const next = stepEntry(s.weightKg === undefined ? undefined : toW(s.weightKg), dir, { step, max: maxW(MAX_WEIGHT_KG), floor: 0, from: from ? toW(from) : undefined });
    patchSet(si, { weightKg: next === undefined ? undefined : fromW(next) });
  };
  const copyDown = (si: number) =>
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i > si && !s.completed && typeOf(s) !== 'warmup' ? { ...s, reps: e.sets[si].reps, weightKg: e.sets[si].weightKg } : s)) }));
  const removeSet = (si: number) => {
    delete spareSets.current[cur.key];
    patchCur((e) => ({ ...e, sets: e.sets.filter((_, i) => i !== si).map((x, i) => ({ ...x, setNumber: i + 1 })) }));
  };
  const togglePause = () => {
    const n = Date.now();
    if (paused) { setTimer((x) => resumeTimer(x, n)); setRest((r) => resumeRest(r, n)); }
    else { setTimer((x) => pauseTimer(x, n)); setRest((r) => pauseRest(r, n)); }
    setNow(n);
  };
  /** Sets that are taken away come back with their values when the higher number is chosen again. */
  const setCount = (n: number) => {
    const { key, sets } = cur, spare = [...sets, ...(spareSets.current[key] ?? []).slice(sets.length)];
    spareSets.current[key] = spare;
    const rows = resizeRows(sets, n, (last): DraftSet => ({ setNumber: 0, type: 'normal', reps: last?.reps, weightKg: last?.weightKg, completed: false }), spare);
    patchCur((e) => ({ ...e, sets: rows.map((x, i) => ({ ...x, setNumber: i + 1 })) }));
  };
  const prefill = (si: number, p: { weightKg: number; reps: number }) => {
    tap();
    patchSet(si, { weightKg: p.weightKg, reps: p.reps });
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
    delete spareSets.current[cur.key];
    setNeeds(null);
    patchCur((e) => ({
      ...e,
      exerciseId: alt.id,
      exerciseName: alt.name,
      muscleGroup: alt.muscleGroup,
      note: undefined,
      restSec: restFor(restPrefs.current, alt.id, e.restSec),
      // The same number of sets, started again for the new movement: a weight from another exercise says nothing about this one.
      sets: makeSets(openingSets({ sets: e.sets.length, reps: alt.recommendedReps }, lastWeight(sessions, alt.id), alt.equipment)),
    }));
    setSwapOpen(false);
    notify(`Swapped to ${alt.name}.`, 'success');
  };
  const addExercise = (ex: Exercise) => {
    setLogged((prev) => [...prev, {
      key: newKey(),
      restSec: restFor(restPrefs.current, ex.id, plannedRest(user?.profile.workoutPrefs, ex.recommendedRestSec)),
      exerciseId: ex.id,
      exerciseName: ex.name,
      muscleGroup: ex.muscleGroup,
      sets: makeSets(openingSets({ sets: ex.recommendedSets || 3, reps: ex.recommendedReps }, lastWeight(sessions, ex.id), ex.equipment)),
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
  };

  const alternatives = useMemo(() => {
    if (!swapOpen || !catalog) return [];
    const owned = user?.profile.availableEquipment?.length ? userEquipmentTags(user.profile.availableEquipment) : undefined;
    return findAlternatives(catalog, exercises, { owned, canDo: homeCheck(plan, user?.profile), limit: 8 });
  }, [swapOpen, catalog, exercises, plan, user?.profile]);
  const addResults = useMemo(
    () => (addOpen ? filterExercises(exercises, { ...DEFAULT_FILTERS, query }).slice(0, 40) : []),
    [addOpen, exercises, query],
  );

  const finish = async (evenIfShort = false) => {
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
      // A number that was cleared after the set was ticked, or a tempo that is not one: open the place where it can be put right.
      const at = logged[errors[0].exerciseIndex], gap = missingInSet(at.sets[errors[0].setIndex] ?? {});
      if (gap) setNeeds({ key: at.key, set: errors[0].setIndex, ...gap });
      else setDetailsOpen((o) => (o.includes(at.key) ? o : [...o, at.key]));
      return;
    }
    // Said while there is still time to do something about it, not only afterwards.
    const warning = evenIfShort ? null : minimumWarning({ durationSec, totalSets: calculateSessionMetrics(logged as WorkoutSession['exercises']).totalSets });
    if (warning) { setBelow({ open: true, ...warning }); return; }
    setSubmitting(true);
    if (latest.current) await saveDraft({ ...latest.current, clientId });
    submittingNow.add(clientId);
    onFinishScreen.add(clientId);
    try {
      // The shared runner stores the workout first, then tries once; a repeat of the same clientId can never duplicate it.
      const out = await syncRunner.submit(body as Record<string, unknown> & { clientId: string }, plan.title);
      if (out.status === 'synced') {
        const res = out.result as SavedWorkoutResult;
        writer.close();
        await clearDraft(userId);
        setSessions((prev) => (prev.some((s) => s.id === res.session.id) ? prev : [res.session, ...prev]));
        setPersonalRecords(res.personalRecords);
        setRewards(res.rewards ?? null);
        setSummary(res.session);
        success();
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
        const done = logged.filter((e) => e.sets.some((x) => x.completed)).map(({ key: _k, restSec: _r, ...e }) => e) as WorkoutSession['exercises'];
        setOffline({
          clientId, title: plan.title, durationSec, sets: ls.sets, reps: ls.reps, volumeKg: ls.volumeKg,
          session: { id: `local-${clientId}`, userId, planId: plan.id, title: plan.title, durationSec, ...calculateSessionMetrics(done), exercises: done, notes, newPRs: [], completedAt: new Date(finishedAt).toISOString() },
        });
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
          {stillQueued?.status === 'rejected' ? null : <RewardPanel rewards={rewards} missed={missedMinimums(offline.session)} waiting={!synced} />}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['Duration', clock(offline.durationSec)],
              ['Sets Done', String(offline.sets)],
              ['Total Reps', String(offline.reps)],
              ['Volume', vol(offline.volumeKg)],
            ] as const).map(([l, v]) => (
              <View key={l} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12 }}>
                <Text v="small" tone="muted">{l}</Text>
                <Text v="heading" style={{ fontFamily: fonts.mono }}>{v}</Text>
              </View>
            ))}
          </View>
          <WorkoutResults summary={results} error={resultsError} onRetry={() => setResultsTick((x) => x + 1)} />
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
            <DoneMark />
            <Text v="display">{summary.title}</Text>
            <Text v="small" tone="muted">{summary.exercises.length} {summary.exercises.length === 1 ? 'exercise' : 'exercises'} done and saved.</Text>
          </View>
          <RewardPanel rewards={rewards} sessionId={summary.id} missed={missedMinimums(summary)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {([
              ['Duration', clock(summary.durationSec)],
              ['Sets Done', String(summary.totalSets)],
              ['Total Reps', String(summary.totalReps)],
              ['Volume', vol(summary.totalVolumeKg)],
            ] as const).map(([l, v]) => (
              <View key={l} style={{ width: '48%', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12 }}>
                <Text v="small" tone="muted">{l}</Text>
                <Text v="heading" style={{ fontFamily: fonts.mono }}>{v}</Text>
              </View>
            ))}
          </View>
          {summary.newPRs.length > 0 ? (
            <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.accent, padding: 14, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="trophy" color={t.accentText} size={18} />
                <Text v="caption" tone="accent">{recordsTitle(summary.newPRs)}</Text>
              </View>
              {summary.newPRs.map((pr) => (
                <View key={pr.exerciseId} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1 }}>{pr.exerciseName}</Text>
                  <Text v="small" style={{ fontFamily: fonts.mono }}>{wt(pr.weightKg)} × {pr.reps} ({wt(pr.estimated1RM)} 1RM)</Text>
                </View>
              ))}
            </View>
          ) : null}
          <WorkoutResults summary={results} error={resultsError} onRetry={() => setResultsTick((x) => x + 1)} />
          {summary.notes ? <Text v="small" tone="muted"><Text v="small" style={{ fontFamily: fonts.bodyBold }}>Notes: </Text>{summary.notes}</Text> : null}
          {summary.id.startsWith('local-') ? null : <FeedbackCard sessionId={summary.id} />}
          {summary.id.startsWith('local-') ? null : <ShareWorkout sessionId={summary.id} />}
          <PushPrompt />
          <Button title="See progress" onPress={() => { setActivePlan(null); router.replace('/progress'); }} />
          <Button title="Done" variant="secondary" onPress={exit} />
        </Card>
      </Screen>
    );
  }

  const nowSet = currentSetIndex(cur.sets);
  const lastNote = lastNotes[cur.exerciseId];
  const showNote = noteOpen.includes(cur.key) || !!cur.note;
  nextLabel.current = nowSet >= 0
    ? `Set ${nowSet + 1}: ${[setText(cur.sets[nowSet]), cur.exerciseName].filter(Boolean).join(', ')}`
    : next ? `Next: ${next.exerciseName}` : 'That was the last set';

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
      contentStyle={{ gap: 14, paddingBottom: 24 }}
      footer={
        <View style={{ padding: 12, gap: 10 }}>
          {restLeft > 0 || restDone ? (
            <RestTimer
              remaining={restLeft}
              total={rest.totalSec ?? cur.restSec}
              paused={rest.frozenMs !== null}
              finished={restLeft === 0}
              next={nextLabel.current}
              onAdd={(sec) => { const n = Date.now(); setNow(n); setRest((x) => addRest(x, sec, n)); }}
              onTogglePause={() => { const n = Date.now(); setNow(n); if (paused) togglePause(); else setRest((x) => (x.frozenMs !== null ? resumeRest(x, n) : pauseRest(x, n))); }}
              onSkip={() => { setRestDone(false); setRest(NO_REST); }}
              onNoticeAllowed={() => void scheduleRestNotice(rest.endsAt, nextLabel.current)}
            />
          ) : null}
          <Button title={submitting ? 'Saving...' : 'Finish Workout'} icon="checkmark" loading={submitting} onPress={() => void finish()} />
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

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text v="small" tone="muted" style={{ flex: 1 }}>Exercise {exIndex + 1} of {logged.length} · {cur.muscleGroup}</Text>
          <IconButton name="chevron-back" label="Previous exercise" onPress={() => exIndex > 0 && setExIndex(exIndex - 1)} color={exIndex === 0 ? t.muted : undefined} style={{ width: 44, height: 44 }} />
          <IconButton name="chevron-forward" label="Next exercise" onPress={() => exIndex < logged.length - 1 && setExIndex(exIndex + 1)} color={exIndex >= logged.length - 1 ? t.muted : undefined} style={{ width: 44, height: 44 }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {/* The moving figure is further down, below the sets. */}
          {catalog ? <FigureThumb exercise={catalog} size={64} /> : null}
          <View style={{ flex: 1 }}>
            <Text v="title">{cur.exerciseName}</Text>
            {plannedNow ? <Text v="small" tone="muted">Plan: {setsLine(plannedNow)}{weightsLine(plannedNow) ? ` at ${weightsLine(plannedNow)}` : ''}.{plannedNow.notes ? ` ${plannedNow.notes}` : ''}</Text> : null}
          </View>
        </View>

        {gi.g !== undefined ? (
          <View style={{ borderCurve: 'continuous', borderRadius: 10, borderWidth: 1, borderColor: t.accent, padding: 10, gap: 2 }}>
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

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
          <ToolButton icon="timer-outline" label={`Rest ${clock(cur.restSec || 90)}`} onPress={() => setRestSheet(true)} />
          {!autoRest && restLeftSec(rest, now) === 0 ? <ToolButton icon="play" label="Start rest" onPress={() => { const at = Date.now(); setRestDone(false); setRest(startRest(cur.restSec || 90, at)); setNow(at); }} /> : null}
          <ToolButton icon="document-text-outline" label="Note" onPress={() => setNoteOpen((o) => (o.includes(cur.key) ? o.filter((x) => x !== cur.key) : [...o, cur.key]))} />
          <ToolButton icon="swap-horizontal" label="Swap exercise" onPress={() => setSwapOpen(true)} />
          {exIndex > 0 ? (
            <ToolButton
              icon="link"
              label={cur.supersetGroup !== undefined && cur.supersetGroup === logged[exIndex - 1].supersetGroup ? 'Unlink superset' : 'Superset with previous'}
              onPress={toggleLink}
            />
          ) : null}
          <ToolButton
            icon="options-outline"
            label={detailsOpen.includes(cur.key) ? 'Hide details' : 'Set details'}
            onPress={() => setDetailsOpen((o) => (o.includes(cur.key) ? o.filter((k) => k !== cur.key) : [...o, cur.key]))}
          />
          <ToolButton icon="trash-outline" label="Remove" danger onPress={() => setConfirmRemove(true)} />
        </ScrollView>

        {lastNote ? <Text v="small" tone="muted"><Text v="small" style={{ fontFamily: fonts.bodyBold }}>Your note last time: </Text>{lastNote}</Text> : null}
        {showNote ? (
          <Field multiline value={cur.note ?? ''} maxLength={MAX_EXERCISE_NOTE} onChangeText={(v) => patchCur((e) => ({ ...e, note: v || undefined }))} accessibilityLabel={`Note for ${cur.exerciseName}`} placeholder="Seat height, grip, how it felt. You will see this next time." style={{ minHeight: 60 }} />
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
          <Text v="caption" tone="muted" style={{ width: 44 }}>Set</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>Weight ({wUnit()})</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>{timed ? 'Seconds' : 'Reps'}</Text>
          <Text v="caption" tone="muted" style={{ width: 44, textAlign: 'right' }}>Done</Text>
        </View>
        {cur.sets.map((s, si) => {
          const st = typeOf(s);
          const meta = SET_TYPES.find((x) => x.value === st)!;
          const warm = st === 'warmup';
          const workIdx = cur.sets.slice(0, si).filter((x) => typeOf(x) !== 'warmup').length;
          const label = meta.short || String(workIdx + 1);
          const prev = warm ? undefined : prevSets[workIdx];
          const need = needs?.key === cur.key && needs.set === si ? needs : null;
          const canCopy = si === nowSet && (s.reps !== undefined || s.weightKg !== undefined) && cur.sets.some((x, j) => j > si && !x.completed && typeOf(x) !== 'warmup' && (x.reps !== s.reps || x.weightKg !== s.weightKg));
          const quick = si === nowSet ? (
            <View style={{ flex: prev ? undefined : 1, flexDirection: 'row', flexWrap: 'wrap' }}>
              <LinkButton icon="options-outline" label={`Step ${step} ${wUnit()}`} a11y={`The − and + buttons change the weight by ${step} ${wUnit()}. Change`} onPress={() => setStepSheet(true)} />
              {canCopy ? <LinkButton icon="copy-outline" label="Copy down" a11y="Copy down: use these numbers for the sets below" onPress={() => copyDown(si)} /> : null}
            </View>
          ) : null;
          return (
            <View key={`${cur.key}-${cur.exerciseId}-${si}`} style={{ gap: 2 }}>
              <View
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderCurve: 'continuous', borderRadius: 12, borderWidth: 1,
                  borderStyle: warm ? 'dashed' : 'solid',
                  borderColor: s.completed || si === nowSet ? t.accent : t.border, backgroundColor: s.completed ? 'rgba(183,243,107,0.10)' : 'transparent',
                  opacity: warm && !s.completed ? 0.85 : 1,
                }}
              >
                <Pressable
                  onPress={() => { tap(); setTypeSheet(si); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Set ${si + 1}, ${meta.label}. Change type or remove`}
                  style={{ width: 44, height: 44, borderCurve: 'continuous', borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: st === 'normal' ? t.border : t.accent }}
                >
                  <Text v="bodyStrong" style={{ fontFamily: fonts.mono, color: st === 'normal' ? t.text : t.accentText }}>{label}</Text>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <NumEntry value={s.weightKg} onCommit={(weightKg) => patchSet(si, { weightKg })} max={maxW(MAX_WEIGHT_KG)} show={toW} store={fromW} placeholder={wUnit()} invalid={need?.field === 'weight'} label={`Set ${si + 1} weight in ${wUnit()}`} />
                </View>
                <View style={{ flex: 1 }}>
                  <NumEntry value={s.reps} onCommit={(reps) => patchSet(si, { reps })} max={MAX_REPS} integer placeholder={guideText(guide)} invalid={need?.field === 'reps'} label={`Set ${si + 1} repetitions`} />
                </View>
                <Pressable
                  onPress={() => toggle(si)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: s.completed }}
                  accessibilityLabel={`Mark set ${si + 1} ${s.completed ? 'incomplete' : 'complete'}`}
                  style={({ pressed }) => ({ width: 48, height: 48, borderCurve: 'continuous', borderRadius: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1, backgroundColor: s.completed ? t.accent : 'transparent', borderWidth: s.completed ? 0 : 1, borderColor: t.border })}
                >
                  <Icon name="checkmark" color={s.completed ? t.onAccent : t.muted} />
                </Pressable>
              </View>
              {need ? (
                <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 8 }}>
                  <Text v="small" tone="danger" style={{ flex: 1 }}>{need.message.charAt(0).toUpperCase() + need.message.slice(1)}</Text>
                  {need.field === 'weight' ? <LinkButton icon="remove-circle-outline" label="No weight (0)" onPress={() => patchSet(si, { weightKg: 0 })} /> : null}
                </View>
              ) : null}
              {si === nowSet ? (
                <View style={{ flexDirection: 'row', gap: 8, paddingTop: 6 }}>
                  {([
                    [`− ${step} ${wUnit()}`, 'weight', -1, `${step} ${wUnit() === 'lb' ? 'pounds' : 'kilograms'} less`],
                    [`+ ${step} ${wUnit()}`, 'weight', 1, `${step} ${wUnit() === 'lb' ? 'pounds' : 'kilograms'} more`],
                    [timed ? '− 1 s' : '− 1 rep', 'reps', -1, timed ? 'One second less' : 'One rep less'],
                    [timed ? '+ 1 s' : '+ 1 rep', 'reps', 1, timed ? 'One second more' : 'One rep more'],
                  ] as Array<[string, 'weight' | 'reps', 1 | -1, string]>).map(([label, field, dir, a11y]) => (
                    <Pressable key={a11y} onPress={() => nudge(si, field, dir)} accessibilityRole="button" accessibilityLabel={a11y} style={({ pressed }) => ({ flex: 1, height: 44, borderCurve: 'continuous', borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
                      <Text v="small" style={{ fontFamily: fonts.mono, fontSize: 12.5 }}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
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
                    accessibilityLabel={`Last time ${wt(prev.weightKg)} for ${prev.reps} reps. Tap to copy`}
                    style={{ flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
                  >
                    <Text v="small" tone="muted">
                      Last: <Text v="small" tone="accent" style={{ fontFamily: fonts.mono }}>{wt(prev.weightKg)} × {prev.reps}</Text>  · tap to copy
                    </Text>
                  </Pressable>
                ) : quick ?? <View style={{ flex: 1 }} />}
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
              {prev ? quick : null}
              {detailsOpen.includes(cur.key) ? (
                <View style={{ paddingHorizontal: 4, paddingBottom: 6, gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text v="caption" tone="soft">RPE (1–10)</Text>
                      <NumEntry value={s.rpe} onCommit={(rpe) => patchSet(si, { rpe })} min={1} max={10} placeholder="–" label={`Set ${si + 1} RPE`} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text v="caption" tone="soft">RIR (0–10)</Text>
                      <NumEntry value={s.rir} onCommit={(rir) => patchSet(si, { rir })} max={10} integer placeholder="–" label={`Set ${si + 1} reps in reserve`} />
                    </View>
                    <View style={{ flex: 1.2 }}>
                      <Field
                        label="Tempo"
                        value={s.tempo ?? ''}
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
        <View style={{ gap: 6 }}>
          <Text v="caption" tone="muted">Number of sets</Text>
          <SetCount name={cur.exerciseName} value={cur.sets.length} min={Math.max(1, cur.sets.map((x) => x.completed).lastIndexOf(true) + 1)} onChange={setCount} />
        </View>
      </Card>

      {catalog ? <ExerciseFigure exercise={catalog} maxHeight={240} autoPlay={!paused} /> : null}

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
              style={{ minHeight: 56, borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: active ? t.accent : t.border, padding: 12, justifyContent: 'center' }}
            >
              <Text v="bodyStrong">{o.label}{active ? '  ✓' : ''}</Text>
              <Text v="small" tone="muted">{o.hint}</Text>
            </Pressable>
          );
        })}
        {typeSheet !== null && cur.sets.length > 1 ? <Button title="Remove this set" icon="trash-outline" variant="danger" onPress={() => { const si = typeSheet; setTypeSheet(null); removeSet(si); }} /> : null}
      </Sheet>

      <Sheet visible={restSheet} onClose={() => setRestSheet(false)} title="Rest between sets">
        <Text v="small" tone="muted">For {cur.exerciseName}. Remembered the next time you do it.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REST_CHOICES.map((sec) => {
            const on = (cur.restSec || 90) === sec;
            return (
              <Pressable key={sec} onPress={() => { tap(); changeRest(sec); }} accessibilityRole="radio" accessibilityState={{ selected: on }} style={({ pressed }) => ({ width: '31%', flexGrow: 1, height: 52, borderCurve: 'continuous', borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : t.surfaceAlt, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
                <Text v="bodyStrong" style={{ fontFamily: fonts.mono, color: on ? t.onAccent : t.text }}>{clock(sec)}</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      <PlateSheet
        visible={plateFor !== null}
        onClose={() => setPlateFor(null)}
        weightKg={plateFor !== null ? cur.sets[plateFor]?.weightKg : undefined}
        onUse={(kg) => { if (plateFor !== null) patchSet(plateFor, { weightKg: kg }); }}
      />

      <Sheet visible={stepSheet} onClose={() => setStepSheet(false)} title="Weight step">
        <Text v="small" tone="muted">How much − and + change the weight of {cur.exerciseName}.</Text>
        {[...new Set([...weightSteps(), step])].sort((a, b) => a - b).map((n) => (
          <ListRow key={n} icon={n === step ? 'checkmark-circle' : 'barbell-outline'} title={`${n} ${wUnit()}`} onPress={() => { setSteps((m) => ({ ...m, [cur.key]: n })); setStepSheet(false); }} />
        ))}
      </Sheet>

      <Sheet visible={swapOpen} onClose={() => setSwapOpen(false)} title={`Swap ${cur.exerciseName}`}>
        <Text v="small" tone="muted">Alternatives that train the same muscles{user?.profile.availableEquipment?.length ? ', ranked by the equipment you own' : ''}. Sets reset to not done.</Text>
        {alternatives.length === 0 ? (
          <Text tone="muted">No alternatives found for this exercise.</Text>
        ) : (
          alternatives.map((a) => (
            <ListRow key={a.exercise.id} left={<FigureThumb exercise={a.exercise} />} title={a.exercise.name} subtitle={`${a.reason} · ${a.exercise.equipment}`} onPress={() => swapTo(a.exercise)} />
          ))
        )}
      </Sheet>

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add exercise">
        <Field placeholder="Search exercises, muscles or equipment" value={query} onChangeText={setQuery} autoCorrect={false} accessibilityLabel="Search exercises" />
        {addResults.length === 0 ? (
          <Text tone="muted">No exercises match your search.</Text>
        ) : (
          addResults.map((e) => <ListRow key={e.id} left={<FigureThumb exercise={e} />} title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}`} onPress={() => addExercise(e)} />)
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

      <ConfirmSheet visible={below.open} title={below.title} body={below.body} confirmLabel="Finish now" cancelLabel="Keep going" onConfirm={() => { setBelow((b) => ({ ...b, open: false })); void finish(true); }} onClose={() => setBelow((b) => ({ ...b, open: false }))} />
      <Sheet visible={confirmExit} onClose={() => setConfirmExit(false)} title="Leave this workout?">
        <Text tone="soft">Save it to carry on later (it stays on this device), or discard the sets you logged.</Text>
        <Button title="Save for later" icon="bookmark-outline" onPress={() => void saveForLater()} />
        <Button title="Keep training" variant="secondary" onPress={() => setConfirmExit(false)} />
        <Button title="Discard workout" variant="danger" onPress={() => void discard()} />
      </Sheet>
    </Screen>
  );
}
