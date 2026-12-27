import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { AvatarPicker } from '@/components/AvatarPicker';
import { Badge, Button, Card, Chip, ChipRow, Field, Header, Screen, Segmented, Text } from '@/components/ui';
import type { FitnessExperience, FitnessGoal, User, WorkoutLocation } from '@shared/types/repwise';

const GOALS: FitnessGoal[] = ['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness'];
const EXPERIENCE: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
const LOCATIONS: Array<{ value: WorkoutLocation; label: string }> = [
  { value: 'Both', label: 'Gym & Home' },
  { value: 'Gym', label: 'Gym' },
  { value: 'Home', label: 'Home' },
];
const EQUIPMENT = ['Bodyweight', 'Dumbbells', 'Barbell', 'Kettlebell', 'Pull-Up Bar', 'Bench', 'Resistance Bands', 'Cables & Machines'];

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export default function AccountScreen() {
  const t = useTheme();
  const { user, setUser, notify } = useApp();
  const p = user?.profile;
  const [name, setName] = useState(p?.name ?? '');
  const [age, setAge] = useState(String(p?.age ?? ''));
  const [height, setHeight] = useState(String(p?.heightCm ?? ''));
  const [weight, setWeight] = useState(String(p?.weightKg ?? ''));
  const [goal, setGoal] = useState<FitnessGoal>(p?.goal ?? 'Muscle building');
  const [experience, setExperience] = useState<FitnessExperience>(p?.experience ?? 'Intermediate');
  const [location, setLocation] = useState<WorkoutLocation>(p?.location ?? 'Both');
  const [equipment, setEquipment] = useState<string[]>(p?.availableEquipment ?? []);
  const [targetW, setTargetW] = useState(p?.targetWeightKg ? String(p.targetWeightKg) : '');
  const [days, setDays] = useState(String(p?.daysPerWeek ?? 4));
  const [duration, setDuration] = useState(String(p?.sessionDurationMin ?? 45));
  const [limitations, setLimitations] = useState(p?.limitations ?? '');
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const body = {
      name,
      age: num(age),
      heightCm: num(height),
      weightKg: num(weight),
      goal,
      experience,
      location,
      availableEquipment: equipment,
      daysPerWeek: num(days),
      sessionDurationMin: num(duration),
      limitations,
      targetWeightKg: targetW.trim() === '' ? null : Number(targetW.replace(',', '.')),
    };
    if ([body.age, body.heightCm, body.weightKg, body.daysPerWeek, body.sessionDurationMin].some(Number.isNaN)) {
      setError('Please fill in age, height, weight, weekly days and session duration.');
      return;
    }
    if (targetW.trim() !== '' && !(Number(targetW.replace(',', '.')) > 0 && Number(targetW.replace(',', '.')) < 500)) {
      setError('Target body weight must be a number in kg, or leave it empty.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/api/profile', { method: 'PUT', body });
      setUser(res.user);
      notify('Profile and training preferences updated.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const verifyEmail = async () => {
    setVerifying(true);
    try {
      const res = await api<{ user: User; sent?: boolean }>('/api/auth/verify-email', { method: 'POST' });
      setUser(res.user);
      notify(res.sent ? `Verification link sent to ${res.user.email}.` : 'Email verified.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Verification failed.'), 'error');
    } finally {
      setVerifying(false);
    }
  };

  const toggleEq = (e: string) => setEquipment((cur) => (cur.includes(e) ? cur.filter((x) => x !== e) : [...cur, e]));

  return (
    <Screen keyboard edges={['top', 'bottom']}>
      <Header title="Account" subtitle={user?.email} onBack={() => router.back()} />

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text v="bodyStrong">{user?.email}</Text>
          <Badge label={user?.emailVerified ? 'Verified' : 'Unverified'} tone={user?.emailVerified ? 'accent' : 'muted'} />
        </View>
        {!user?.emailVerified && (
          <>
            <Text v="small" tone="soft">Your email address has not been verified yet.</Text>
            <Button small title="Verify Email Now" onPress={verifyEmail} loading={verifying} />
          </>
        )}
      </Card>

      <AvatarPicker />

      <Card>
        <Text v="heading">Athlete & Training Preferences</Text>
        <Field label="Display Name" value={name} onChangeText={setName} autoCapitalize="words" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Weight (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" /></View>
        </View>
        <Field label="Target body weight (kg)" value={targetW} onChangeText={setTargetW} keyboardType="decimal-pad" placeholder="Optional" hint="Used for goal progress on the Progress screen. Clear to remove." />
        <Text v="caption" tone="soft">Primary Goal</Text>
        <ChipRow wrap>{GOALS.map((g) => <Chip key={g} label={g} selected={goal === g} onPress={() => setGoal(g)} />)}</ChipRow>
        <Text v="caption" tone="soft">Experience</Text>
        <Segmented options={EXPERIENCE.map((e) => ({ value: e, label: e }))} value={experience} onChange={(v) => setExperience(v as FitnessExperience)} />
        <Text v="caption" tone="soft">Location</Text>
        <Segmented options={LOCATIONS} value={location} onChange={(v) => setLocation(v as WorkoutLocation)} />
        <Text v="caption" tone="soft">Available Equipment</Text>
        <ChipRow wrap>{EQUIPMENT.map((e) => <Chip key={e} label={e} selected={equipment.includes(e)} onPress={() => toggleEq(e)} />)}</ChipRow>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Weekly Days (1–7)" value={days} onChangeText={setDays} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><Field label="Duration (min)" value={duration} onChangeText={setDuration} keyboardType="number-pad" /></View>
        </View>
        <Field label="Training Limitations / Notes" value={limitations} onChangeText={setLimitations} multiline numberOfLines={3} style={{ minHeight: 80 }} />
        {error ? <Text v="small" style={{ color: t.danger }}>{error}</Text> : null}
        <Button title="Save Preferences" onPress={save} loading={saving} />
      </Card>
    </Screen>
  );
}
