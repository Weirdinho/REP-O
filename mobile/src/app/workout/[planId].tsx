import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { findAlternatives } from '@shared/utils/alternatives';
import { DEFAULT_FILTERS, filterExercises, userEquipmentTags } from '@shared/utils/exerciseFilters';
import type { Exercise, LoggedExercise, LoggedSet, PersonalRecord, SetType, WorkoutPlan, WorkoutSession } from '@shared/types/repwise';
import { StickFigure } from '@/components/StickFigure';
import {
  Button, Card, ConfirmSheet, EmptyState, Field, Header, Icon, IconButton, ListRow, ProgressBar, Screen, Sheet, Text, success, tap,
} from '@/components/ui';

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const num = (v: string) => Math.max(0, Number(v.replace(',', '.')) || 0);

type Item = LoggedExercise & { key: string; restSec: number };
const SET_TYPES: Array<{ value: SetType; label: string; short: string; hint: string }> = [
  { value: 'normal', label: 'Normal', short: '', hint: 'A regular working set. Counts toward volume and PRs.' },
  { value: 'warmup', label: 'Warm-up', short: 'W', hint: 'Not counted toward volume, set totals or personal records.' },
  { value: 'drop', label: 'Drop set', short: 'D', hint: 'Reduced weight straight after a working set. Counts toward volume.' },
  { value: 'failure', label: 'Failure', short: 'F', hint: 'Taken to technical failure. Counts toward volume.' },
];
const typeOf = (s: LoggedSet): SetType => s.type ?? 'normal';
let keySeq = 0;
const newKey = () => `ex${++keySeq}`;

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
  const { plans, featuredPlan, activePlan } = useApp();
  const plan =
    plans.find((p) => p.id === planId) ??
    (featuredPlan?.id === planId ? featuredPlan : null) ??
    (activePlan?.id === planId ? activePlan : null);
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
  return <ActiveWorkout plan={plan} />;
}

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

