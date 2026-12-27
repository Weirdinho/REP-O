import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { isProRequired } from '@/components/nutritionLocked';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Field, Header, Screen, Segmented, Text, success } from '@/components/ui';
import { CopyCode, CountNote, METRICS, MUSCLES, addDaysYmd, isRealDay, num, todayLocal } from '@/components/community/common';
import type { Challenge, ChallengeMetric } from '@shared/types/engagement';

const Locked: React.FC = () => {
  const t = useTheme();
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Create a challenge" onBack={() => router.back()} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="lock-closed" size={22} color={t.muted} />
          <Text v="heading" style={{ flex: 1 }}>Custom challenges are a Pro feature</Text>
          <Badge label="Pro" tone="muted" />
        </View>
        <Text v="small" tone="muted">Host your own challenge with a custom goal, dates and a private invite code. Joining official and public challenges stays free.</Text>
        <Button title="Upgrade to Pro" icon="sparkles" onPress={() => router.push('/subscription')} />
      </Card>
    </Screen>
  );
};

export default function CreateChallengeScreen() {
  const { user, refreshUser } = useApp();
  const today = todayLocal();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [metric, setMetric] = useState<ChallengeMetric>('workouts');
  const [target, setTarget] = useState('10');
  const [muscle, setMuscle] = useState(MUSCLES[0]);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDaysYmd(today, 6));
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Challenge | null>(null);
  const [forcedLock, setForcedLock] = useState(false);
  const info = METRICS.find((m) => m.id === metric)!;

  if (user?.planTier !== 'pro' || forcedLock) return <Locked />;

  const submit = async () => {
    setError(null);
    const tg = Number(target);
    if (name.trim().length < 3) return setError('Give the challenge a name of at least 3 characters.');
    if (!target.trim() || !Number.isFinite(tg) || tg < 1 || tg > info.max) return setError(`Target must be between 1 and ${num(info.max, 0)} ${info.unit}.`);
    if (!isRealDay(start) || !isRealDay(end)) return setError('Enter dates as YYYY-MM-DD, for example 2026-01-05.');
    if (start < today) return setError('A challenge cannot start in the past.');
    if (end < start) return setError('The end date must be on or after the start date.');
    setBusy(true);
    try {
      const res = await api<{ challenge: Challenge }>('/api/challenges', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim(), metric, target: tg, ...(metric === 'muscle_sets' ? { muscleGroup: muscle } : {}), startDate: start, endDate: end, visibility },
      });
      success();
      if (res.challenge.visibility === 'private' && res.challenge.inviteCode) setCreated(res.challenge);
      else router.replace({ pathname: '/community/challenge/[id]', params: { id: res.challenge.id } });
    } catch (e) {
      if (isProRequired(e)) { setForcedLock(true); void refreshUser().catch(() => {}); return; }
      setError(errorMessage(e, 'Could not create the challenge.'));
    } finally { setBusy(false); }
  };

  if (created) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title="Challenge created" />
        <Card>
          <Text>“{created.name}” is private. Share this invite code with the people you want to join:</Text>
          <CopyCode code={created.inviteCode ?? ''} />
          <Text v="small" tone="muted">Anyone with the code can join from “Join with code” in Community. You can find the code again on the challenge page.</Text>
        </Card>
        <Button title="Open challenge" onPress={() => router.replace({ pathname: '/community/challenge/[id]', params: { id: created.id } })} />
        <Button title="Back to Community" variant="ghost" onPress={() => router.replace('/community')} />
      </Screen>
    );
  }

  return (
    <Screen keyboard edges={['top', 'bottom']}>
      <Header title="Create a challenge" subtitle="Custom challenges are a Pro feature" onBack={() => router.back()} />
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={300} multiline numberOfLines={3} style={{ minHeight: 80 }} />
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">What counts</Text>
        <ChipRow wrap>
          {METRICS.map((m) => <Chip key={m.id} label={m.label} selected={metric === m.id} onPress={() => setMetric(m.id)} />)}
        </ChipRow>
      </View>
      <Field label={`Target (${info.unit})`} value={target} onChangeText={setTarget} keyboardType="decimal-pad" hint={`Between 1 and ${num(info.max, 0)}.`} />
      {metric === 'muscle_sets' ? (
        <View style={{ gap: 6 }}>
          <Text v="caption" tone="soft">Muscle group</Text>
          <ChipRow wrap>{MUSCLES.map((m) => <Chip key={m} label={m} selected={muscle === m} onPress={() => setMuscle(m)} />)}</ChipRow>
        </View>
      ) : null}
      <Field label="Starts (YYYY-MM-DD)" value={start} onChangeText={(v) => { setStart(v); }} keyboardType="numbers-and-punctuation" maxLength={10} placeholder={today} />
      <Field label="Ends (YYYY-MM-DD)" value={end} onChangeText={setEnd} keyboardType="numbers-and-punctuation" maxLength={10} placeholder={addDaysYmd(today, 6)} />
      <ChipRow>
        <Chip label="1 week" onPress={() => isRealDay(start) && setEnd(addDaysYmd(start, 6))} />
        <Chip label="2 weeks" onPress={() => isRealDay(start) && setEnd(addDaysYmd(start, 13))} />
        <Chip label="30 days" onPress={() => isRealDay(start) && setEnd(addDaysYmd(start, 29))} />
      </ChipRow>
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Who can find it</Text>
        <Segmented options={[{ value: 'public', label: 'Public: anyone' }, { value: 'private', label: 'Private: code only' }]} value={visibility} onChange={(v) => setVisibility(v as 'public' | 'private')} />
      </View>
      <CountNote />
      <ErrorBanner message={error} />
      <Button title="Create challenge" icon="checkmark" loading={busy} onPress={() => void submit()} />
    </Screen>
  );
}
