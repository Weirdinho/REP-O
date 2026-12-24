import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { buildStructuredPlan } from '@shared/utils/fitnessMath';
import type { FitnessExperience, FitnessGoal, MuscleGroup, TrainingSplit, WorkoutLocation, WorkoutPlan } from '@shared/types/repwise';
import { Button, Card, Chip, ChipRow, ErrorBanner, Field, Header, Screen, Text } from '@/components/ui';
import { PlanExerciseRows } from '@/components/planEditor';

const SPLITS: TrainingSplit[] = ['Push/Pull/Legs', 'Upper/Lower', 'Full Body', 'Bro Split', 'Strength Program', 'Home Bodyweight'];
const GOALS: FitnessGoal[] = ['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness'];
const MUSCLES: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Full Body'];
type Draft = Omit<WorkoutPlan, 'id' | 'createdAt'>;

export default function AiPlanScreen() {
  const { user, exercises, integrations, setPlans, notify } = useApp();
  const [goal, setGoal] = useState<FitnessGoal>(user?.profile.goal ?? 'Muscle building');
  const [experience, setExperience] = useState<FitnessExperience>(user?.profile.experience ?? 'Intermediate');
  const [location, setLocation] = useState<WorkoutLocation>(user?.profile.location ?? 'Both');
  const [split, setSplit] = useState<TrainingSplit>('Upper/Lower');
  const [durationMin, setDurationMin] = useState(user?.profile.sessionDurationMin ?? 45);
  const [daysPerWeek, setDaysPerWeek] = useState(user?.profile.daysPerWeek ?? 4);
  const [targetMuscles, setTargetMuscles] = useState<MuscleGroup[]>(user?.profile.targetMuscles ?? ['Chest', 'Back', 'Quadriceps']);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const input = { goal, experience, location, availableEquipment: user?.profile.availableEquipment ?? [], targetMuscles, durationMin, split, daysPerWeek };

  const generateAI = async () => {
    setError(null);
    setGenerating(true);
    try {
      const res = await api<{ planDraft: Draft }>('/api/ai/workout-plan', { method: 'POST', body: input });
      setDraft(res.planDraft);
      notify('AI workout routine generated.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'AI generation unavailable.'));
    } finally {
      setGenerating(false);
    }
  };

  const generateStructured = () => {
    setError(null);
    setDraft(buildStructuredPlan(input, exercises));
    notify('Structured routine built from your training profile.', 'success');
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: draft });
      setPlans((prev) => [res.plan, ...prev]);
      notify('Workout plan saved to your library.', 'success');
      router.back();
    } catch (err) {
      notify(errorMessage(err, 'Could not save plan.'), 'error');
      if (err instanceof ApiError && (err.data.upgradeRequired || err.message.toLowerCase().includes('upgrade'))) {
        router.replace('/subscription');
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleMuscle = (m: MuscleGroup) => setTargetMuscles((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]));

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title="Plan builder" subtitle="Personalized routine from your profile" onBack={() => router.back()} />
      <Card>
        <Text v="label" tone="muted">Training split</Text>
        <ChipRow wrap>{SPLITS.map((s) => <Chip key={s} label={s} selected={split === s} onPress={() => setSplit(s)} />)}</ChipRow>
        <Text v="label" tone="muted">Fitness goal</Text>
        <ChipRow wrap>{GOALS.map((g) => <Chip key={g} label={g} selected={goal === g} onPress={() => setGoal(g)} />)}</ChipRow>
        <Text v="label" tone="muted">Location</Text>
        <ChipRow wrap>{(['Both', 'Gym', 'Home'] as WorkoutLocation[]).map((l) => <Chip key={l} label={l} selected={location === l} onPress={() => setLocation(l)} />)}</ChipRow>
        <Text v="label" tone="muted">Level</Text>
        <ChipRow wrap>{(['Beginner', 'Intermediate', 'Advanced'] as FitnessExperience[]).map((l) => <Chip key={l} label={l} selected={experience === l} onPress={() => setExperience(l)} />)}</ChipRow>
        <Text v="label" tone="muted">Duration</Text>
        <ChipRow wrap>{[25, 35, 45, 60, 75].map((m) => <Chip key={m} label={`${m} min`} selected={durationMin === m} onPress={() => setDurationMin(m)} />)}</ChipRow>
        <Text v="label" tone="muted">Days per week</Text>
        <ChipRow wrap>{[2, 3, 4, 5, 6].map((d) => <Chip key={d} label={`${d}d/wk`} selected={daysPerWeek === d} onPress={() => setDaysPerWeek(d)} />)}</ChipRow>
        <Text v="label" tone="muted">Target muscle priority</Text>
        <ChipRow wrap>{MUSCLES.map((m) => <Chip key={m} label={m} selected={targetMuscles.includes(m)} onPress={() => toggleMuscle(m)} />)}</ChipRow>
      </Card>

      <ErrorBanner message={error} />
      <Button
        title={generating ? 'Generating AI Plan...' : integrations.geminiConfigured ? 'Generate with REPWISE AI' : 'Generate with AI (Unavailable)'}
        icon="sparkles"
        loading={generating}
        onPress={generateAI}
      />
      <Button title="Build Split Routine" icon="add" variant="secondary" onPress={generateStructured} />

      {draft ? (
        <Card style={{ borderColor: '#B7F36B' }}>
          <Text v="caption" tone="accent">{draft.source === 'ai' ? 'AI Generated Routine Draft' : 'Custom Split Draft'}</Text>
          <Field label="Plan title" value={draft.title} onChangeText={(v) => setDraft({ ...draft, title: v })} />
          <Text v="small" tone="muted">{draft.split} · {draft.durationMin} min · Days: {draft.scheduledDays.join(', ')}</Text>
          <PlanExerciseRows exercises={draft.exercises} onChange={(exs) => setDraft({ ...draft, exercises: exs })} removable />
          <View style={{ gap: 8 }}>
            <Button title="Save Plan" icon="save-outline" loading={saving} disabled={!draft.title.trim() || draft.exercises.length === 0} onPress={save} />
            <Button title="Regenerate" icon="refresh" variant="ghost" onPress={draft.source === 'ai' ? generateAI : generateStructured} />
          </View>
        </Card>
      ) : null}
      <Text v="small" tone="muted">Training routines are informational guidance—not medical prescriptions or guaranteed fitness outcomes.</Text>
    </Screen>
  );
}
