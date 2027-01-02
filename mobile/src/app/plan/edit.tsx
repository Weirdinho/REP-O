import React, { useEffect, useMemo, useRef, useState } from 'react';
import { putBack } from '@shared/utils/removals';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp, useSettled } from '@/state/AppContext';
import type { PlannedExercise, WorkoutPlan } from '@shared/types/repwise';
import { FigureThumb } from '@/components/FigureThumb';
import { Button, Chip, ChipRow, EmptyState, ErrorBanner, Field, Header, Icon, ListRow, Loading, Screen, Segmented, Sheet, Text } from '@/components/ui';
import { PlanExerciseRows, type PlanRow } from '@/components/planEditor';
import { LinkButton } from '@/components/workout/SetInputs';
import { loadRaw, removeRaw, saveRawStrict } from '@/lib/storage';
import { MAX_EXERCISES, planDraftKey, planMinutes, planName, plannedSets, readPlanDraft, setsProblem, type PlanDraft } from '@shared/utils/setPlan';
import { plannedRest } from '@shared/utils/preferences';
import { restFor } from '@shared/utils/exercisePrefs';
import { CircuitForm } from '@/components/circuit/CircuitForm';
import { planUsage } from '@shared/utils/planUsage';
import { gateOf, openPro } from '@/lib/pro';
import { fonts, useTheme } from '@/theme';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
let seq = 0;
const withUid = (x: PlannedExercise): PlanRow => ({ ...x, uid: `pe${Date.now().toString(36)}${seq++}` });
const bare = ({ uid: _u, ...x }: PlanRow): PlannedExercise => x;

/** Opens what was being written on this phone, if anything, before the editor itself starts. */
export default function EditPlanScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useApp(), key = planDraftKey(user?.id ?? '', id);
  const [draft, setDraft] = useState<PlanDraft | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadRaw(key).then((raw) => { if (live) setDraft(readPlanDraft(raw)); });
    return () => { live = false; };
  }, [key]);
  const settled = useSettled(8000);
  if (draft === undefined || (id && !settled)) return <Screen><Loading label="Opening the editor" /></Screen>;
  return <Editor key={key} draftKey={key} draft={draft} />;
}

