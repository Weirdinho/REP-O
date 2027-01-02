/** Workout generator: same choices, rules and wording as the web app (shared/utils/workoutGen, POST /api/plans/generate). */
import React, { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import {
  defaultsFromProfile, draftBody, DURATIONS, ENVIRONMENT_OPTIONS, equipLabel, equipmentFromProfile, FOCUS_OPTIONS, GEN_GOALS, GEN_MUSCLES, generateOffline, HOME_EQUIPMENT, LEVELS, needsText, replaceExercise,
  WEEKDAYS, withExercises, type GenerationResult, type SessionDraft, type SwapOption,
} from '@shared/utils/workoutGen';
import type { PlannedExercise, User, WorkoutPlan } from '@shared/types/repwise';
import { FigureThumb } from '@/components/FigureThumb';
import { Button, Card, Chip, ChipRow, ErrorBanner, Field, Header, ListRow, Screen, Sheet, Text } from '@/components/ui';
import { normalizeSupersets, PlanExerciseRows } from '@/components/planEditor';
import { planUsage } from '@shared/utils/planUsage';
import { gateOf, openPro } from '@/lib/pro';
import { plannedSets, setsProblem } from '@shared/utils/setPlan';

const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
const Group: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <View style={{ gap: 8 }}><View><Text v="bodyStrong" accessibilityRole="header">{title}</Text>{hint ? <Text v="small" tone="muted">{hint}</Text> : null}</View>{children}</View>
);
const Lines: React.FC<{ title: string; items: string[] }> = ({ title, items }) => (
  <View style={{ gap: 4 }}><Text v="bodyStrong" accessibilityRole="header">{title}</Text>{items.map((x) => <Text key={x} v="small" tone="soft">{x}</Text>)}</View>
);