function ActiveWorkout({ plan }: { plan: WorkoutPlan }) {
  useKeepAwake();
  const t = useTheme();
  const { exercises, user, sessions, setActivePlan, setSessions, setPersonalRecords, refreshUserData, notify } = useApp();

  const [exIndex, setExIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [rest, setRest] = useState(0);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<WorkoutSession | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [logged, setLogged] = useState<Item[]>(() =>
    normalizeGroups(plan.exercises.map((pe) => {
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
        sets: Array.from({ length: pe.sets }, (_, i) => ({ setNumber: i + 1, type: 'normal' as SetType, reps, weightKg: weight, completed: false })),
      };
    })),
  );
  const [rev, setRev] = useState(0); // bumps input keys when values are changed programmatically
  const [typeSheet, setTypeSheet] = useState<number | null>(null);
  const [rpeOpen, setRpeOpen] = useState<string[]>([]);
  const [swapOpen, setSwapOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setActivePlan(plan);
    return () => setActivePlan(null);
  }, [plan, setActivePlan]);

  const live = !paused && !summary;
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [live]);

  const restActive = live && rest > 0;
  useEffect(() => {
    if (!restActive) return;
    const id = setInterval(() => setRest((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [restActive]);

  const prevRest = useRef(0);
  useEffect(() => {
    if (prevRest.current > 0 && rest === 0 && !summary) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
    prevRest.current = rest;
  }, [rest, summary]);

  const exit = useCallback(() => {
    setActivePlan(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [setActivePlan]);

  // Android hardware back asks before abandoning a session in progress.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (summary) {
        exit();
      } else {
        setConfirmExit(true);
      }
      return true;
    });
    return () => sub.remove();
  }, [summary, exit]);

  const cur = logged[exIndex];
  const catalog = exercises.find((e) => e.id === cur?.exerciseId);
  const next = logged[exIndex + 1];
  const counted = (s: LoggedSet) => s.completed;
  const total = logged.reduce((a, e) => a + e.sets.length, 0);
  const done = logged.reduce((a, e) => a + e.sets.filter(counted).length, 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  // Previous: the user's most recent real session containing this exercise (sessions are newest first).
  const prevSets = useMemo(() => {
    if (!cur) return [] as LoggedSet[];
    for (const sess of sessions) {
      const ex = sess.exercises.find((e) => e.exerciseId === cur.exerciseId);
      const work = ex?.sets.filter((s) => s.completed && typeOf(s) !== 'warmup') ?? [];
      if (work.length) return work;
    }
    return [] as LoggedSet[];
  }, [sessions, cur?.exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchCur = (fn: (e: Item) => Item) =>
    setLogged((prev) => prev.map((e, i) => (i === exIndex ? fn(e) : e)));
  const patchSet = (si: number, p: Partial<LoggedSet>) =>
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, ...p } : s)) }));
  const setField = (si: number, field: 'reps' | 'weightKg', v: number) => patchSet(si, { [field]: v });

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
    patchSet(si, { completed: !was });
    if (!was) {
      success();
      // In a superset the rest starts only after the last exercise of the round.
      if (gi.g === undefined || exIndex === gi.last) setRest(logged[gi.last].restSec || 90);
    }
  };
  const addSet = () =>
    patchCur((e) => {
      const last = e.sets[e.sets.length - 1];
      return { ...e, sets: [...e.sets, { setNumber: e.sets.length + 1, type: 'normal', reps: last?.reps ?? 10, weightKg: last?.weightKg ?? 0, completed: false }] };
    });
  const prefill = (si: number, p: LoggedSet) => {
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
      sets: e.sets.map((s) => ({ ...s, completed: false, rpe: undefined, weightKg: bw ? 0 : s.weightKg })),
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
      sets: Array.from({ length: ex.recommendedSets }, (_, i) => ({
        setNumber: i + 1, type: 'normal' as SetType, reps: Number.parseInt(ex.recommendedReps, 10) || 10, weightKg: ex.equipment === 'Bodyweight' ? 0 : 20, completed: false,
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
    if (!logged.some((e) => e.sets.some((x) => x.completed && typeOf(x) !== 'warmup'))) {
      notify('Mark at least one working set as done (warm-ups don\'t count) before finishing.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ session: WorkoutSession; personalRecords: PersonalRecord[] }>('/api/workouts', {
        method: 'POST',
        body: {
          planId: plan.id,
          title: plan.title,
          durationSec: Math.max(60, elapsed),
          exercises: logged.map(({ key: _k, restSec: _r, ...e }) => ({
            ...e,
            sets: e.sets.map((st, i) => ({ ...st, setNumber: i + 1, type: typeOf(st), rpe: st.rpe && st.rpe >= 1 && st.rpe <= 10 ? st.rpe : undefined })),
          })),
          notes,
        },
      });
      setSessions((prev) => [res.session, ...prev]);
      setPersonalRecords(res.personalRecords);
      setSummary(res.session);
      success();
      notify('Workout session saved to history.', 'success');
      void refreshUserData();
    } catch (err) {
      notify(errorMessage(err, 'Failed to save workout.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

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
        <Button title={paused ? 'Resume' : 'Pause'} icon={paused ? 'play' : 'pause'} variant="secondary" small onPress={() => setPaused((p) => !p)} />
      </View>
      <ProgressBar value={pct / 100} />

      {rest > 0 ? (
        <View style={{ backgroundColor: '#151917', borderWidth: 1, borderColor: t.accent, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="timer-outline" color="#B7F36B" size={24} />
          <View style={{ flex: 1 }}>
            <Text v="small" style={{ color: '#929B94' }}>Rest Timer</Text>
            <Text v="title" style={{ color: '#B7F36B', fontFamily: fonts.mono }}>{clock(rest)}</Text>
          </View>
          <Button title="+15s" variant="secondary" small onPress={() => setRest((r) => r + 15)} />
          <Button title="Skip" icon="play-skip-forward" small onPress={() => setRest(0)} />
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
            icon="speedometer-outline"
            label={rpeOpen.includes(cur.key) ? 'Hide RPE' : 'Add RPE'}
            onPress={() => setRpeOpen((o) => (o.includes(cur.key) ? o.filter((k) => k !== cur.key) : [...o, cur.key]))}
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
              {prev ? (
                <Pressable
                  onPress={() => prefill(si, prev)}
                  accessibilityRole="button"
                  accessibilityLabel={`Previous ${prev.weightKg} kilograms for ${prev.reps} reps. Tap to use`}
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}
                >
                  <Text v="small" tone="muted">
                    Previous: <Text v="small" tone="accent" style={{ fontFamily: fonts.mono }}>{prev.weightKg} kg × {prev.reps}</Text>  · tap to use
                  </Text>
                </Pressable>
              ) : null}
              {rpeOpen.includes(cur.key) ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingBottom: 4 }}>
                  <Text v="caption" tone="muted" style={{ width: 120 }}>RPE (1–10, optional)</Text>
                  <View style={{ width: 90 }}>
                    <Field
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
          const active = typeSheet !== null && typeOf(cur.sets[typeSheet] ?? { type: 'normal' } as LoggedSet) === o.value;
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

      <ConfirmSheet
        visible={confirmExit}
        title="Leave this workout?"
        body="Your logged sets for this session will be lost."
        confirmLabel="Discard workout"
        destructive
        onConfirm={() => { setConfirmExit(false); exit(); }}
        onClose={() => setConfirmExit(false)}
      />
    </Screen>
  );
}
