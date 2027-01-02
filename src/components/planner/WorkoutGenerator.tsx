import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Check, ChevronDown, Clock, Dumbbell, EyeOff, Home, Link2, Link2Off, RefreshCw, Save, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, type ApiError } from '../../utils/api';
import type { MuscleGroup, PlannedExercise, User, WorkoutPlan } from '../../types/repwise';
import {
  defaultsFromProfile, draftBody, DURATIONS, ENVIRONMENT_OPTIONS, equipLabel, equipmentFromProfile, FOCUS_OPTIONS, GEN_GOALS, GEN_MUSCLES, generateOffline, GeneratorError, HOME_EQUIPMENT, LEVELS, needsText,
  replaceExercise, WEEKDAYS, withExercises, type Environment, type GenerationResult, type GeneratorInput, type SessionDraft, type SwapOption,
} from '../../utils/workoutGen';
import { planUsage } from '../../utils/planUsage';
import { ModalSheet } from '../ModalSheet';
import { FigureThumb } from '../figure/FigureThumb';
import { SetRows } from '../workout/SetInputs';
import { bodyOnly, guideFor, plannedSets, setsLine, setsProblem, weightsLine, withSets } from '../../utils/setPlan';
import { REST_CHOICES, normalizeGroups, toggleSupersetWithNext } from '../../utils/workoutLogic';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const CARD = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]';
const SELECT = 'w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm';
const ON = 'bg-[#B7F36B] text-[#0B0D0C]';
const OFF = 'bg-black/5 dark:bg-white/5 text-[#3F4741] dark:text-[#C9CFC9]';
const GHOST = 'inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold disabled:opacity-60';
const QUIET = `inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 ${MUTED}`;
const PRIMARY = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] hover:brightness-95 disabled:opacity-60';
const ENV_ICON: Record<Environment, typeof Home> = { home_none: Home, home_equipment: Home, gym: Dumbbell };

