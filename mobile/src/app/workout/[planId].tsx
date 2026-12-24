import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { calculateSessionMetrics } from '@shared/utils/fitnessMath';
import type { LoggedExercise, PersonalRecord, WorkoutPlan, WorkoutSession } from '@shared/types/repwise';
import { StickFigure } from '@/components/StickFigure';
import {
  Button, Card, ConfirmSheet, EmptyState, Field, Header, Icon, IconButton, ProgressBar, Screen, Text, success, tap,
} from '@/components/ui';

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
const num = (v: string) => Math.max(0, Number(v.replace(',', '.')) || 0);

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
  return <ActiveWorkout plan={plan} />;
}

function ActiveWorkout({ plan }: { plan: WorkoutPlan }) {
  useKeepAwake();
  const t = useTheme();
  const { exercises, setActivePlan, setSessions, setPersonalRecords, refreshUserData, notify } = useApp();

  const [exIndex, setExIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [rest, setRest] = useState(0);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState<WorkoutSession | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [logged, setLogged] = useState<LoggedExercise[]>(() =>
    plan.exercises.map((pe) => {
      const cat = exercises.find((e) => e.id === pe.exerciseId);
      const reps = Number.parseInt(pe.reps, 10) || 10;
      const weight = pe.suggestedWeightKg ?? (cat?.equipment === 'Bodyweight' ? 0 : 20);
      return {
        exerciseId: pe.exerciseId,
        exerciseName: pe.exerciseName,
        muscleGroup: cat?.muscleGroup ?? pe.targetMuscles[0] ?? 'Full Body',
        sets: Array.from({ length: pe.sets }, (_, i) => ({ setNumber: i + 1, reps, weightKg: weight, completed: false })),
      };
    }),
  );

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
  const total = logged.reduce((a, e) => a + e.sets.length, 0);
  const done = logged.reduce((a, e) => a + e.sets.filter((s) => s.completed).length, 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const patchCur = (fn: (e: LoggedExercise) => LoggedExercise) =>
    setLogged((prev) => prev.map((e, i) => (i === exIndex ? fn(e) : e)));
  const setField = (si: number, field: 'reps' | 'weightKg', v: number) =>
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, [field]: v } : s)) }));
  const toggle = (si: number) => {
    const was = cur.sets[si].completed;
    patchCur((e) => ({ ...e, sets: e.sets.map((s, i) => (i === si ? { ...s, completed: !s.completed } : s)) }));
    if (!was) {
      success();
      setRest(plan.exercises[exIndex]?.restSec ?? 90);
    }
  };
  const addSet = () =>
    patchCur((e) => {
      const last = e.sets[e.sets.length - 1];
      return { ...e, sets: [...e.sets, { setNumber: e.sets.length + 1, reps: last?.reps ?? 10, weightKg: last?.weightKg ?? 0, completed: false }] };
    });

  const finish = async () => {
    if (calculateSessionMetrics(logged).totalSets === 0) {
      notify('Mark at least one set as done before finishing the workout.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api<{ session: WorkoutSession; personalRecords: PersonalRecord[] }>('/api/workouts', {
        method: 'POST',
        body: { planId: plan.id, title: plan.title, durationSec: Math.max(60, elapsed), exercises: logged, notes },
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
          <IconButton name="chevron-back" label="Previous exercise" onPress={() => exIndex > 0 && setExIndex(exIndex - 1)} color={exIndex === 0 ? t.muted : undefined} />
          <IconButton name="chevron-forward" label="Next exercise" onPress={() => exIndex < logged.length - 1 && setExIndex(exIndex + 1)} color={exIndex >= logged.length - 1 ? t.muted : undefined} />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
          <Text v="caption" tone="muted" style={{ width: 28 }}>Set</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>Weight (kg)</Text>
          <Text v="caption" tone="muted" style={{ flex: 1 }}>Reps</Text>
          <Text v="caption" tone="muted" style={{ width: 44, textAlign: 'right' }}>Done</Text>
        </View>
        {cur.sets.map((s, si) => (
          <View
            key={`${cur.exerciseId}-${s.setNumber}`}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: 12, borderWidth: 1,
              borderColor: s.completed ? t.accent : t.border, backgroundColor: s.completed ? 'rgba(183,243,107,0.10)' : 'transparent',
            }}
          >
            <Text v="bodyStrong" style={{ width: 28, fontFamily: fonts.mono }}>{s.setNumber}</Text>
            <View style={{ flex: 1 }}>
              <Field
                keyboardType="decimal-pad"
                defaultValue={String(s.weightKg)}
                key={`w-${cur.exerciseId}-${si}-${cur.sets.length}`}
                onChangeText={(v) => setField(si, 'weightKg', num(v))}
                selectTextOnFocus
                accessibilityLabel={`Set ${s.setNumber} weight in kg`}
                style={{ minHeight: 42, fontFamily: fonts.mono }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                keyboardType="number-pad"
                defaultValue={String(s.reps)}
                key={`r-${cur.exerciseId}-${si}-${cur.sets.length}`}
                onChangeText={(v) => setField(si, 'reps', Math.floor(num(v)))}
                selectTextOnFocus
                accessibilityLabel={`Set ${s.setNumber} repetitions`}
                style={{ minHeight: 42, fontFamily: fonts.mono }}
              />
            </View>
            <Pressable
              onPress={() => toggle(si)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: s.completed }}
              accessibilityLabel={`Mark set ${s.setNumber} ${s.completed ? 'incomplete' : 'complete'}`}
              style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: s.completed ? t.accent : 'transparent', borderWidth: s.completed ? 0 : 1, borderColor: t.border }}
            >
              <Icon name="checkmark" color={s.completed ? t.onAccent : t.muted} />
            </Pressable>
          </View>
        ))}
        <Button title="Add Set" icon="add" variant="secondary" small onPress={() => { tap(); addSet(); }} />
      </Card>

      <Field label="Session notes" multiline value={notes} onChangeText={setNotes} placeholder="Form cues, energy level, or weight notes..." style={{ minHeight: 70 }} />

      <Card>
        <Text v="small" tone="muted">Up Next</Text>
        <Text v="heading">{next ? next.exerciseName : 'Final Exercise — Ready to Finish'}</Text>
        {next ? <Button title={`Jump to ${next.exerciseName}`} variant="ghost" small onPress={() => setExIndex(exIndex + 1)} /> : null}
      </Card>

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
