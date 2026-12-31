import { fromLen, fromW, lUnit, toLen, toW, totalIn, vol, wUnit, wt, wtDelta } from '@shared/utils/units';
import { ActivityCards } from '@/components/ActivityCards';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Card, EmptyState, Field, Header, Icon, Row, Screen, Segmented, Sheet, Stat, Text, success } from '@/components/ui';
import { ActivityBarChart, CompletionRing, TrendLineChart } from '@/components/Charts';
import { ProgressInsights } from '@/components/ProgressInsights';
import { ScheduleFitCard } from '@/components/insights/ScheduleFitCard';
import { useTrainingInsights } from '@/components/insights/useTrainingInsights';
import { sessionsKey } from '@shared/utils/muscleMapClient';
import type { BodyMeasurement } from '@shared/types/repwise';

type TimeRange = '1W' | '1M' | '3M' | '1Y';
const num = (s: string) => (s.trim() ? Number(s) : undefined);

export default function ProgressScreen() {
  const t = useTheme();
  const { user, sessions, personalRecords, measurements, setMeasurements, refreshUserData, notify } = useApp();
  const training = useTrainingInsights(`${sessionsKey(sessions)}:${user?.planTier}`);
  const [range, setRange] = useState<TimeRange>('1M');
  const [open, setOpen] = useState(false);
  const [weightKg, setWeightKg] = useState(String(toW(user?.profile.weightKg ?? 75)));
  const [waistCm, setWaistCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [thighCm, setThighCm] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const rangeDays = range === '1W' ? 7 : range === '1M' ? 30 : range === '3M' ? 90 : 365;
  const cutoff = Date.now() - rangeDays * 86_400_000;
  const filteredSessions = useMemo(() => sessions.filter((s) => new Date(s.completedAt).getTime() >= cutoff), [sessions, cutoff]);
  const filteredMeas = useMemo(() => measurements.filter((m) => new Date(m.date).getTime() >= cutoff), [measurements, cutoff]);

  const weightTrend = (filteredMeas.length ? filteredMeas : measurements).map((m) => ({ label: m.date.slice(5), value: toW(m.weightKg) }));
  const volumeBars = [...filteredSessions].reverse().slice(-7).map((s) => ({ label: s.completedAt.slice(5, 10), value: totalIn(s.totalVolumeKg, 'kg'), highlight: true }));
  const latest = measurements[measurements.length - 1];
  const prev = measurements[measurements.length - 2];
  const delta = latest && prev ? Number((latest.weightKg - prev.weightKg).toFixed(1)) : 0;
  const target = Math.max(1, Math.round((rangeDays / 7) * (user?.profile.daysPerWeek ?? 4)));
  const pct = Math.min(100, Math.round((filteredSessions.length / target) * 100));
  const volume = filteredSessions.reduce((a, s) => a + s.totalVolumeKg, 0);

  const cm = (v: string) => { const n = num(v); return n === undefined ? undefined : fromLen(n); };
  const save = async () => {
    const w = fromW(Number(weightKg.replace(',', '.')));
    if (!weightKg.trim() || !Number.isFinite(w) || w <= 0) {
      setFormError(`Enter a valid body weight in ${wUnit()}.`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const res = await api<{ measurement: BodyMeasurement; measurements: BodyMeasurement[] }>('/api/progress/measurement', {
        method: 'POST',
        body: { weightKg: w, waistCm: cm(waistCm), chestCm: cm(chestCm), armCm: cm(armCm), thighCm: cm(thighCm) },
      });
      setMeasurements(res.measurements);
      setOpen(false);
      setWaistCm(''); setChestCm(''); setArmCm(''); setThighCm('');
      success();
      notify('Body measurement logged.', 'success');
      void refreshUserData();
    } catch (err) {
      setFormError(errorMessage(err, 'Failed to log measurement.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen onRefresh={refreshUserData}>
      <Header title="Progress Tracking" subtitle="Performance & Biometrics · Observed Logs" onBack={() => router.back()} />
      <Segmented
        options={(['1W', '1M', '3M', '1Y'] as TimeRange[]).map((r) => ({ value: r, label: r }))}
        value={range}
        onChange={(v) => setRange(v as TimeRange)}
      />
      <Button title="Log Measurement" icon="add" onPress={() => { setFormError(null); setOpen(true); }} />

      <Card onPress={() => router.push('/training/recommendations')}>
        <Row>
          <Icon name="trending-up" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Next session targets</Text>
            <Text v="small" tone="muted">Weight and rep suggestions from your own logs</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </Row>
      </Card>

      <Card onPress={() => router.push('/progress/strength')}>
        <Row>
          <Icon name="barbell-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Strength</Text>
            <Text v="small" tone="muted">Which lifts are moving, and what to do about the ones that are not</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </Row>
      </Card>

      <Card onPress={() => router.push('/training/recovery')}>
        <Row>
          <Icon name="pulse-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Recovery</Text>
            <Text v="small" tone="muted">Whether to rest, and when each muscle is ready again</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </Row>
      </Card>

      <Card onPress={() => router.push('/training/weekly-review')}>
        <Row>
          <Icon name="clipboard-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Weekly review</Text>
            <Text v="small" tone="muted">What last week's logs say and what to focus on</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </Row>
      </Card>

      <Card onPress={() => router.push('/progress/muscle-map')}>
        <Row>
          <Icon name="body-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Muscle map</Text>
            <Text v="small" tone="muted">See which muscles your logged sets have trained</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </Row>
      </Card>

      {training.data?.schedule ? <ScheduleFitCard fit={training.data.schedule} onChanged={() => void training.load()} /> : null}

      <ActivityCards refreshKey={sessionsKey(sessions)} />

      <ProgressInsights sessions={sessions} />

      <Row style={{ gap: 12, alignItems: 'stretch' }}>
        <Stat
          label="Current Weight"
          value={wt(latest ? latest.weightKg : user?.profile.weightKg ?? 0)}
          sub={prev ? `${wtDelta(delta)} vs prior` : undefined}
        />
        <Stat label={`Training Volume (${range})`} value={vol(volume)} />
      </Row>
      <Row style={{ gap: 12, alignItems: 'stretch' }}>
        <Card style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 }}>
          <View style={{ gap: 4 }}>
            <Text v="label" tone="muted">Sessions ({range})</Text>
            <Text v="title" style={{ fontSize: 24 }}>{filteredSessions.length}</Text>
            <Text v="small" tone="muted">Target: {target}</Text>
          </View>
          <CompletionRing percent={pct} size={56} />
        </Card>
        <Stat label="Waist / Chest" value={`${latest?.waistCm ? toLen(latest.waistCm) : '–'} / ${latest?.chestCm ? toLen(latest.chestCm) : '–'}`} sub={lUnit()} />
      </Row>

      <Card>
        <Text v="heading">Body Weight History</Text>
        <Text v="small" tone="muted">Logged scale entries ({wUnit()})</Text>
        <TrendLineChart data={weightTrend} />
      </Card>

      <Card>
        <Text v="heading">Session Training Volume</Text>
        <Text v="small" tone="muted">Load × reps across recent sessions</Text>
        {volumeBars.length > 0 ? (
          <ActivityBarChart data={volumeBars} />
        ) : (
          <Text v="small" tone="muted" style={{ textAlign: 'center', paddingVertical: 36 }}>
            Complete a workout in this window to visualize session volume.
          </Text>
        )}
      </Card>

      <Card>
        <Text v="heading">Strength Personal Records</Text>
        {personalRecords.length === 0 ? (
          <Text v="small" tone="muted">No weighted PRs logged yet.</Text>
        ) : (
          personalRecords.map((pr, i) => (
            <View key={pr.exerciseId}>
              {i > 0 && <View style={{ height: 1, backgroundColor: t.border, marginBottom: 10 }} />}
              <Card alt onPress={() => router.push(`/exercise/${pr.exerciseId}`)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'transparent', borderWidth: 0, padding: 0 }}>
                <View style={{ flex: 1 }}>
                  <Text v="bodyStrong">{pr.exerciseName}</Text>
                  <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{wt(pr.weightKg)} × {pr.reps} reps · {pr.achievedAt.slice(0, 10)}</Text>
                </View>
                <Text v="mono" tone="accent" style={{ fontWeight: '700' }}>{wt(pr.estimated1RM)} 1RM</Text>
              </Card>
            </View>
          ))
        )}
      </Card>

      <Card>
        <Text v="heading">Workout History</Text>
        {sessions.length === 0 ? (
          <Text v="small" tone="muted">No completed workouts logged yet.</Text>
        ) : (
          sessions.map((s, i) => (
            <View key={s.id} style={{ gap: 2 }}>
              {i > 0 && <View style={{ height: 1, backgroundColor: t.border, marginBottom: 10 }} />}
              <Row style={{ justifyContent: 'space-between' }}>
                <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{s.title}</Text>
                <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{s.completedAt.slice(0, 10)}</Text>
              </Row>
              <Text v="mono" tone="muted" style={{ fontSize: 12 }}>
                {s.totalSets} sets · {vol(s.totalVolumeKg)} · {Math.round(s.durationSec / 60)}m
              </Text>
            </View>
          ))
        )}
      </Card>

      <Sheet visible={open} onClose={() => setOpen(false)} title="Log Body Measurements">
        <Field label={`Body Weight (${wUnit()}) *`} value={weightKg} onChangeText={setWeightKg} keyboardType="decimal-pad" />
        <Row style={{ gap: 10, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Field label={`Waist (${lUnit()})`} value={waistCm} onChangeText={setWaistCm} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label={`Chest (${lUnit()})`} value={chestCm} onChangeText={setChestCm} keyboardType="decimal-pad" /></View>
        </Row>
        <Row style={{ gap: 10, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Field label={`Arm (${lUnit()})`} value={armCm} onChangeText={setArmCm} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label={`Thigh (${lUnit()})`} value={thighCm} onChangeText={setThighCm} keyboardType="decimal-pad" /></View>
        </Row>
        {formError ? <Text v="small" tone="danger">{formError}</Text> : null}
        <Button title="Save Entry" onPress={save} loading={saving} />
      </Sheet>
    </Screen>
  );
}