const Chips = <T extends string>({ label, options, value, onToggle, single }: { label: string; options: Array<{ id: T; label: string }>; value: readonly T[]; onToggle: (id: T) => void; single?: boolean }) => (
  <div role={single ? 'radiogroup' : 'group'} aria-label={label} className="flex flex-wrap gap-2">
    {options.map((x) => (
      <button key={x.id} type="button" {...(single ? { role: 'radio', 'aria-checked': value.includes(x.id) } : { 'aria-pressed': value.includes(x.id) })} onClick={() => onToggle(x.id)}
        className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition ${value.includes(x.id) ? ON : OFF}`}>{x.label}</button>
    ))}
  </div>
);
const Heading: React.FC<{ children: React.ReactNode; hint?: string }> = ({ children, hint }) => (
  <div><h3 className="text-sm font-semibold">{children}</h3>{hint && <p className={`text-xs ${MUTED}`}>{hint}</p>}</div>
);
const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

/** Choose the settings, see the reasons, swap what you do not like, save. All rules run on the server (utils/workoutGen). */
export const WorkoutGenerator: React.FC<{ onSaved: (plans: WorkoutPlan[]) => void }> = ({ onSaved }) => {
  const { user, setUser, exercises, sessions, plans: savedPlans, setPlans, openExerciseDetail, integrations, openPro, openTab, notify, planLimits } = useApp();
  const usage = planUsage(savedPlans.length, user?.planTier === 'pro', planLimits.savedPlans);
  const defaults = useMemo(() => defaultsFromProfile(user?.profile), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [form, setForm] = useState(defaults);
  const [result, setResult] = useState<(GenerationResult & { ai?: boolean }) | null>(null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState<'build' | 'ai' | 'save' | null>(null);
  const [error, setError] = useState<{ message: string; field?: string; suggestions?: string[] } | null>(null);
  const [upgrade, setUpgrade] = useState<string | null>(null);
  const [swap, setSwap] = useState<{ row: PlannedExercise; options: SwapOption[] | null; error?: string } | null>(null);
  const seed = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => { setError(null); setForm((f) => ({ ...f, [k]: v })); };
  const input = (): GeneratorInput => ({ ...form, seed: seed.current });
  const home = form.environment !== 'gym';
  const savedEquipment = equipmentFromProfile(user?.profile.availableEquipment).filter((e) => e !== 'mat');
  const equipmentChanged = form.environment === 'home_equipment' && form.equipment.some((e) => e !== 'mat') && [...form.equipment].filter((e) => e !== 'mat').sort().join() !== [...savedEquipment].sort().join();
  const draft = result?.sessions[active];

  useEffect(() => setUpgrade(null), [savedPlans.length]); // a plan was deleted meanwhile: the refusal no longer applies
  useEffect(() => { if (result) resultRef.current?.focus({ preventScroll: true }); }, [result && seed.current]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = (err: unknown, fallback: string) => {
    if (err instanceof GeneratorError) return setError({ message: err.message, field: err.field, suggestions: err.suggestions });
    const data = (err as ApiError)?.data as { field?: string; suggestions?: string[] } | undefined;
    setError({ message: err instanceof Error ? err.message : fallback, field: data?.field, suggestions: data?.suggestions });
  };
  const show = (r: GenerationResult & { ai?: boolean }) => {
    setResult(r); setActive(0); setUpgrade(null);
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
  };
  const build = async (again = false) => {
    seed.current = again ? seed.current + 1 : 0;
    setBusy('build'); setError(null);
    try { show(await apiRequest<GenerationResult>('/api/plans/generate', { method: 'POST', body: JSON.stringify(input()) })); }
    catch (err) {
      if (user && !(err as ApiError)?.status && exercises.length) {
        try { show(generateOffline(input(), user, exercises, sessions, new Date().toLocaleDateString('en-CA'))); } catch (e) { fail(e, 'Could not build a workout.'); }
      } else fail(err, 'Could not build a workout.');
    } finally { setBusy(null); }
  };
  const buildAI = async () => {
    setBusy('ai'); setError(null);
    try { const r = await apiRequest<{ sessions: SessionDraft[]; notes: string[] }>('/api/ai/workout-plan', { method: 'POST', body: JSON.stringify(input()) }); show({ ...r, ai: true }); }
    catch (err) { fail(err, 'The AI planner is not available right now.'); } finally { setBusy(null); }
  };
  const change = (next: SessionDraft) => setResult((r) => (r ? { ...r, sessions: r.sessions.map((s, i) => (i === active ? next : s)) } : r));
  const edit = (idx: number, next: PlannedExercise) => draft && change(withExercises(draft, draft.exercises.map((e, i) => (i === idx ? next : e)), exercises));
  const [openRow, setOpenRow] = useState<string | null>(null);
  const link = (idx: number) => {
    if (!draft) return;
    const g = toggleSupersetWithNext(draft.exercises.map((e) => e.supersetGroup), idx);
    change(withExercises(draft, draft.exercises.map(({ supersetGroup: _g, ...e }, i) => (g[i] ? { ...e, supersetGroup: g[i] } : e)), exercises));
  };
  const openSwap = async (row: PlannedExercise) => {
    if (!draft) return;
    setSwap({ row, options: null });
    try {
      const r = await apiRequest<{ options: SwapOption[] }>('/api/plans/swap-options', { method: 'POST', body: JSON.stringify({ input: draft.generation.input, exercises: draft.exercises, replaceId: row.exerciseId }) });
      setSwap((s) => (s?.row.exerciseId === row.exerciseId ? { row, options: r.options } : s));
    } catch (err) { setSwap((s) => (s ? { ...s, options: [], error: err instanceof Error ? err.message : 'Could not load replacements.' } : s)); }
  };
  const applySwap = (o: SwapOption) => {
    if (!draft || !swap) return;
    change(replaceExercise(draft, swap.row.exerciseId, o.exercise, exercises));
    setSwap(null);
    notify(`${swap.row.exerciseName} replaced with ${o.name}.`, 'success');
  };
  const saveProfile = async (body: object, message: string) => {
    try { setUser((await apiRequest<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) })).user); notify(message, 'success'); }
    catch (err) { notify(err instanceof Error ? err.message : 'Could not save.', 'error'); }
  };
  const saveEquipment = () => {
    // Anything saved that this list does not cover (gym machines, body weight) stays in the profile.
    const other = (user?.profile.availableEquipment ?? []).filter((s) => !HOME_EQUIPMENT.some((e) => e.id !== 'mat' && e.match.test(s.trim())));
    return saveProfile({ availableEquipment: [...other, ...form.equipment.map(equipLabel).filter((l) => !other.includes(l))] }, 'Home equipment saved to your profile.');
  };
  const hide = async (row: PlannedExercise) => {
    const list = user?.profile.workoutPrefs?.avoidExerciseIds ?? [];
    await saveProfile({ workoutPrefs: { avoidExerciseIds: [...new Set([...list, row.exerciseId])] } }, `${row.exerciseName} will not be suggested again.`);
    void openSwap(row);
  };
  const save = async (all: boolean) => {
    if (!result || !draft) return;
    const bad = (all ? result.sessions : [draft]).flatMap((d) => d.exercises).map((e) => setsProblem(e.exerciseName, plannedSets(e))).find(Boolean);
    if (bad) return notify(bad, 'error');
    setBusy('save'); setUpgrade(null);
    try {
      const plans = (all ? result.sessions : [draft]).map((d) => { const g = normalizeGroups(d.exercises.map((e) => e.supersetGroup)); return draftBody({ ...d, exercises: d.exercises.map(({ supersetGroup: _g, ...e }, i) => (g[i] ? { ...e, supersetGroup: g[i] } : e)) }); });
      const r = await apiRequest<{ plans: WorkoutPlan[] }>('/api/plans/batch', { method: 'POST', body: JSON.stringify({ plans }) });
      setPlans((prev) => [...r.plans, ...prev.filter((p) => !r.plans.some((n) => n.id === p.id))]);
      notify(r.plans.length > 1 ? `${r.plans.length} workouts saved.` : 'Workout saved.', 'success');
      const left = result.sessions.filter((s) => s !== draft);
      if (all || !left.length) setResult(null); else { setResult({ ...result, sessions: left }); setActive(0); }
      onSaved(r.plans);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save this workout.';
      if ((err as ApiError)?.data?.upgradeRequired) setUpgrade(message); else notify(message, 'error');
    } finally { setBusy(null); }
  };
  const notes = user?.profile.limitations?.trim();
  const avoided = user?.profile.workoutPrefs?.avoidExerciseIds ?? [];

  return (
    <div className="space-y-6">
      <section aria-labelledby="gen-title" className={`${CARD} space-y-6 p-4 sm:p-6`}>
        <div>
          <h2 id="gen-title" className="font-display text-lg font-bold">Build a workout</h2>
          <p className={`text-xs ${MUTED}`}>Filled in from your profile. Change anything for this workout only.</p>
        </div>

        <div className="space-y-2.5">
          <Heading>Where will you train?</Heading>
          <div role="radiogroup" aria-label="Where will you train?" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ENVIRONMENT_OPTIONS.map((x) => {
              const Icon = ENV_ICON[x.id], on = form.environment === x.id;
              return (
                <button key={x.id} type="button" role="radio" aria-checked={on} onClick={() => set('environment', x.id)}
                  className={`flex min-h-[60px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left ${on ? 'border-[#5c8f1d] bg-[#B7F36B]/15 dark:border-[#B7F36B]' : 'border-black/12 dark:border-white/12'}`}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{x.title}</span><span className={`block text-xs ${on ? 'text-[#3F4741] dark:text-[#C9CFC9]' : MUTED}`}>{x.body}</span></span>
                  {on && <Check className="h-4 w-4 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {form.environment === 'home_equipment' && (
          <div className="space-y-2.5">
            <Heading hint="Only exercises that work with these will be used.">What do you have at home?</Heading>
            <Chips label="Home equipment" options={HOME_EQUIPMENT.map((e) => ({ id: e.id, label: e.label }))} value={form.equipment} onToggle={(id) => set('equipment', toggle(form.equipment, id))} />
            {error?.field === 'equipment' && <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">{error.message}</p>}
            {equipmentChanged && <button type="button" onClick={saveEquipment} className="min-h-[44px] text-xs font-semibold underline underline-offset-4">Save this as my home equipment</button>}
          </div>
        )}
        {home && (
          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input type="checkbox" checked={form.surfaces} onChange={(e) => set('surfaces', e.target.checked)} className="h-5 w-5 accent-[#5c8f1d]" />
            <span>I can use a chair, wall, sofa or stair <span className={`block text-xs ${MUTED}`}>Each exercise that needs one will say so.</span></span>
          </label>
        )}

        <div className="space-y-2.5">
          <Heading>What do you want to train?</Heading>
          <Chips single label="Workout type" options={FOCUS_OPTIONS} value={[form.focus]} onToggle={(id) => set('focus', id)} />
        </div>
        <div className="space-y-2.5">
          <Heading hint={form.focus === 'Custom' ? 'Choose up to 5.' : 'Optional. These get extra work when they fit the workout.'}>{form.focus === 'Custom' ? 'Muscles to train' : 'Focus muscles'}</Heading>
          <Chips label={form.focus === 'Custom' ? 'Muscles to train' : 'Focus muscles'} options={GEN_MUSCLES.map((m) => ({ id: m, label: m }))} value={form.targetMuscles} onToggle={(m: MuscleGroup) => set('targetMuscles', toggle(form.targetMuscles, m))} />
          {error?.field === 'targetMuscles' && <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">{error.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className="space-y-1.5"><span className={`text-xs font-medium ${MUTED}`}>Goal</span>
            <select value={form.goal} onChange={(e) => set('goal', e.target.value as typeof form.goal)} className={SELECT}>{GEN_GOALS.map((g) => <option key={g}>{g}</option>)}</select></label>
          <label className="space-y-1.5"><span className={`text-xs font-medium ${MUTED}`}>Level</span>
            <select value={form.level} onChange={(e) => set('level', e.target.value as typeof form.level)} className={SELECT}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></label>
          <label className="space-y-1.5"><span className={`text-xs font-medium ${MUTED}`}>Time</span>
            <select value={form.durationMin} onChange={(e) => set('durationMin', Number(e.target.value))} className={SELECT}>{[...new Set([...DURATIONS, form.durationMin])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label>
          <label className="space-y-1.5"><span className={`text-xs font-medium ${MUTED}`}>Days a week</span>
            <select value={form.days.length || form.daysPerWeek} disabled={form.days.length > 0} onChange={(e) => set('daysPerWeek', Number(e.target.value))} className={`${SELECT} disabled:opacity-60`}>{[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
        </div>

        <details className="group rounded-xl border border-black/10 dark:border-white/10">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 text-sm font-semibold">Training days and limits <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" /></summary>
          <div className="space-y-4 border-t border-black/8 p-3.5 dark:border-white/8">
            <div className="space-y-2"><Heading hint="Leave empty to spread them for you.">Days you train</Heading><Chips label="Days you train" options={WEEKDAYS.map((d) => ({ id: d, label: d }))} value={form.days} onToggle={(d) => set('days', toggle(form.days, d))} /></div>
            <label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" checked={form.lowImpact} onChange={(e) => set('lowImpact', e.target.checked)} className="h-5 w-5 accent-[#5c8f1d]" /><span>No jumping <span className={`block text-xs ${MUTED}`}>Quieter and easier on the joints.</span></span></label>
            <p className="text-sm">{notes ? <>Notes in your profile: “{notes}”. Movements that conflict with them are left out.</> : 'No injuries or limits are noted in your profile.'} <button type="button" onClick={() => openTab('profile')} className="min-h-[44px] font-semibold underline underline-offset-4">Edit in profile</button></p>
            {avoided.length > 0 && (
              <div className="space-y-2"><Heading>Hidden exercises</Heading>
                <div className="flex flex-wrap gap-2">{avoided.map((id) => { const name = exercises.find((e) => e.id === id)?.name ?? id; return <button key={id} type="button" aria-label={`Allow ${name} again`} onClick={() => saveProfile({ workoutPrefs: { avoidExerciseIds: avoided.filter((x) => x !== id) } }, `${name} can be suggested again.`)} className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${OFF}`}>{name} · Allow again</button>; })}</div></div>
            )}
          </div>
        </details>

        {error && error.field !== 'equipment' && error.field !== 'targetMuscles' && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div><p>{error.message}</p>{error.suggestions?.length ? <ul className="mt-1 list-disc pl-4 text-xs">{error.suggestions.map((s) => <li key={s}>{s}</li>)}</ul> : null}</div>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <button type="button" onClick={() => build()} disabled={busy !== null} className={PRIMARY}>{busy === 'build' ? 'Building…' : 'Build my workout'}</button>
          {integrations.geminiConfigured && <button type="button" onClick={buildAI} disabled={busy !== null} className={`${GHOST} justify-center`}><Sparkles className="h-4 w-4" aria-hidden="true" />{busy === 'ai' ? 'Choosing…' : 'Let REPWISE AI choose'}</button>}
        </div>
        <p className={`text-xs ${MUTED}`}>General training guidance, not medical advice.</p>
      </section>

      {result && draft && (
        <section ref={resultRef} tabIndex={-1} aria-label="Your workout" className={`${CARD} scroll-mt-24 space-y-5 border-[#5c8f1d]/50 p-4 focus:outline-none dark:border-[#B7F36B]/50 sm:p-6`}>
          {result.sessions.length > 1 && (
            <div role="group" aria-label="Workouts in this split" className="flex flex-wrap gap-2">
              {result.sessions.map((s, i) => <button key={s.split + i} type="button" aria-pressed={i === active} onClick={() => setActive(i)} className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold ${i === active ? ON : OFF}`}>{s.split}{s.scheduledDays.length ? ` · ${s.scheduledDays.join(', ')}` : ''}</button>)}
            </div>
          )}
          <div className="space-y-1.5">
            <input type="text" value={draft.title} maxLength={120} aria-label="Workout name" onChange={(e) => change({ ...draft, title: e.target.value })} className="w-full border-b border-transparent bg-transparent font-display text-xl font-bold focus:border-[#B7F36B] focus:outline-none" />
            <p className="text-sm">{draft.generation.summary}</p>
            <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${MUTED}`}><Clock className="h-3.5 w-3.5" aria-hidden="true" /><span className="font-semibold text-[#111412] dark:text-[#F4F6F2]">About {draft.generation.estimate.totalMin} min</span><span>Warm-up {draft.generation.estimate.warmupMin}</span><span>Workout {draft.generation.estimate.mainMin}</span><span>Cooldown {draft.generation.estimate.cooldownMin}</span>{draft.scheduledDays.length > 0 && <span>{draft.scheduledDays.join(', ')}</span>}</p>
          </div>

          {[...draft.generation.limitations, ...result.notes].length > 0 && (
            <ul className="space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm">{[...draft.generation.limitations, ...result.notes].map((n) => <li key={n}>{n}</li>)}</ul>
          )}
          <details open className="group rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 text-sm font-semibold">Why this fits you <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" /></summary>
            <ul className="space-y-1.5 px-3.5 pb-3.5 text-sm">{draft.generation.highlights.map((h) => <li key={h} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" /><span>{h}</span></li>)}</ul>
          </details>

          <div><h3 className="text-sm font-semibold">Warm-up · {draft.generation.estimate.warmupMin} min</h3><ul className={`mt-1 space-y-1 text-sm ${MUTED}`}>{draft.generation.warmup.map((w) => <li key={w}>{w}</li>)}</ul></div>

          {draft.circuit && <p className="text-sm font-semibold">{draft.circuit.rounds} rounds · {draft.circuit.restBetweenExercisesSec} s between stations · {draft.circuit.restBetweenRoundsSec} s between rounds</p>}
          <ol className="divide-y divide-black/8 dark:divide-white/8">
            {draft.exercises.map((ex, i) => {
              const linked = !!ex.supersetGroup && draft.exercises[i + 1]?.supersetGroup === ex.supersetGroup, cat = exercises.find((e) => e.id === ex.exerciseId);
              return (
                <li key={ex.exerciseId} className={`space-y-2.5 py-4 ${ex.supersetGroup ? 'border-l-4 border-l-[#B7F36B] pl-3' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 basis-52 items-start gap-3">
                      <FigureThumb exercise={cat} />
                      <div className="min-w-0">
                        <button type="button" onClick={() => openExerciseDetail(ex.exerciseId)} className="min-h-[28px] text-left font-display text-base font-bold underline-offset-4 hover:underline">{i + 1}. {ex.exerciseName}</button>
                        <p className={`text-xs ${MUTED}`}>{ex.targetMuscles.join(' · ')} · {needsText(cat, draft.generation.input)}{weightsLine(ex) ? ` · ${weightsLine(ex)}` : ''}</p>
                      </div>
                    </div>
                    {draft.kind === 'circuit' ? <p className="font-mono-tabular text-sm font-semibold">{ex.durationSec} s</p> : (
                      <button type="button" aria-expanded={openRow === ex.exerciseId} onClick={() => setOpenRow(openRow === ex.exerciseId ? null : ex.exerciseId)} aria-label={`Change sets, reps and weight of ${ex.exerciseName}. Now ${setsLine(ex)}`} className={`${GHOST} font-mono-tabular`}>
                        <span>{setsLine(ex)}</span><ChevronDown className={`h-4 w-4 transition ${openRow === ex.exerciseId ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {openRow === ex.exerciseId && draft.kind !== 'circuit' && (
                    <div className="max-w-md space-y-3 rounded-xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
                      <SetRows name={ex.exerciseName} rows={plannedSets(ex)} guide={guideFor(ex, cat?.recommendedReps)} equipment={cat?.equipment} weighted={!bodyOnly(cat?.equipment)} onChange={(rows) => edit(i, withSets(ex, rows, guideFor(ex, cat?.recommendedReps)))} />
                      <label className={`flex items-center justify-between gap-3 text-xs ${MUTED}`}>Rest between sets
                        <select value={ex.restSec} aria-label={`Rest for ${ex.exerciseName}`} onChange={(e) => edit(i, { ...ex, restSec: Number(e.target.value) })} className={`${SELECT} !w-auto`}>{[...new Set([...REST_CHOICES, ex.restSec])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n} s</option>)}</select></label>
                    </div>
                  )}
                  {ex.notes && <p className="text-sm">{ex.notes}</p>}
                  {ex.why && <p className={`text-sm ${MUTED}`}><span className="font-semibold">Why: </span>{ex.why}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => openSwap(ex)} aria-label={`Replace ${ex.exerciseName}`} className={GHOST}><ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />Replace</button>
                    <button type="button" onClick={() => hide(ex)} aria-label={`Never suggest ${ex.exerciseName}`} className={QUIET}><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />Never suggest</button>
                    {draft.kind !== 'circuit' && i < draft.exercises.length - 1 && <button type="button" aria-pressed={linked} aria-label={linked ? `Unlink ${ex.exerciseName} from the next exercise` : `Superset ${ex.exerciseName} with the next exercise`} onClick={() => link(i)} className={QUIET}>{linked ? <Link2Off className="h-3.5 w-3.5" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}{linked ? 'Unlink superset' : 'Superset with next'}</button>}
                  </div>
                </li>
              );
            })}
          </ol>

          <div><h3 className="text-sm font-semibold">Cooldown · {draft.generation.estimate.cooldownMin} min</h3><ul className={`mt-1 space-y-1 text-sm ${MUTED}`}>{draft.generation.cooldown.map((w) => <li key={w}>{w}</li>)}</ul></div>
          <div><h3 className="text-sm font-semibold">How it progresses</h3><p className={`mt-1 text-sm ${MUTED}`}>{draft.generation.progression}</p></div>
          <details className="group rounded-xl border border-black/10 dark:border-white/10">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 text-sm font-semibold">Checks this workout passed <ChevronDown className="h-4 w-4 transition group-open:rotate-180" aria-hidden="true" /></summary>
            <ul className="space-y-1.5 px-3.5 pb-3.5 text-sm">{draft.generation.checks.map((c) => <li key={c.id}><span className="font-semibold">{c.label}.</span> {c.id === 'duration' ? `About ${draft.generation.estimate.totalMin} of the ${draft.generation.input.durationMin} minutes you chose.` : c.detail}</li>)}</ul>
          </details>

          {usage.note && !upgrade && <p className={`text-xs ${MUTED}`}><span className="font-semibold">{usage.label}.</span> {usage.note}</p>}
          {upgrade && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#5c8f1d]/50 bg-[#B7F36B]/10 p-4 dark:border-[#B7F36B]/50"><p className="flex-1 basis-60 text-sm">{upgrade}</p><button type="button" onClick={() => openPro('saved_plans')} className={PRIMARY}>See what Pro adds</button></div>}
          <div className="flex flex-wrap gap-2.5 border-t border-black/8 pt-4 dark:border-white/8">
            {result.sessions.length > 1 && <button type="button" onClick={() => save(true)} disabled={busy !== null} className={PRIMARY}><Save className="h-4 w-4" aria-hidden="true" />{busy === 'save' ? 'Saving…' : `Save all ${result.sessions.length}`}</button>}
            <button type="button" onClick={() => save(false)} disabled={busy !== null || !draft.title.trim()} className={result.sessions.length > 1 ? GHOST : PRIMARY}>{result.sessions.length === 1 && <Save className="h-4 w-4" aria-hidden="true" />}{busy === 'save' ? 'Saving…' : result.sessions.length > 1 ? `Save ${draft.split} only` : 'Save workout'}</button>
            <button type="button" onClick={() => (result.ai ? buildAI() : build(true))} disabled={busy !== null} className={GHOST}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Try another version</button>
          </div>
        </section>
      )}

      {swap && (
        <ModalSheet title={`Replace ${swap.row.exerciseName}`} description="These follow the same rules as the rest of your workout." onClose={() => setSwap(null)}>
          {swap.options === null ? <p role="status" className="text-sm">Finding replacements…</p> : swap.error ? <p role="alert" className="text-sm">{swap.error}</p> : swap.options.length === 0 ? <p className="text-sm">Nothing else suitable trains this with your choices.</p> : (
            <ul className="space-y-2">
              {swap.options.map((o) => (
                <li key={o.exercise.exerciseId}><button type="button" onClick={() => applySwap(o)} className="flex w-full items-center gap-3 rounded-xl border border-black/12 p-2.5 text-left hover:border-[#5c8f1d] dark:border-white/12 dark:hover:border-[#B7F36B]">
                  <FigureThumb id={o.exercise.exerciseId} />
                  <span className="min-w-0"><span className="block font-semibold">{o.name}</span>
                  <span className={`block text-xs ${MUTED}`}>{o.reason} · {needsText(exercises.find((e) => e.id === o.exercise.exerciseId), draft!.generation.input)} · {o.exercise.durationSec ? `${o.exercise.durationSec} s` : `${o.exercise.sets} × ${o.exercise.reps}`}</span></span>
                </button></li>
              ))}
            </ul>
          )}
        </ModalSheet>
      )}
    </div>
  );
};
