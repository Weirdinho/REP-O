import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, History, Link2, Link2Off, Plus, Save, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Exercise, PlannedExercise, WorkoutPlan } from '../../types/repwise';
import { apiRequest, type ApiError } from '../../utils/api';
import { moveItem } from '../../utils/circuitLogic';
import { restFor } from '../../utils/exercisePrefs';
import { planUsage } from '../../utils/planUsage';
import { plannedRest } from '../../utils/preferences';
import { MAX_EXERCISES, bodyOnly, guideFor, planDraftKey, planMinutes, planName, plannedSets, readPlanDraft, setsLine, setsProblem, weightsLine, withSets, type PlanDraft } from '../../utils/setPlan';
import { browserStorage } from '../../utils/workoutDraft';
import { REST_CHOICES, buildPreviousMap, normalizeGroups, toggleSupersetWithNext } from '../../utils/workoutLogic';
import { ExercisePickerModal } from '../circuit/ExercisePickerModal';
import { FigureThumb } from '../figure/FigureThumb';
import { SetRows } from '../workout/SetInputs';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const GHOST = 'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold disabled:opacity-40';
const PRIMARY = 'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C] disabled:opacity-60';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Item = PlannedExercise & { uid: string };
let counter = 0;
const withUid = (x: PlannedExercise): Item => ({ ...x, uid: `pe-${Date.now().toString(36)}-${counter++}` });
const bare = ({ uid: _u, ...x }: Item): PlannedExercise => x;
const clock = (sec: number) => (sec < 60 ? `${sec} s` : sec % 60 ? `${Math.floor(sec / 60)} min ${sec % 60} s` : `${sec / 60} min`);
const regroup = (list: Item[]): Item[] => { const g = normalizeGroups(list.map((e) => e.supersetGroup)); return list.map(({ supersetGroup: _g, ...e }, i) => (g[i] ? { ...e, supersetGroup: g[i] } : e)); };

/**
 * A strength workout put together by hand: pick the exercises, tap the number of sets, set repetitions and weight for each set. Everything
 * typed here is kept on this device until it is saved, so leaving the page loses nothing.
 */
