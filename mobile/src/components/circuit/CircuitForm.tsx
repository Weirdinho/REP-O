/** Circuit builder (create or edit a circuit plan): 2-12 stations, rounds, rests, intensity and scheduled days. */
import { fromW, maxW, stepW, toW, wUnit } from '@shared/utils/units';
import { putBack } from '@shared/utils/removals';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import {
  CIRCUIT_LIMITS, INTENSITIES, buildPlanBody, estimateCircuitSeconds, formatEstimate, moveItem, stationDraft, stationFromDraft, stationsFromPlan, validateCircuitDraft,
  type StationDraft, type StationMode,
} from '@shared/utils/circuitLogic';
import type { CircuitIntensity, Exercise, WorkoutPlan } from '@shared/types/repwise';
import { fonts, useTheme } from '@/theme';
import { FigureThumb } from '@/components/FigureThumb';
import { Button, Card, Chip, ChipRow, ErrorBanner, Field, Icon, IconButton, ListRow, Segmented, Sheet, Text, success } from '@/components/ui';
import { NumStepper } from '@/components/workout/SetInputs';
import { planUsage } from '@shared/utils/planUsage';
import { openPro } from '@/lib/pro';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MODE_OPTIONS = [
  { value: 'reps', label: 'Reps' },
  { value: 'time', label: 'Seconds' },
  { value: 'distance', label: 'Metres' },
];
const MODE_UNIT: Record<StationMode, string> = { reps: 'Reps per round', time: 'Seconds per round', distance: 'Metres per round' };

type Draft = StationDraft & { uid: string };
let uidSeq = 0;
const uid = () => `st-${Date.now().toString(36)}-${uidSeq++}`;
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const Labelled: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => (
  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
    <Text v="caption" tone="soft" numberOfLines={1}>{text}</Text>
    <View style={{ flexDirection: 'row' }}>{children}</View>
  </View>
);

