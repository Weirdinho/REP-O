import { UnitChoice, UnitField } from '@/components/UnitFields';
import React, { useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { BrandMark, Button, Card, Chip, ChipRow, Field, ProgressBar, Row, Screen, Segmented, Text } from '@/components/ui';
import type { FitnessExperience, FitnessGoal, MuscleGroup, User, UserProfile, WorkoutLocation } from '@shared/types/repwise';

const ALL_MUSCLES: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'];
const EQUIPMENT = ['Bodyweight', 'Dumbbells', 'Barbell', 'Kettlebell', 'Pull-Up Bar', 'Bench', 'Resistance Bands', 'Cables & Machines'];
const GOALS: FitnessGoal[] = ['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness', 'Athletic performance'];
const LEVELS: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
const LOCATIONS: WorkoutLocation[] = ['Gym', 'Home', 'Both'];
const opts = <T extends string>(l: T[]) => l.map((v) => ({ value: v, label: v }));
const toggle = <T extends string>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((i) => i !== v) : [...list, v]);

/** Numeric text field that keeps what the user typed and reports a number. */
const NumField: React.FC<{ label: string; value: number; onChange: (n: number) => void; decimal?: boolean; min: number; max: number }> = ({ label, value, onChange, decimal, min, max }) => {
  const [txt, setTxt] = useState(String(value));
  const n = Number(txt);
  const bad = !txt || Number.isNaN(n) || n < min || n > max;
  return (
    <View style={{ flex: 1 }}>
      <Field
        label={label}
        value={txt}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        onChangeText={(s) => {
          setTxt(s);
          const v = Number(s);
          if (s && !Number.isNaN(v)) onChange(v);
        }}
        error={bad ? `${min}–${max}` : null}
        accessibilityLabel={label}
      />
    </View>
  );
};