export const PlanEditor: React.FC<{ initial?: WorkoutPlan | null; onDone: (plan: WorkoutPlan | null) => void }> = ({ initial, onDone }) => {
  const { user, exercises, sessions, plans, setPlans, notify, openPro, planLimits } = useApp();
  const storage = useMemo(() => browserStorage(), []), key = planDraftKey(user?.id ?? '', initial?.id);
  const [found] = useState<PlanDraft | null>(() => {
    try { const d = readPlanDraft(storage?.getItem(key)); return d && (d.planId ?? '') === (initial?.id ?? '') ? d : null; } catch { return null; }
  });
  const [restored, setRestored] = useState(!!found);
  const [title, setTitle] = useState(found?.title ?? initial?.title ?? '');
  const [days, setDays] = useState<string[]>(found?.days ?? initial?.scheduledDays ?? []);
  const [items, setItems] = useState<Item[]>(() => (found?.items ?? initial?.exercises ?? []).map(withUid));
  const [openId, setOpenId] = useState<string | null>(() => items[found?.open ?? 0]?.uid ?? null);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState<string | null>(null);
  const [rest, setRest] = useState<Record<string, number>>({});
  const dirty = useRef(!!found), root = useRef<HTMLElement>(null), focusId = useRef<string | null>(null);
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const previous = useMemo(() => buildPreviousMap(sessions), [sessions]);

  useEffect(() => { apiRequest<{ rest?: Record<string, number> }>('/api/exercises/prefs').then((r) => r.rest && setRest(r.rest)).catch(() => undefined); }, []);
  useEffect(() => { if (initial) root.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focusId.current) { document.getElementById(focusId.current)?.focus(); focusId.current = null; } }, [items, openId]);

  const forget = () => { dirty.current = false; try { storage?.removeItem(key); } catch { /* private window */ } };
  // Written straight away, not on a timer: a phone may close the page at any moment.
  useEffect(() => {
    if (!dirty.current) return;
    const open = items.findIndex((x) => x.uid === openId);
    try {
      if (!items.length && !title.trim()) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify({ v: 1, ...(initial ? { planId: initial.id } : {}), title, days, items: items.map(bare), ...(open >= 0 ? { open } : {}), savedAt: Date.now() } satisfies PlanDraft));
    } catch { /* full or blocked storage: the editor still works */ }
  }, [items, title, days, openId]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (fn: (list: Item[]) => Item[]) => { dirty.current = true; setError(null); setItems(fn); };
  const patch = (uid: string, fn: (x: Item) => Item) => change((list) => list.map((x) => (x.uid === uid ? fn(x) : x)));
  const startOver = () => {
    forget(); setRestored(false); setError(null); setUpgrade(null);
    const list = (initial?.exercises ?? []).map(withUid);
    setTitle(initial?.title ?? ''); setDays(initial?.scheduledDays ?? []); setItems(list); setOpenId(list[0]?.uid ?? null);
  };
  const add = (list: Exercise[]) => {
    const fresh = list.slice(0, MAX_EXERCISES - items.length).map((ex) => withUid({
      exerciseId: ex.id, exerciseName: ex.name, targetMuscles: [ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)],
      sets: ex.recommendedSets || 3, reps: ex.recommendedReps, restSec: restFor(rest, ex.id, plannedRest(user?.profile.workoutPrefs, ex.recommendedRestSec)),
    }));
    change((x) => [...x, ...fresh]);
    setPicker(false);
    if (fresh[0]) { setOpenId(fresh[0].uid); focusId.current = `${fresh[0].uid}-head`; }
  };
  const move = (i: number, dir: -1 | 1) => {
    const to = i + dir, edge = to === 0 || to === items.length - 1;
    focusId.current = `${items[i].uid}-${edge ? (dir < 0 ? 'down' : 'up') : dir < 0 ? 'up' : 'down'}`;
    change((list) => regroup(moveItem(list, i, to)));
  };
  const remove = (x: Item) => {
    const i = items.indexOf(x), next = items[i + 1] ?? items[i - 1];
    change((list) => regroup(list.filter((y) => y.uid !== x.uid)));
    if (openId === x.uid) setOpenId(next?.uid ?? null);
    focusId.current = next ? `${next.uid}-head` : 'plan-add';
  };
  const link = (i: number) => change((list) => { const g = toggleSupersetWithNext(list.map((e) => e.supersetGroup), i); return list.map(({ supersetGroup: _g, ...e }, j) => (g[j] ? { ...e, supersetGroup: g[j] } : e)); });

  const save = async () => {
    setUpgrade(null);
    const bad = items.map((x) => ({ x, why: setsProblem(x.exerciseName, plannedSets(x)) })).find((r) => r.why);
    if (!items.length) return setError('Add at least one exercise.');
    if (bad) { setOpenId(bad.x.uid); return setError(bad.why); }
    setError(null); setSaving(true);
    try {
      const body = {
        title: title.trim() || planName(items), kind: 'strength', split: initial?.split ?? 'Custom', source: initial?.source ?? 'custom',
        goal: initial?.goal ?? user?.profile.goal, experience: initial?.experience ?? user?.profile.experience, location: initial?.location ?? user?.profile.location,
        durationMin: planMinutes(items), scheduledDays: DAYS.filter((d) => days.includes(d)), exercises: regroup(items).map(bare),
      };
      const { plan } = await apiRequest<{ plan: WorkoutPlan }>(initial ? `/api/plans/${initial.id}` : '/api/plans', { method: initial ? 'PUT' : 'POST', body: JSON.stringify(body) });
      setPlans((prev) => (initial ? prev.map((p) => (p.id === plan.id ? plan : p)) : [plan, ...prev]));
      forget();
      notify(initial ? 'Changes saved.' : 'Workout saved.', 'success');
      if (!initial) startOver();
      onDone(plan);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save this workout.';
      if ((err as ApiError)?.data?.upgradeRequired) setUpgrade(message); else setError(message);
    } finally { setSaving(false); }
  };

  const usage = initial ? null : planUsage(plans.length, user?.planTier === 'pro', planLimits.savedPlans);
  // A plan was deleted meanwhile: the refusal no longer applies.
  useEffect(() => setUpgrade(null), [plans.length]);
  return (
    <section ref={root} aria-labelledby="pe-title" className="scroll-mt-24 space-y-5 rounded-2xl border border-black/10 bg-white p-3 min-[360px]:p-4 sm:p-6 dark:border-white/10 dark:bg-[#151917]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="pe-title" className="font-display text-lg font-bold">{initial ? 'Edit workout' : 'Make your own workout'}</h2>
          <p className={`text-xs ${MUTED}`}>Kept on this device until you save.</p>
        </div>
        {initial && <button type="button" onClick={() => { forget(); onDone(null); }} aria-label="Cancel editing" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/12 dark:border-white/12"><X className="h-4 w-4" aria-hidden="true" /></button>}
      </div>

      {restored && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/4 px-3 py-1.5 text-sm dark:bg-white/5">
          <span>{initial ? 'Your unsaved changes are back.' : 'Your unfinished workout is back.'}</span>
          <button type="button" onClick={startOver} className="min-h-[44px] px-2 text-xs font-semibold underline underline-offset-4">{initial ? 'Undo the changes' : 'Start over'}</button>
        </div>
      )}
      {usage?.note && !upgrade && <p className={`text-xs ${MUTED}`}><span className="font-semibold">{usage.label}.</span> {usage.note}</p>}

      {items.length > 0 && (
        <ol className="space-y-2.5">
          {items.map((x, i) => {
            const cat = byId.get(x.exerciseId), open = x.uid === openId, rows = plannedSets(x), guide = guideFor(x, cat?.recommendedReps);
            const linked = !!x.supersetGroup && items[i + 1]?.supersetGroup === x.supersetGroup, weights = weightsLine(x);
            const last = previous.get(x.exerciseId)?.sets.filter((s) => s.type !== 'warmup' && s.reps > 0).slice(0, 20);
            const redo = last?.length ? withSets(bare(x), last.map((s) => ({ reps: s.reps, ...(s.weightKg > 0 || !bodyOnly(cat?.equipment) ? { weightKg: s.weightKg } : {}) })), guide) : null;
            const choices = [...new Set([...REST_CHOICES, x.restSec])].sort((a, b) => a - b);
            return (
              <li key={x.uid} className={`rounded-xl border ${open ? 'border-[#5c8f1d] dark:border-[#B7F36B]/60' : 'border-black/10 dark:border-white/10'} ${x.supersetGroup ? 'border-l-4 !border-l-[#B7F36B]' : ''}`}>
                <h3>
                  <button id={`${x.uid}-head`} type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : x.uid)} className="flex min-h-[56px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
                    <FigureThumb exercise={cat} size={48} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-display text-sm font-bold">{i + 1}. {x.exerciseName}</span>
                      <span className={`block font-mono-tabular text-xs ${MUTED}`}>{setsLine(x)}{weights ? ` · ${weights}` : ''}{x.supersetGroup ? ' · superset' : ''}</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                </h3>
                {open && (
                  <div className="space-y-4 border-t border-black/8 p-3 dark:border-white/8">
                    {redo && (
                      <button type="button" onClick={() => patch(x.uid, (y) => ({ ...redo, restSec: y.restSec, uid: y.uid }))} className={`${GHOST} w-full !justify-start py-2 text-left`}>
                        <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0">Use last time <span className={`block font-mono-tabular font-medium ${MUTED}`}>{setsLine(redo)}{weightsLine(redo) ? ` · ${weightsLine(redo)}` : ''}</span></span>
                      </button>
                    )}
                    <SetRows key={x.uid} name={x.exerciseName} rows={rows} guide={guide} equipment={cat?.equipment} last={last} weighted={!bodyOnly(cat?.equipment)}
                      onChange={(next) => patch(x.uid, (y) => ({ ...withSets(y, next, guide), uid: y.uid }))} />
                    <label className={`flex max-w-lg items-center justify-between gap-3 text-xs ${MUTED}`}>
                      <span>Rest between sets</span>
                      <select value={x.restSec} onChange={(e) => { const restSec = Number(e.target.value); patch(x.uid, (y) => ({ ...y, restSec })); }} className="min-h-[44px] rounded-xl border border-black/12 bg-white px-3 font-mono-tabular text-sm text-[#111412] dark:border-white/12 dark:bg-[#151917] dark:text-[#F4F6F2]">
                        {choices.map((s) => <option key={s} value={s}>{clock(s)}</option>)}
                      </select>
                    </label>
                    <div className="flex items-center gap-1.5 border-t border-black/8 pt-3 min-[360px]:gap-2 dark:border-white/8">
                      <button id={`${x.uid}-up`} type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${x.exerciseName} up`} className={`${GHOST} w-11 !px-0`}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
                      <button id={`${x.uid}-down`} type="button" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${x.exerciseName} down`} className={`${GHOST} w-11 !px-0`}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
                      {i < items.length - 1 && <button type="button" aria-pressed={linked} aria-label={linked ? `Unlink ${x.exerciseName} from the next exercise` : `Superset ${x.exerciseName} with the next exercise`} onClick={() => link(i)} className={`${GHOST} max-[359px]:!px-2`}>{linked ? <Link2Off className="h-3.5 w-3.5" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}{linked ? 'Unlink' : 'Superset'}</button>}
                      <button type="button" onClick={() => remove(x)} aria-label={`Remove ${x.exerciseName}`} className={`${GHOST} ml-auto w-11 !px-0 text-red-600 dark:text-red-300`}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                    </div>
                    {i < items.length - 1 && <button type="button" onClick={() => { setOpenId(items[i + 1].uid); focusId.current = `${items[i + 1].uid}-head`; }} className={`${GHOST} w-full`}><Check className="h-4 w-4" aria-hidden="true" />Next: {items[i + 1].exerciseName}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <button id="plan-add" type="button" disabled={items.length >= MAX_EXERCISES} onClick={() => setPicker(true)} className={items.length ? `${GHOST} w-full` : `${PRIMARY} w-full`}><Plus className="h-4 w-4" aria-hidden="true" />{items.length ? 'Add more exercises' : 'Choose exercises'}</button>

      {items.length > 0 && (
        <>
          <label className="block space-y-1.5"><span className={`text-xs font-medium ${MUTED}`}>Name</span>
            <input type="text" value={title} maxLength={120} placeholder={planName(items)} onChange={(e) => { dirty.current = true; setTitle(e.target.value); }} className="min-h-[44px] w-full rounded-xl border border-black/12 bg-transparent px-3 text-sm font-semibold placeholder:font-normal focus:border-[#B7F36B] focus:outline-none dark:border-white/12" /></label>
          <fieldset className="space-y-1.5"><legend className={`mb-1.5 text-xs font-medium ${MUTED}`}>Days (optional)</legend>
            <div className="grid grid-cols-7 gap-1">{DAYS.map((d) => <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => { dirty.current = true; setDays((p) => (p.includes(d) ? p.filter((y) => y !== d) : [...p, d])); }} className={`min-h-[44px] min-w-0 rounded-lg text-xs font-semibold ${days.includes(d) ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'bg-black/5 text-[#3F4741] dark:bg-white/[0.07] dark:text-[#C9CFC9]'}`}>{d}</button>)}</div></fieldset>
        </>
      )}

      {upgrade && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#5c8f1d]/50 bg-[#B7F36B]/10 p-4 dark:border-[#B7F36B]/50"><p className="flex-1 basis-60 text-sm">{upgrade}</p><button type="button" onClick={() => openPro('saved_plans')} className={PRIMARY}>See what Pro adds</button></div>}
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 pt-4 dark:border-white/8">
          <p className={`font-mono-tabular text-xs ${MUTED}`}>{items.length} {items.length === 1 ? 'exercise' : 'exercises'} · {items.reduce((t, x) => t + x.sets, 0)} sets · about {planMinutes(items)} min</p>
          <button type="button" onClick={save} disabled={saving} className={`${PRIMARY} max-sm:w-full`}><Save className="h-4 w-4" aria-hidden="true" />{saving ? 'Saving…' : initial ? 'Save changes' : 'Save workout'}</button>
        </div>
      )}
      {picker && <ExercisePickerModal into="workout" usedIds={items.map((x) => x.exerciseId)} onPickMany={add} onClose={() => setPicker(false)} />}
    </section>
  );
};