export default function GeneratorScreen() {
  const { user, setUser, exercises, sessions, integrations, plans, setPlans, notify, planLimits } = useApp();
  const usage = planUsage(plans.length, user?.planTier === 'pro', planLimits.savedPlans);
  const defaults = useMemo(() => defaultsFromProfile(user?.profile), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState(defaults);
  const [more, setMore] = useState(false);
  const [result, setResult] = useState<(GenerationResult & { ai?: boolean }) | null>(null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState<'build' | 'ai' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [swap, setSwap] = useState<{ row: PlannedExercise; options: SwapOption[] | null; error?: string } | null>(null);
  const seed = useRef(0);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => { setError(null); setForm((f) => ({ ...f, [k]: v })); };
  const input = () => ({ ...form, seed: seed.current });
  const draft = result?.sessions[active];
  const saved = equipmentFromProfile(user?.profile.availableEquipment).filter((e) => e !== 'mat');
  const equipmentChanged = form.environment === 'home_equipment' && form.equipment.some((e) => e !== 'mat') && form.equipment.filter((e) => e !== 'mat').sort().join() !== [...saved].sort().join();
  const notes = user?.profile.limitations?.trim(), avoided = user?.profile.workoutPrefs?.avoidExerciseIds ?? [];

  const show = (r: GenerationResult & { ai?: boolean }) => { setResult(r); setActive(0); };
  const fail = (err: unknown, fallback: string) => {
    const tips = err instanceof ApiError && Array.isArray(err.data.suggestions) ? (err.data.suggestions as string[]) : [];
    setError([errorMessage(err, fallback), ...tips.map((s) => `${s}.`)].join(' '));
  };
  const build = async (again = false) => {
    seed.current = again ? seed.current + 1 : 0;
    setBusy('build'); setError(null);
    try { show(await api<GenerationResult>('/api/plans/generate', { method: 'POST', body: input() })); }
    catch (err) {
      if (user && exercises.length && !(err instanceof ApiError && err.status)) {
        try { show(generateOffline(input(), user, exercises, sessions, new Date().toLocaleDateString('en-CA'))); } catch (e) { fail(e, 'Could not build a workout.'); }
      } else fail(err, 'Could not build a workout.');
    } finally { setBusy(null); }
  };
  const buildAI = async () => {
    setBusy('ai'); setError(null);
    try { show({ ...(await api<{ sessions: SessionDraft[]; notes: string[] }>('/api/ai/workout-plan', { method: 'POST', body: input() })), ai: true }); }
    catch (err) { fail(err, 'The AI planner is not available right now.'); } finally { setBusy(null); }
  };
  const change = (next: SessionDraft) => setResult((r) => (r ? { ...r, sessions: r.sessions.map((s, i) => (i === active ? next : s)) } : r));
  const openSwap = async (row: PlannedExercise) => {
    if (!draft) return;
    setSwap({ row, options: null });
    try {
      const r = await api<{ options: SwapOption[] }>('/api/plans/swap-options', { method: 'POST', body: { input: draft.generation.input, exercises: draft.exercises, replaceId: row.exerciseId } });
      setSwap((s) => (s?.row.exerciseId === row.exerciseId ? { row, options: r.options } : s));
    } catch (err) { setSwap((s) => (s ? { ...s, options: [], error: errorMessage(err, 'Could not load replacements.') } : s)); }
  };
  const saveProfile = async (body: Record<string, unknown>, message: string) => {
    try { setUser((await api<{ user: User }>('/api/profile', { method: 'PUT', body })).user); notify(message, 'success'); } catch (err) { notify(errorMessage(err, 'Could not save.'), 'error'); }
  };
  const saveEquipment = () => {
    const other = (user?.profile.availableEquipment ?? []).filter((s) => !HOME_EQUIPMENT.some((e) => e.id !== 'mat' && e.match.test(s.trim())));
    void saveProfile({ availableEquipment: [...other, ...form.equipment.map(equipLabel).filter((l) => !other.includes(l))] }, 'Home equipment saved to your profile.');
  };
  const save = async (all: boolean) => {
    if (!result || !draft) return;
    const bad = (all ? result.sessions : [draft]).flatMap((d) => d.exercises).map((e) => setsProblem(e.exerciseName, plannedSets(e))).find(Boolean);
    if (bad) return notify(bad, 'error');
    setBusy('save');
    try {
      const plans = (all ? result.sessions : [draft]).map((d) => draftBody({ ...d, exercises: normalizeSupersets(d.exercises) }));
      const r = await api<{ plans: WorkoutPlan[] }>('/api/plans/batch', { method: 'POST', body: { plans } });
      setPlans((prev) => [...r.plans, ...prev.filter((p) => !r.plans.some((n) => n.id === p.id))]);
      notify(r.plans.length > 1 ? `${r.plans.length} workouts saved.` : 'Workout saved.', 'success');
      const left = result.sessions.filter((s) => s !== draft);
      if (all || !left.length) router.back(); else { setResult({ ...result, sessions: left }); setActive(0); }
    } catch (err) {
      notify(errorMessage(err, 'Could not save this workout.'), 'error');
      const gate = gateOf(err);
      if (gate) openPro(gate);
    } finally { setBusy(null); }
  };

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title="Build a workout" subtitle="Filled in from your profile" onBack={() => router.back()} />
      <Card style={{ gap: 20 }}>
        <Group title="Where will you train?">
          <ChipRow wrap>{ENVIRONMENT_OPTIONS.map((x) => <Chip key={x.id} label={x.title} selected={form.environment === x.id} onPress={() => set('environment', x.id)} />)}</ChipRow>
        </Group>
        {form.environment === 'home_equipment' ? (
          <Group title="What do you have at home?" hint="Only exercises that work with these will be used.">
            <ChipRow wrap>{HOME_EQUIPMENT.map((e) => <Chip key={e.id} label={e.label} icon={form.equipment.includes(e.id) ? 'checkmark' : undefined} selected={form.equipment.includes(e.id)} onPress={() => set('equipment', toggle(form.equipment, e.id))} />)}</ChipRow>
            {equipmentChanged ? <Button title="Save as my home equipment" variant="ghost" small onPress={saveEquipment} /> : null}
          </Group>
        ) : null}
        {form.environment !== 'gym' ? <ChipRow wrap><Chip label="I can use a chair, wall, sofa or stair" icon={form.surfaces ? 'checkmark' : undefined} selected={form.surfaces} onPress={() => set('surfaces', !form.surfaces)} /></ChipRow> : null}
        <Group title="What do you want to train?"><ChipRow wrap>{FOCUS_OPTIONS.map((x) => <Chip key={x.id} label={x.label} selected={form.focus === x.id} onPress={() => set('focus', x.id)} />)}</ChipRow></Group>
        <Group title={form.focus === 'Custom' ? 'Muscles to train' : 'Focus muscles'} hint={form.focus === 'Custom' ? 'Choose up to 5.' : 'Optional. These get extra work when they fit the workout.'}>
          <ChipRow wrap>{GEN_MUSCLES.map((m) => <Chip key={m} label={m} selected={form.targetMuscles.includes(m)} onPress={() => set('targetMuscles', toggle(form.targetMuscles, m))} />)}</ChipRow>
        </Group>
        <Group title="Goal"><ChipRow wrap>{GEN_GOALS.map((g) => <Chip key={g} label={g} selected={form.goal === g} onPress={() => set('goal', g)} />)}</ChipRow></Group>
        <Group title="Level"><ChipRow wrap>{LEVELS.map((l) => <Chip key={l} label={l} selected={form.level === l} onPress={() => set('level', l)} />)}</ChipRow></Group>
        <Group title="Time"><ChipRow wrap>{[...new Set([...DURATIONS, form.durationMin])].sort((a, b) => a - b).map((m) => <Chip key={m} label={`${m} min`} selected={form.durationMin === m} onPress={() => set('durationMin', m)} />)}</ChipRow></Group>
        {!form.days.length ? <Group title="Days a week"><ChipRow wrap>{[1, 2, 3, 4, 5, 6, 7].map((d) => <Chip key={d} label={String(d)} selected={form.daysPerWeek === d} onPress={() => set('daysPerWeek', d)} />)}</ChipRow></Group> : null}
        <Button title={more ? 'Hide training days and limits' : 'Training days and limits'} variant="ghost" small icon={more ? 'chevron-up' : 'chevron-down'} onPress={() => setMore(!more)} />
        {more ? (
          <>
            <Group title="Days you train" hint="Leave empty to spread them for you."><ChipRow wrap>{WEEKDAYS.map((d) => <Chip key={d} label={d} selected={form.days.includes(d)} onPress={() => set('days', toggle(form.days, d))} />)}</ChipRow></Group>
            <ChipRow wrap><Chip label="No jumping" icon={form.lowImpact ? 'checkmark' : undefined} selected={form.lowImpact} onPress={() => set('lowImpact', !form.lowImpact)} /></ChipRow>
            <Text v="small" tone="soft">{notes ? `Notes in your profile: “${notes}”. Movements that conflict with them are left out.` : 'No injuries or limits are noted in your profile. You can add them in Account.'}</Text>
            {avoided.length ? <Group title="Hidden exercises" hint="Tap to allow again."><ChipRow wrap>{avoided.map((id) => { const name = exercises.find((e) => e.id === id)?.name ?? id; return <Chip key={id} label={name} onPress={() => void saveProfile({ workoutPrefs: { avoidExerciseIds: avoided.filter((x) => x !== id) } }, `${name} can be suggested again.`)} />; })}</ChipRow></Group> : null}
          </>
        ) : null}
      </Card>

      <ErrorBanner message={error} />
      <Button title={busy === 'build' ? 'Building…' : 'Build my workout'} loading={busy === 'build'} disabled={busy !== null} onPress={() => void build()} />
      {integrations.geminiConfigured ? <Button title={busy === 'ai' ? 'Choosing…' : 'Let REPWISE AI choose'} icon="sparkles" variant="secondary" loading={busy === 'ai'} disabled={busy !== null} onPress={() => void buildAI()} /> : null}

      {result && draft ? (
        <Card style={{ borderColor: '#B7F36B', gap: 16 }}>
          {result.sessions.length > 1 ? <ChipRow wrap>{result.sessions.map((s, i) => <Chip key={s.split + i} label={s.split} selected={i === active} onPress={() => setActive(i)} />)}</ChipRow> : null}
          <Field label="Workout name" value={draft.title} maxLength={120} onChangeText={(v) => change({ ...draft, title: v })} />
          <View style={{ gap: 4 }}>
            <Text>{draft.generation.summary}</Text>
            <Text v="small" tone="muted">About {draft.generation.estimate.totalMin} min · Warm-up {draft.generation.estimate.warmupMin} · Workout {draft.generation.estimate.mainMin} · Cooldown {draft.generation.estimate.cooldownMin}{draft.scheduledDays.length ? ` · ${draft.scheduledDays.join(', ')}` : ''}</Text>
          </View>
          {draft.generation.limitations.length + result.notes.length > 0 ? <Card alt style={{ gap: 6, borderColor: '#D9A441' }}>{[...draft.generation.limitations, ...result.notes].map((n) => <Text key={n} v="small">{n}</Text>)}</Card> : null}
          <Lines title="Why this fits you" items={draft.generation.highlights} />
          <Lines title={`Warm-up · ${draft.generation.estimate.warmupMin} min`} items={draft.generation.warmup} />
          {draft.circuit ? (
            <>
              <Text v="bodyStrong">{draft.circuit.rounds} rounds · {draft.circuit.restBetweenExercisesSec} s between stations · {draft.circuit.restBetweenRoundsSec} s between rounds</Text>
              {draft.exercises.map((ex, i) => (
                <Card key={ex.exerciseId} alt style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <FigureThumb id={ex.exerciseId} />
                    <View style={{ flex: 1 }}>
                      <Text v="bodyStrong">{i + 1}. {ex.exerciseName} · {ex.durationSec} s</Text>
                      <Text v="small" tone="muted">{needsText(exercises.find((e) => e.id === ex.exerciseId), draft.generation.input)}</Text>
                    </View>
                  </View>
                  {ex.notes ? <Text v="small">{ex.notes}</Text> : null}
                  {ex.why ? <Text v="small" tone="muted">Why: {ex.why}</Text> : null}
                  <Button title="Replace" variant="secondary" small icon="swap-horizontal" onPress={() => void openSwap(ex)} />
                </Card>
              ))}
            </>
          ) : (
            <PlanExerciseRows key={active} exercises={draft.exercises} onChange={(exs) => change(withExercises(draft, exs, exercises))} onReplace={(ex) => void openSwap(ex)} needs={(ex) => needsText(exercises.find((e) => e.id === ex.exerciseId), draft.generation.input)} />
          )}
          <Lines title={`Cooldown · ${draft.generation.estimate.cooldownMin} min`} items={draft.generation.cooldown} />
          <Lines title="How it progresses" items={[draft.generation.progression]} />
          {usage.note ? <Text v="small" tone="muted">{usage.label}. {usage.note}</Text> : null}
          <View style={{ gap: 8 }}>
            {result.sessions.length > 1 ? <Button title={`Save all ${result.sessions.length}`} icon="save-outline" loading={busy === 'save'} disabled={busy !== null} onPress={() => void save(true)} /> : null}
            <Button title={result.sessions.length > 1 ? `Save ${draft.split} only` : 'Save workout'} variant={result.sessions.length > 1 ? 'secondary' : 'primary'} loading={busy === 'save' && result.sessions.length === 1} disabled={busy !== null || !draft.title.trim()} onPress={() => void save(false)} />
            <Button title="Try another version" icon="refresh" variant="ghost" disabled={busy !== null} onPress={() => void (result.ai ? buildAI() : build(true))} />
          </View>
        </Card>
      ) : null}
      <Text v="small" tone="muted">General training guidance, not medical advice.</Text>

      <Sheet visible={!!swap} onClose={() => setSwap(null)} title={swap ? `Replace ${swap.row.exerciseName}` : undefined}>
        {swap?.options === null ? <Text tone="muted">Finding replacements…</Text> : swap?.error ? <Text tone="danger">{swap.error}</Text> : swap?.options?.length === 0 ? <Text tone="muted">Nothing else suitable trains this with your choices.</Text> : (
          swap?.options?.map((o) => (
            <ListRow key={o.exercise.exerciseId} left={<FigureThumb id={o.exercise.exerciseId} />} title={o.name} subtitle={`${o.reason} · ${draft ? needsText(exercises.find((e) => e.id === o.exercise.exerciseId), draft.generation.input) : ''}`}
              onPress={() => { if (draft) change(replaceExercise(draft, swap.row.exerciseId, o.exercise, exercises)); setSwap(null); notify(`Replaced with ${o.name}.`, 'success'); }} />
          ))
        )}
        {swap ? <Button title={`Never suggest ${swap.row.exerciseName}`} variant="ghost" small onPress={() => { const row = swap.row; void saveProfile({ workoutPrefs: { avoidExerciseIds: [...new Set([...avoided, row.exerciseId])] } }, `${row.exerciseName} will not be suggested again.`); }} /> : null}
      </Sheet>
    </Screen>
  );
}