export default function Onboarding() {
  const { user, setUser, refreshUserData, notify } = useApp();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<UserProfile>(() => ({
    name: user?.profile.name || user?.name || '',
    age: user?.profile.age || 26,
    heightCm: user?.profile.heightCm || 175,
    weightKg: user?.profile.weightKg || 72,
    experience: user?.profile.experience || 'Beginner',
    goal: user?.profile.goal || 'Muscle building',
    location: user?.profile.location || 'Both',
    availableEquipment: user?.profile.availableEquipment || ['Bodyweight', 'Dumbbells'],
    daysPerWeek: user?.profile.daysPerWeek || 4,
    sessionDurationMin: user?.profile.sessionDurationMin || 45,
    targetMuscles: user?.profile.targetMuscles || ['Chest', 'Back', 'Quadriceps'],
    limitations: user?.profile.limitations || '',
    onboardingCompleted: true,
  }));
  const set = <K extends keyof UserProfile>(k: K, v: UserProfile[K]) => setForm((f) => ({ ...f, [k]: v }));

  const finish = async () => {
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/api/profile', { method: 'PUT', body: { ...form, onboardingCompleted: true } });
      notify('Personal training profile saved and starter workout generated.', 'success');
      void refreshUserData().catch(() => {});
      setUser(res.user);
    } catch (err) {
      notify(errorMessage(err, 'Could not save onboarding profile.'), 'error');
      setSaving(false);
    }
  };

  const Label: React.FC<{ children: string }> = ({ children }) => <Text v="caption" tone="soft">{children}</Text>;

  return (
    <Screen keyboard edges={['top', 'bottom']} contentStyle={{ gap: 16 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <BrandMark size={26} />
        <Text v="mono" tone="muted">Step {step} of 3</Text>
      </Row>
      <ProgressBar value={step / 3} />
      <Card style={{ padding: 20, gap: 18 }}>
        {step === 1 && (
          <>
            <View style={{ gap: 4 }}>
              <Text v="title" accessibilityRole="header">Athlete Basics</Text>
              <Text v="small" tone="muted">Used to tailor volume, suggested loads, and coaching cues.</Text>
            </View>
            <Field label="Name" value={form.name} onChangeText={(v) => set('name', v)} autoCapitalize="words" autoComplete="name" />
            <Row style={{ alignItems: 'flex-start' }}>
              <NumField label="Age" value={form.age} onChange={(n) => set('age', n)} min={13} max={99} />
              <UnitField kind="height" value={form.heightCm} onChange={(n) => set('heightCm', n)} />
              <UnitField kind="weight" value={form.weightKg} onChange={(n) => set('weightKg', n)} />
            </Row>
            <UnitChoice />
            <Label>Experience Level</Label>
            <Segmented options={opts(LEVELS)} value={form.experience} onChange={(v) => set('experience', v as FitnessExperience)} />
          </>
        )}
        {step === 2 && (
          <>
            <View style={{ gap: 4 }}>
              <Text v="title" accessibilityRole="header">Goals & Training Environment</Text>
              <Text v="small" tone="muted">Select where you train and what equipment you have access to.</Text>
            </View>
            <Label>Primary Goal</Label>
            <ChipRow wrap>{GOALS.map((g) => <Chip key={g} label={g} selected={form.goal === g} onPress={() => set('goal', g)} />)}</ChipRow>
            <Label>Location</Label>
            <Segmented options={opts(LOCATIONS)} value={form.location} onChange={(v) => set('location', v as WorkoutLocation)} />
            <Label>Training Days / Week</Label>
            <ChipRow wrap>{[2, 3, 4, 5, 6].map((d) => <Chip key={d} label={`${d} days / week`} selected={form.daysPerWeek === d} onPress={() => set('daysPerWeek', d)} />)}</ChipRow>
            <Label>Session Duration</Label>
            <ChipRow wrap>{[20, 30, 45, 60, 75].map((m) => <Chip key={m} label={`${m} minutes`} selected={form.sessionDurationMin === m} onPress={() => set('sessionDurationMin', m)} />)}</ChipRow>
            <Label>Available Equipment</Label>
            <ChipRow wrap>
              {EQUIPMENT.map((e) => (
                <Chip key={e} label={e} icon={form.availableEquipment.includes(e) ? 'checkmark' : undefined} selected={form.availableEquipment.includes(e)} onPress={() => set('availableEquipment', toggle(form.availableEquipment, e))} />
              ))}
            </ChipRow>
          </>
        )}
        {step === 3 && (
          <>
            <View style={{ gap: 4 }}>
              <Text v="title" accessibilityRole="header">Focus Areas & Preferences</Text>
              <Text v="small" tone="muted">Choose muscle groups to prioritize and note any joint or mobility limitations.</Text>
            </View>
            <Label>Target Muscle Groups</Label>
            <ChipRow wrap>{ALL_MUSCLES.map((m) => <Chip key={m} label={m} selected={form.targetMuscles.includes(m)} onPress={() => set('targetMuscles', toggle(form.targetMuscles, m))} />)}</ChipRow>
            <Field
              label="Training Limitations or Exercise Preferences (Optional)"
              value={form.limitations}
              onChangeText={(v) => set('limitations', v)}
              multiline
              numberOfLines={3}
              style={{ minHeight: 90 }}
              placeholder="e.g., Avoid deep barbell squats due to knee sensitivity; prefer dumbbells."
            />
          </>
        )}
        <Row style={{ justifyContent: 'space-between', paddingTop: 4 }}>
          {step > 1 ? <Button title="Previous" icon="arrow-back" variant="secondary" onPress={() => setStep((s) => s - 1)} disabled={saving} /> : <View />}
          {step < 3 ? (
            <Button title="Continue" icon="arrow-forward" onPress={() => setStep((s) => s + 1)} />
          ) : (
            <Button title={saving ? 'Building Dashboard...' : 'Complete Setup'} icon="checkmark" onPress={finish} loading={saving} />
          )}
        </Row>
      </Card>
    </Screen>
  );
}