function Editor({ draftKey, draft }: { draftKey: string; draft: PlanDraft | null }) {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const t = useTheme();
  const { user, plans, setPlans, exercises, notify, planLimits } = useApp();
  const usage = id ? null : planUsage(plans.length, user?.planTier === 'pro', planLimits.savedPlans);
  const existing = id ? plans.find((p) => p.id === id) : undefined;

  // New plans can be started as a circuit (?kind=circuit) or switched with the toggle; saved plans keep their kind.
  const [mode, setMode] = useState<'strength' | 'circuit'>(existing ? (existing.kind === 'circuit' ? 'circuit' : 'strength') : kind === 'circuit' ? 'circuit' : 'strength');
  const [restored, setRestored] = useState(!!draft);
  const [title, setTitle] = useState(draft?.title ?? existing?.title ?? '');
  const [days, setDays] = useState<string[]>(draft?.days ?? existing?.scheduledDays ?? []);
  const [items, setItems] = useState<PlanRow[]>(() => (draft?.items ?? existing?.exercises ?? []).map(withUid));
  const [open, setOpen] = useState<number | null>(draft?.open ?? 0);
  const [picker, setPicker] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [rest, setRest] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api<{ rest?: Record<string, number> }>('/api/exercises/prefs').then((r) => { if (r.rest) setRest(r.rest); }).catch(() => undefined); }, []);

  // Every change is kept on this phone until the plan is saved, so leaving the screen or closing the app loses nothing.
  const dirty = useRef(!!draft), writes = useRef(Promise.resolve());
  const write = (job: () => Promise<unknown>) => { writes.current = writes.current.then(job).then(() => undefined, () => undefined); return writes.current; };
  useEffect(() => {
    if (!dirty.current) return;
    const text = JSON.stringify({ v: 1, ...(id ? { planId: id } : {}), title, days, items: items.map(bare), ...(open !== null && open < items.length ? { open } : {}), savedAt: Date.now() } satisfies PlanDraft);
    void write(() => (items.length || title.trim() ? saveRawStrict(draftKey, text) : removeRaw(draftKey)));
  }, [title, days, items, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const forget = () => { dirty.current = false; return write(() => removeRaw(draftKey)); };
  const edit = (next: PlanRow[]) => { dirty.current = true; setError(null); setItems(next); };
  const startOver = () => {
    void forget(); setRestored(false); setError(null);
    setTitle(existing?.title ?? ''); setDays(existing?.scheduledDays ?? []); setItems((existing?.exercises ?? []).map(withUid)); setOpen(0);
  };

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

  const add = () => {
    const fresh = chosen.flatMap((exId) => exercises.find((e) => e.id === exId) ?? []).slice(0, MAX_EXERCISES - items.length).map((ex) => withUid({
      exerciseId: ex.id,
      exerciseName: ex.name,
      targetMuscles: [ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)],
      sets: ex.recommendedSets || 3,
      reps: ex.recommendedReps,
      restSec: restFor(rest, ex.id, plannedRest(user?.profile.workoutPrefs, ex.recommendedRestSec)),
    }));
    setOpen(items.length);
    edit([...items, ...fresh]);
    setPicker(false);
    setChosen([]);
    setQuery('');
  };

  const save = async () => {
    setError(null);
    if (items.length === 0) {
      setError('Add at least one exercise.');
      return;
    }
    const bad = items.findIndex((x) => setsProblem(x.exerciseName, plannedSets(x)));
    if (bad >= 0) {
      setOpen(bad);
      setError(setsProblem(items[bad].exerciseName, plannedSets(items[bad])));
      return;
    }
    setSaving(true);
    try {
      const body = {
        title: title.trim() || planName(items),
        kind: 'strength',
        durationMin: planMinutes(items),
        scheduledDays: DAYS.filter((d) => days.includes(d)),
        exercises: items.map(bare),
        split: existing?.split ?? 'Custom',
        goal: existing?.goal,
        experience: existing?.experience,
        location: existing?.location,
        source: existing?.source ?? 'custom',
      };
      const res = existing
        ? await api<{ plan: WorkoutPlan }>(`/api/plans/${existing.id}`, { method: 'PUT', body })
        : await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body });
      setPlans((prev) => (existing ? prev.map((p) => (p.id === res.plan.id ? res.plan : p)) : putBack(prev, res.plan, 0)));
      await forget();
      notify(existing ? 'Workout plan updated.' : 'Workout plan saved to your library.', 'success');
      router.back();
    } catch (err) {
      setError(errorMessage(err, 'Could not save plan.'));
      const gate = gateOf(err);
      if (gate) openPro(gate); // the edits stay on this screen
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title={existing ? 'Edit workout' : 'Make your own workout'} onBack={() => router.back()} />
      {typeSwitch}
      {restored ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text v="small" style={{ flex: 1 }}>{existing ? 'Your unsaved changes are back.' : 'Your unfinished workout is back.'}</Text>
          <LinkButton icon="refresh" label={existing ? 'Undo the changes' : 'Start over'} onPress={startOver} />
        </View>
      ) : null}
      {usage?.note ? <Text v="small" tone="muted">{usage.label}. {usage.note}</Text> : null}
      {items.length === 0 ? <Text v="small" tone="muted">Choose the exercises, then tap how many sets, reps and how much weight. Kept on this phone until you save.</Text> : null}
      <PlanExerciseRows exercises={items} onChange={edit} removable open={open} onOpen={(i) => setOpen(i)} />
      <Button title={items.length ? 'Add more exercises' : 'Choose exercises'} icon="add" variant={items.length ? 'secondary' : 'primary'} disabled={items.length >= MAX_EXERCISES} onPress={() => setPicker(true)} />
      {items.length > 0 ? (
        <>
          <Field label="Name" value={title} onChangeText={(v) => { dirty.current = true; setTitle(v); }} placeholder={planName(items)} maxLength={120} accessibilityLabel="Name" />
          <View style={{ gap: 6 }}>
            <Text v="caption" tone="soft">Days (optional)</Text>
            <ChipRow wrap>
              {DAYS.map((d) => (
                <Chip key={d} label={d} selected={days.includes(d)} onPress={() => { dirty.current = true; setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d])); }} />
              ))}
            </ChipRow>
          </View>
          <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{items.length} {items.length === 1 ? 'exercise' : 'exercises'} · {items.reduce((n, x) => n + x.sets, 0)} sets · about {planMinutes(items)} min</Text>
        </>
      ) : null}
      <ErrorBanner message={error} />
      {items.length > 0 ? <Button title={existing ? 'Save changes' : 'Save workout'} loading={saving} onPress={save} /> : null}

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Add exercises" footer={<Button title={chosen.length ? `Add ${chosen.length} ${chosen.length === 1 ? 'exercise' : 'exercises'}` : 'Choose exercises'} disabled={!chosen.length} onPress={add} />}>
        <Field placeholder="Search exercises or muscle group" value={query} onChangeText={setQuery} autoCorrect={false} />
        {results.length === 0 ? (
          <Text tone="muted">No exercises match your search.</Text>
        ) : (
          results.map((e) => {
            const on = chosen.includes(e.id);
            return <ListRow key={e.id} left={<FigureThumb exercise={e} />} right={<Icon name={on ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={on ? t.accentText : t.muted} />} title={e.name} subtitle={`${e.muscleGroup} · ${e.equipment}${on ? ' · chosen' : items.some((x) => x.exerciseId === e.id) ? ' · already in workout' : ''}`} onPress={() => setChosen((c) => (on ? c.filter((x) => x !== e.id) : [...c, e.id]))} />;
          })
        )}
      </Sheet>
    </Screen>
  );
}