export const CircuitForm: React.FC<{ existing?: WorkoutPlan; header: React.ReactNode }> = ({ existing, header }) => {
  const t = useTheme();
  const { user, plans, setPlans, exercises, notify, planLimits } = useApp();
  const editing = !!existing;
  const [title, setTitle] = useState(existing?.title ?? '');
  const [stations, setStations] = useState<Draft[]>(() =>
    existing ? stationsFromPlan(existing).map((s) => ({ ...stationDraft(s), uid: uid() })) : []
  );
  const [rounds, setRounds] = useState<number | undefined>(existing?.circuit?.rounds ?? 3);
  const [restEx, setRestEx] = useState<number | undefined>(existing?.circuit?.restBetweenExercisesSec ?? 15);
  const [restRound, setRestRound] = useState<number | undefined>(existing?.circuit?.restBetweenRoundsSec ?? 60);
  const [intensity, setIntensity] = useState<CircuitIntensity>(existing?.circuit?.intensity ?? 'moderate');
  const [days, setDays] = useState<string[]>(existing?.scheduledDays ?? []);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);

  const resolved = useMemo(() => stations.map(stationFromDraft), [stations]);
  const estimate = estimateCircuitSeconds(resolved, { rounds: rounds ?? 0, restBetweenExercisesSec: restEx ?? 0, restBetweenRoundsSec: restRound ?? 0 });

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((e) => !q || e.name.toLowerCase().includes(q) || e.muscleGroup.toLowerCase().includes(q)).slice(0, 40);
  }, [exercises, query]);

  const patch = (id: string, p: Partial<Draft>) => setStations((prev) => prev.map((s) => (s.uid === id ? { ...s, ...p } : s)));
  const setTarget = (s: Draft, n: number | undefined) => patch(s.uid, s.mode === 'reps' ? { targetReps: n } : s.mode === 'time' ? { durationSec: n } : { distanceM: n });
  const targetOf = (s: Draft) => (s.mode === 'reps' ? s.targetReps : s.mode === 'time' ? s.durationSec : s.distanceM);

  const addExercise = (ex: Exercise) => {
    if (stations.length >= CIRCUIT_LIMITS.maxStations) {
      notify('A circuit can have at most 12 exercises.', 'error');
      return;
    }
    setStations((prev) => [...prev, { uid: uid(), exerciseId: ex.id, name: ex.name, mode: 'reps', targetReps: 10, durationSec: 30, distanceM: 200, muscleGroup: ex.muscleGroup }]);
    setPicker(false);
    setQuery('');
    setError(null);
  };

  const toggleDay = (d: string) => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));

  const save = async () => {
    setUpgradePrompt(null);
    const draftError =
      validateCircuitDraft({ title, stations: resolved, rounds: rounds ?? 0 }) ??
      (restEx === undefined ? 'Enter the rest between exercises, or 0 for none.' : null) ??
      (restRound === undefined ? 'Enter the rest between rounds, or 0 for none.' : null);
    if (draftError) { setError(draftError); return; }
    setError(null);
    setSaving(true);
    try {
      const body = buildPlanBody({
        title,
        stations: resolved,
        circuit: { rounds: rounds ?? 0, restBetweenExercisesSec: restEx ?? 0, restBetweenRoundsSec: restRound ?? 0, intensity },
        scheduledDays: DAYS.filter((d) => days.includes(d)),
        base: user ? { goal: user.profile.goal, experience: user.profile.experience, location: user.profile.location } : undefined,
      });
      const res = existing
        ? await api<{ plan: WorkoutPlan }>(`/api/plans/${existing.id}`, { method: 'PUT', body })
        : await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body });
      setPlans((prev) => (existing ? prev.map((p) => (p.id === res.plan.id ? res.plan : p)) : putBack(prev, res.plan, 0)));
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

  const usage = editing ? null : planUsage(plans.length, user?.planTier === 'pro', planLimits.savedPlans);

  return (
    <View style={{ gap: 16 }}>
      {header}
      <Field label="Circuit name" value={title} onChangeText={setTitle} placeholder="e.g. Full-body blast" maxLength={120} />
      {usage?.note && !upgradePrompt ? <Text v="small" tone="muted">{usage.label}. {usage.note}</Text> : null}

      <Labelled text="Rounds (1–20)"><NumStepper label="Rounds" unit="1 round" value={rounds} onChange={setRounds} step={1} max={20} from={3} integer invalid={rounds === 0} /></Labelled>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Labelled text="Rest, exercises (s)"><NumStepper label="Rest between exercises in seconds" unit="5 seconds" value={restEx} onChange={setRestEx} step={5} max={CIRCUIT_LIMITS.maxRestExercise} floor={0} integer /></Labelled>
        <Labelled text="Rest, rounds (s)"><NumStepper label="Rest between rounds in seconds" unit="15 seconds" value={restRound} onChange={setRestRound} step={15} max={CIRCUIT_LIMITS.maxRestRound} floor={0} integer /></Labelled>
      </View>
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
            <Labelled text={MODE_UNIT[s.mode]}>
              <NumStepper key={s.mode} label={`${s.name}: ${MODE_UNIT[s.mode]}`} unit={s.mode === 'reps' ? '1 rep' : s.mode === 'time' ? '5 seconds' : '50 metres'} value={targetOf(s)} onChange={(v) => setTarget(s, v)} step={s.mode === 'reps' ? 1 : s.mode === 'time' ? 5 : 50} max={s.mode === 'reps' ? 1000 : s.mode === 'time' ? 3600 : 50000} from={s.mode === 'reps' ? 10 : s.mode === 'time' ? 30 : 200} integer invalid={targetOf(s) === 0} />
            </Labelled>
            <Labelled text={`Weight (${wUnit()})`}>
              <NumStepper label={`${s.name}: weight in ${wUnit()}, optional`} unit={`${stepW()} ${wUnit()}`} value={s.weightKg} onChange={(weightKg) => patch(s.uid, { weightKg })} step={stepW()} max={maxW(1000)} floor={0} placeholder="none" show={toW} store={fromW} />
            </Labelled>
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
        {results.length === 0 ? <Text tone="muted">No exercises match your search.</Text> : results.map((e) => <ListRow key={e.id} left={<FigureThumb exercise={e} />} title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}`} onPress={() => addExercise(e)} />)}
      </Sheet>
    </View>
  );
};
