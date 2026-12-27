import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import type { PlannedExercise, WorkoutPlan } from '@shared/types/repwise';
import { Button, Card, Chip, ChipRow, EmptyState, ErrorBanner, Field, Header, ListRow, Screen, Segmented, Sheet, Text } from '@/components/ui';
import { PlanExerciseRows } from '@/components/planEditor';
import { CircuitForm } from '@/components/circuit/CircuitForm';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function EditPlanScreen() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { plans, setPlans, exercises, notify } = useApp();
  const existing = id ? plans.find((p) => p.id === id) : undefined;

  // New plans can be started as a circuit (?kind=circuit) or switched with the toggle; saved plans keep their kind.
  const [mode, setMode] = useState<'strength' | 'circuit'>(existing ? (existing.kind === 'circuit' ? 'circuit' : 'strength') : kind === 'circuit' ? 'circuit' : 'strength');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [duration, setDuration] = useState(String(existing?.durationMin ?? 45));
  const [days, setDays] = useState<string[]>(existing?.scheduledDays ?? ['Mon', 'Wed', 'Fri']);
  const [items, setItems] = useState<PlannedExercise[]>(existing?.exercises ?? []);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const results = useMemo(
    () => exercises.filter((e) => e.name.toLowerCase().includes(query.trim().toLowerCase()) || e.muscleGroup.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 40),
    [exercises, query],
  );

  if (id && !existing) {
    return (
      <Screen>
        <Header title="Edit plan" onBack={() => router.back()} />
        <EmptyState icon="alert-circle-outline" title="Plan not found" body="It may have been deleted." action={{ label: 'Go back', onPress: () => router.back() }} />
      </Screen>
    );
  }

  const typeSwitch = !existing ? (
    <Segmented
      options={[{ value: 'strength', label: 'Strength' }, { value: 'circuit', label: 'Circuit' }]}
      value={mode}
      onChange={(v) => setMode(v as 'strength' | 'circuit')}
    />
  ) : null;

  if (mode === 'circuit') {
    return (
      <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
        <CircuitForm
          existing={existing}
          header={
            <View style={{ gap: 12 }}>
              <Header title={existing ? 'Edit circuit' : 'New circuit'} onBack={() => router.back()} />
              {typeSwitch}
            </View>
          }
        />
      </Screen>
    );
  }

  const add = (exId: string) => {
    const ex = exercises.find((e) => e.id === exId);
    if (!ex) return;
    setItems((prev) => [
      ...prev,
      {
        exerciseId: ex.id,
        exerciseName: ex.name,
        targetMuscles: [ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)],
        sets: ex.recommendedSets,
        reps: ex.recommendedReps,
        restSec: ex.recommendedRestSec,
      },
    ]);
    setPicker(false);
    setQuery('');
  };

  const save = async () => {
    setError(null);
    if (!title.trim() || items.length === 0) {
      setError('Plan title and at least one exercise are required.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: title.trim(),
        durationMin: Number(duration) || 45,
        scheduledDays: days,
        exercises: items,
        split: existing?.split ?? 'Full Body',
        goal: existing?.goal,
        experience: existing?.experience,
        location: existing?.location,
        source: existing?.source ?? 'custom',
      };
      const res = existing
        ? await api<{ plan: WorkoutPlan }>(`/api/plans/${existing.id}`, { method: 'PUT', body })
        : await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body });
      setPlans((prev) => (existing ? prev.map((p) => (p.id === res.plan.id ? res.plan : p)) : [res.plan, ...prev]));
      notify(existing ? 'Workout plan updated.' : 'Workout plan saved to your library.', 'success');
      router.back();
    } catch (err) {
      setError(errorMessage(err, 'Could not save plan.'));
      if (err instanceof ApiError && (err.data.upgradeRequired || err.message.toLowerCase().includes('upgrade'))) {
        router.replace('/subscription');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title={existing ? 'Edit plan' : 'Custom plan'} onBack={() => router.back()} />
      {typeSwitch}
      <Field label="Plan title" value={title} onChangeText={setTitle} placeholder="e.g. Push day" maxLength={120} />
      <Field label="Duration (minutes)" value={duration} onChangeText={(v) => setDuration(v.replace(/\D/g, ''))} keyboardType="number-pad" />
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Scheduled days</Text>
        <ChipRow wrap>
          {DAYS.map((d) => (
            <Chip key={d} label={d} selected={days.includes(d)} onPress={() => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]))} />
          ))}
        </ChipRow>
      </View>
      <Text v="heading">Exercises ({items.length})</Text>
      {items.length === 0 ? <Card alt><Text v="small" tone="muted">No exercises yet. Add some from the library.</Text></Card> : null}
      <PlanExerciseRows exercises={items} onChange={setItems} removable />
      <Button title="Add exercise" icon="add" variant="secondary" onPress={() => setPicker(true)} />
      <ErrorBanner message={error} />
      <Button title={existing ? 'Save changes' : 'Save plan'} loading={saving} onPress={save} />

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Add exercise">
        <Field placeholder="Search exercises or muscle group" value={query} onChangeText={setQuery} autoCorrect={false} />
        {results.length === 0 ? (
          <Text tone="muted">No exercises match your search.</Text>
        ) : (
          results.map((e) => <ListRow key={e.id} icon="barbell-outline" title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}`} onPress={() => add(e.id)} />)
        )}
      </Sheet>
    </Screen>
  );
}
