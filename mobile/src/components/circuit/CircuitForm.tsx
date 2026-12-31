/** Circuit builder (create or edit a circuit plan): 2-12 stations, rounds, rests, intensity and scheduled days. */
import { fromW, toW, wUnit } from '@shared/utils/units';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import {
  CIRCUIT_LIMITS, INTENSITIES, buildPlanBody, clampInt, estimateCircuitSeconds, formatEstimate, moveItem, stationsFromPlan, validateCircuitDraft,
  type Station, type StationMode,
} from '@shared/utils/circuitLogic';
import type { CircuitIntensity, Exercise, WorkoutPlan } from '@shared/types/repwise';
import { fonts, useTheme } from '@/theme';
import { Button, Card, Chip, ChipRow, ErrorBanner, Field, Icon, IconButton, ListRow, Segmented, Sheet, Text, success } from '@/components/ui';
import { openPro } from '@/lib/pro';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MODE_OPTIONS = [
  { value: 'reps', label: 'Reps' },
  { value: 'time', label: 'Seconds' },
  { value: 'distance', label: 'Metres' },
];
const MODE_UNIT: Record<StationMode, string> = { reps: 'Reps per round', time: 'Seconds per round', distance: 'Metres per round' };

interface Draft extends Station { uid: string; weightText: string }
let uidSeq = 0;
const uid = () => `st-${Date.now().toString(36)}-${uidSeq++}`;
const digits = (v: string, max = 5) => v.replace(/\D/g, '').slice(0, max);
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const CircuitForm: React.FC<{ existing?: WorkoutPlan; header: React.ReactNode }> = ({ existing, header }) => {
  const t = useTheme();
  const { user, plans, setPlans, exercises, notify } = useApp();
  const editing = !!existing;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [stations, setStations] = useState<Draft[]>(() =>
    existing ? stationsFromPlan(existing).map((s) => ({ ...s, uid: uid(), weightText: s.weightKg > 0 ? String(toW(s.weightKg)) : '' })) : []
  );
  const [rounds, setRounds] = useState(String(existing?.circuit?.rounds ?? 3));
  const [restEx, setRestEx] = useState(String(existing?.circuit?.restBetweenExercisesSec ?? 15));
  const [restRound, setRestRound] = useState(String(existing?.circuit?.restBetweenRoundsSec ?? 60));
  const [intensity, setIntensity] = useState<CircuitIntensity>(existing?.circuit?.intensity ?? 'moderate');
  const [days, setDays] = useState<string[]>(existing?.scheduledDays ?? []);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);

  const roundsN = Number(rounds) || 0;
  const restExN = Number(restEx) || 0;
  const restRoundN = Number(restRound) || 0;
  const resolved = useMemo(
    () => stations.map((s) => ({ ...s, weightKg: Math.min(1000, Math.max(0, fromW(Number(s.weightText.replace(',', '.')) || 0))) })),
    [stations]
  );
  const estimate = estimateCircuitSeconds(resolved, { rounds: clampInt(roundsN, 1, 20, 1), restBetweenExercisesSec: clampInt(restExN, 0, 300, 0), restBetweenRoundsSec: clampInt(restRoundN, 0, 600, 0) });

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((e) => !q || e.name.toLowerCase().includes(q) || e.muscleGroup.toLowerCase().includes(q)).slice(0, 40);
  }, [exercises, query]);

  const patch = (id: string, p: Partial<Draft>) => setStations((prev) => prev.map((s) => (s.uid === id ? { ...s, ...p } : s)));
  const setTarget = (s: Draft, v: string) => {
    const n = Number(digits(v, s.mode === 'reps' ? 4 : 5)) || 0;
    patch(s.uid, s.mode === 'reps' ? { targetReps: n } : s.mode === 'time' ? { durationSec: n } : { distanceM: n });
  };
  const targetOf = (s: Draft) => (s.mode === 'reps' ? s.targetReps : s.mode === 'time' ? s.durationSec : s.distanceM);

  const addExercise = (ex: Exercise) => {
    if (stations.length >= CIRCUIT_LIMITS.maxStations) {
      notify('A circuit can have at most 12 exercises.', 'error');
      return;
    }
    setStations((prev) => [...prev, { uid: uid(), exerciseId: ex.id, name: ex.name, mode: 'reps', targetReps: 10, durationSec: 30, distanceM: 200, weightKg: 0, weightText: '', muscleGroup: ex.muscleGroup }]);
    setPicker(false);
    setQuery('');
    setError(null);
  };

  const toggleDay = (d: string) => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));

  const save = async () => {
    setUpgradePrompt(null);
    const draftError =
      validateCircuitDraft({ title, stations: resolved, rounds: roundsN }) ??
      (restExN > CIRCUIT_LIMITS.maxRestExercise ? 'Rest between exercises must be 0–300 seconds.' : null) ??
      (restRoundN > CIRCUIT_LIMITS.maxRestRound ? 'Rest between rounds must be 0–600 seconds.' : null);
    if (draftError) { setError(draftError); return; }
    setError(null);
    setSaving(true);
    try {
      const body = buildPlanBody({
        title,
        stations: resolved,
        circuit: { rounds: roundsN, restBetweenExercisesSec: restExN, restBetweenRoundsSec: restRoundN, intensity },
        scheduledDays: DAYS.filter((d) => days.includes(d)),
        base: user ? { goal: user.profile.goal, experience: user.profile.experience, location: user.profile.location } : undefined,
      });
      const res = existing
        ? await api<{ plan: WorkoutPlan }>(`/api/plans/${existing.id}`, { method: 'PUT', body })
        : await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body });
      setPlans((prev) => (existing ? prev.map((p) => (p.id === res.plan.id ? res.plan : p)) : [res.plan, ...prev]));
      success();
      notify(existing ? 'Circuit updated.' : 'Circuit saved to your library.', 'success');
      router.back();
    } catch (err) {
      const msg = errorMessage(err, 'Could not save circuit.');
      if (err instanceof ApiError && err.status === 403 && (err.data.upgradeRequired || msg.toLowerCase().includes('upgrade'))) setUpgradePrompt(msg);
      else setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const atLimit = user?.planTier !== 'pro' && !editing && plans.length >= 3;

  return (
    <View style={{ gap: 16 }}>
      {header}
      <Field label="Circuit name" value={title} onChangeText={setTitle} placeholder="e.g. Full-body blast" maxLength={120} />
      {atLimit ? (
        <Text v="small" tone="muted">You have {plans.length} saved plans, the free limit. Saving a new circuit needs REPWISE Pro, or delete a plan first.</Text>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Rounds (1–20)" value={rounds} onChangeText={(v) => setRounds(digits(v, 2))} keyboardType="number-pad" style={{ fontFamily: fonts.mono }} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Rest between exercises (s)" value={restEx} onChangeText={(v) => setRestEx(digits(v, 3))} keyboardType="number-pad" hint="0–300" style={{ fontFamily: fonts.mono }} />
        </View>
      </View>
      <Field label="Rest between rounds (s)" value={restRound} onChangeText={(v) => setRestRound(digits(v, 3))} keyboardType="number-pad" hint="0–600" style={{ fontFamily: fonts.mono }} />
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Intensity</Text>
        <ChipRow wrap>
          {INTENSITIES.map((i) => <Chip key={i} label={capitalise(i)} selected={intensity === i} onPress={() => setIntensity(i)} />)}
        </ChipRow>
      </View>
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Scheduled days (optional)</Text>
        <ChipRow wrap>
          {DAYS.map((d) => <Chip key={d} label={d} selected={days.includes(d)} onPress={() => toggleDay(d)} />)}
        </ChipRow>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text v="heading">Exercises ({stations.length}/{CIRCUIT_LIMITS.maxStations})</Text>
        <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }} accessibilityLabel={`Estimated time ${formatEstimate(estimate)}`}>{stations.length ? `${formatEstimate(estimate)} est.` : ''}</Text>
      </View>
      {stations.length === 0 ? <Card alt><Text v="small" tone="muted">No exercises yet. Add 2 to 12 from the library; they run in order, round after round.</Text></Card> : null}
      {stations.map((s, idx) => (
        <Card key={s.uid} alt style={{ padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1 }}>
              <Text v="caption" tone="muted">Station {idx + 1}</Text>
              <Text v="bodyStrong" numberOfLines={2}>{s.name}</Text>
            </View>
            <IconButton name="arrow-up" label={`Move ${s.name} up`} onPress={() => idx > 0 && setStations((p) => moveItem(p, idx, idx - 1))} style={{ opacity: idx === 0 ? 0.3 : 1 }} />
            <IconButton name="arrow-down" label={`Move ${s.name} down`} onPress={() => idx < stations.length - 1 && setStations((p) => moveItem(p, idx, idx + 1))} style={{ opacity: idx === stations.length - 1 ? 0.3 : 1 }} />
            <IconButton name="trash-outline" label={`Remove ${s.name}`} onPress={() => setStations((p) => p.filter((x) => x.uid !== s.uid))} />
          </View>
          <Segmented options={MODE_OPTIONS} value={s.mode} onChange={(v) => patch(s.uid, { mode: v as StationMode })} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label={MODE_UNIT[s.mode]} value={targetOf(s) ? String(targetOf(s)) : ''} onChangeText={(v) => setTarget(s, v)} keyboardType="number-pad" accessibilityLabel={`${s.name}: ${MODE_UNIT[s.mode]}`} style={{ fontFamily: fonts.mono }} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={`Weight (${wUnit()}, optional)`} value={s.weightText} onChangeText={(v) => patch(s.uid, { weightText: v.replace(/[^0-9.,]/g, '').slice(0, 6) })} keyboardType="decimal-pad" placeholder="0" accessibilityLabel={`${s.name}: weight in ${wUnit()}, optional`} style={{ fontFamily: fonts.mono }} />
            </View>
          </View>
        </Card>
      ))}
      <Button title="Add exercise" icon="add" variant="secondary" onPress={() => setPicker(true)} />

      {upgradePrompt ? (
        <Card style={{ borderColor: t.accent }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Icon name="lock-closed-outline" size={18} color={t.accentText} />
            <Text v="bodyStrong" style={{ flex: 1 }}>Free plan limit reached</Text>
          </View>
          <Text v="small" tone="muted">{upgradePrompt}</Text>
          <Button title="See what Pro adds" icon="arrow-forward" onPress={() => openPro('saved_plans')} />
        </Card>
      ) : null}
      <ErrorBanner message={error} />
      <Button title={editing ? 'Save changes' : 'Save circuit'} loading={saving} onPress={() => void save()} />

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Add exercise">
        <Field placeholder="Search exercises or muscle group" value={query} onChangeText={setQuery} autoCorrect={false} accessibilityLabel="Search exercises" />
        {results.length === 0 ? <Text tone="muted">No exercises match your search.</Text> : results.map((e) => <ListRow key={e.id} icon="barbell-outline" title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}`} onPress={() => addExercise(e)} />)}
      </Sheet>
    </View>
  );
};
