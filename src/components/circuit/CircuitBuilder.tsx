import { fromW, toW, wUnit } from '../../utils/units';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import {
  CIRCUIT_LIMITS,
  INTENSITIES,
  buildPlanBody,
  clampInt,
  estimateCircuitSeconds,
  formatEstimate,
  moveItem,
  stationsFromPlan,
  validateCircuitDraft,
  type Station,
  type StationMode,
} from '../../utils/circuitLogic';
import { ExercisePickerModal } from './ExercisePickerModal';
import type { ApiError } from '../../utils/api';
import type { CircuitIntensity, Exercise, WorkoutPlan } from '../../types/repwise';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MODES: Array<{ id: StationMode; label: string }> = [
  { id: 'reps', label: 'Reps' },
  { id: 'time', label: 'Seconds' },
  { id: 'distance', label: 'Metres' },
];

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none';
const labelCls = 'text-xs font-medium text-[#5A635C] dark:text-[#929B94]';

interface DraftStation extends Station {
  uid: string;
}
let uidCounter = 0;
const uid = () => `st-${Date.now().toString(36)}-${uidCounter++}`;

const num = (v: string): number => (v === '' ? 0 : Number(v));

export const CircuitBuilder: React.FC<{
  /** Existing circuit to edit (PUT). Omit to create a new one (POST). */
  initial?: WorkoutPlan | null;
  onDone: (plan: WorkoutPlan | null) => void;
}> = ({ initial, onDone }) => {
  const { user, plans, setPlans, notify, setConsumerTab } = useApp();
  const editing = !!initial;

  const [title, setTitle] = useState(initial?.title ?? '');
  const [stations, setStations] = useState<DraftStation[]>(() =>
    initial ? stationsFromPlan(initial).map((s) => ({ ...s, uid: uid() })) : []
  );
  const [rounds, setRounds] = useState(initial?.circuit?.rounds ?? 3);
  const [restEx, setRestEx] = useState(initial?.circuit?.restBetweenExercisesSec ?? 15);
  const [restRound, setRestRound] = useState(initial?.circuit?.restBetweenRoundsSec ?? 60);
  const [intensity, setIntensity] = useState<CircuitIntensity>(initial?.circuit?.intensity ?? 'moderate');
  const [days, setDays] = useState<string[]>(initial?.scheduledDays ?? []);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);
  const focusId = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, []);

  // After a reorder the moved button keeps keyboard focus.
  useEffect(() => {
    if (focusId.current) {
      const el = document.getElementById(focusId.current);
      (el as HTMLButtonElement | null)?.focus();
      focusId.current = null;
    }
  }, [stations]);

  const config = useMemo(
    () => ({ rounds, restBetweenExercisesSec: restEx, restBetweenRoundsSec: restRound, intensity }),
    [rounds, restEx, restRound, intensity]
  );
  const estimate = estimateCircuitSeconds(stations, config);

  const update = (id: string, patch: Partial<Station>) =>
    setStations((prev) => prev.map((s) => (s.uid === id ? { ...s, ...patch } : s)));

  const addExercise = (ex: Exercise) => {
    if (stations.length >= CIRCUIT_LIMITS.maxStations) {
      notify('A circuit can have at most 12 exercises.', 'error');
      return;
    }
    setStations((prev) => [
      ...prev,
      {
        uid: uid(),
        exerciseId: ex.id,
        name: ex.name,
        mode: 'reps',
        targetReps: 10,
        durationSec: 30,
        distanceM: 200,
        weightKg: 0,
        muscleGroup: ex.muscleGroup,
      },
    ]);
    setPickerOpen(false);
    setError(null);
  };

  const move = (idx: number, dir: -1 | 1, dirLabel: 'up' | 'down') => {
    const to = idx + dir;
    focusId.current = `${stations[idx].uid}-${dirLabel}`;
    // At the edge the button is disabled, so move focus to the opposite arrow instead.
    if (to === 0 || to === stations.length - 1) {
      focusId.current = `${stations[idx].uid}-${dir === -1 ? 'down' : 'up'}`;
    }
    setStations((prev) => moveItem(prev, idx, to));
  };

  const toggleDay = (d: string) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const save = async () => {
    setUpgradePrompt(null);
    const draftError =
      validateCircuitDraft({ title, stations, rounds }) ??
      (restEx < 0 || restEx > CIRCUIT_LIMITS.maxRestExercise ? 'Rest between exercises must be 0–300 seconds.' : null) ??
      (restRound < 0 || restRound > CIRCUIT_LIMITS.maxRestRound ? 'Rest between rounds must be 0–600 seconds.' : null);
    if (draftError) {
      setError(draftError);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const body = buildPlanBody({
        title,
        stations,
        circuit: config,
        scheduledDays: DAYS.filter((d) => days.includes(d)),
        base: user
          ? { goal: user.profile.goal, experience: user.profile.experience, location: user.profile.location }
          : undefined,
      });
      if (editing && initial) {
        const res = await apiRequest<{ plan: WorkoutPlan }>(`/api/plans/${initial.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        setPlans((prev) => prev.map((p) => (p.id === res.plan.id ? res.plan : p)));
        notify('Circuit updated.', 'success');
        onDone(res.plan);
      } else {
        const res = await apiRequest<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: JSON.stringify(body) });
        setPlans((prev) => [res.plan, ...prev]);
        notify('Circuit saved to your library.', 'success');
        onDone(res.plan);
      }
    } catch (err) {
      const apiErr = err as ApiError;
      const msg = err instanceof Error ? err.message : 'Could not save circuit.';
      if (apiErr.status === 403 && apiErr.data?.upgradeRequired) setUpgradePrompt(msg);
      else setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const atLimit = user?.planTier !== 'pro' && !editing && plans.length >= 3;

  return (
    <div ref={rootRef} className="rounded-2xl border border-[#B7F36B]/50 bg-white dark:bg-[#151917] p-4 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">
            {editing ? 'Edit circuit' : 'New circuit'}
          </p>
          <label htmlFor="cb-title" className="sr-only">
            Circuit name
          </label>
          <input
            id="cb-title"
            type="text"
            value={title}
            maxLength={120}
            placeholder="Circuit name, e.g. Full-body blast"
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full font-display text-xl font-bold bg-transparent border-b border-black/15 dark:border-white/15 focus:border-[#B7F36B] focus:outline-none py-1"
          />
        </div>
        <button
          type="button"
          onClick={() => onDone(null)}
          aria-label="Cancel circuit editing"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/12 dark:border-white/12"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {atLimit && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
          You have {plans.length} saved plans, the free limit. Saving a new circuit needs REPWISE Pro, or delete a plan first.
        </p>
      )}

      {/* Settings */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label htmlFor="cb-rounds" className={labelCls}>
            Rounds (1–20)
          </label>
          <input
            id="cb-rounds"
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            value={rounds || ''}
            onChange={(e) => setRounds(clampInt(num(e.target.value), 0, 20, 0))}
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cb-rest-ex" className={labelCls}>
            Rest between exercises (s)
          </label>
          <input
            id="cb-rest-ex"
            type="number"
            inputMode="numeric"
            min={0}
            max={300}
            step={5}
            value={restEx}
            onChange={(e) => setRestEx(clampInt(num(e.target.value), 0, 300, 0))}
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cb-rest-round" className={labelCls}>
            Rest between rounds (s)
          </label>
          <input
            id="cb-rest-round"
            type="number"
            inputMode="numeric"
            min={0}
            max={600}
            step={5}
            value={restRound}
            onChange={(e) => setRestRound(clampInt(num(e.target.value), 0, 600, 0))}
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="cb-intensity" className={labelCls}>
            Intensity
          </label>
          <select
            id="cb-intensity"
            value={intensity}
            onChange={(e) => setIntensity(e.target.value as CircuitIntensity)}
            className="min-h-[44px] w-full rounded-xl border border-black/12 dark:border-white/12 bg-white dark:bg-[#151917] px-3 text-sm capitalize"
          >
            {INTENSITIES.map((i) => (
              <option key={i} value={i}>
                {i.charAt(0).toUpperCase() + i.slice(1)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Stations */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold">
            Exercises <span className="font-mono-tabular text-xs font-normal text-[#5A635C] dark:text-[#929B94]">({stations.length}/12, min 2)</span>
          </h3>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            disabled={stations.length >= CIRCUIT_LIMITS.maxStations}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-black/15 dark:border-white/15 px-3.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add exercise</span>
          </button>
        </div>

        {stations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-black/20 dark:border-white/20 p-5 text-center text-sm text-[#5A635C] dark:text-[#929B94]">
            No exercises yet. Add 2–12 exercises; they are done in order, round after round.
          </div>
        ) : (
          <ol className="space-y-2.5">
            {stations.map((s, idx) => (
              <li
                key={s.uid}
                className="rounded-xl border border-black/10 dark:border-white/10 p-3 sm:p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 font-display text-sm font-bold truncate">
                    <span className="font-mono-tabular text-[#5A635C] dark:text-[#929B94] mr-1.5">{idx + 1}.</span>
                    {s.name}
                  </p>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      id={`${s.uid}-up`}
                      onClick={() => move(idx, -1, 'up')}
                      disabled={idx === 0}
                      aria-label={`Move ${s.name} up`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-black/12 dark:border-white/12 disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      id={`${s.uid}-down`}
                      onClick={() => move(idx, 1, 'down')}
                      disabled={idx === stations.length - 1}
                      aria-label={`Move ${s.name} down`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-black/12 dark:border-white/12 disabled:opacity-35"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStations((prev) => prev.filter((x) => x.uid !== s.uid))}
                      aria-label={`Remove ${s.name}`}
                      className="inline-flex h-11 w-11 items-center justify-center text-[#929B94] hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div role="radiogroup" aria-label={`Target type for ${s.name}`} className="inline-flex rounded-xl bg-black/5 dark:bg-white/5 p-1">
                    {MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={s.mode === m.id}
                        onClick={() => update(s.uid, { mode: m.id })}
                        className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold ${
                          s.mode === m.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="w-24 space-y-1">
                    <label htmlFor={`${s.uid}-target`} className={labelCls}>
                      {s.mode === 'reps' ? 'Reps' : s.mode === 'time' ? 'Seconds' : 'Metres'}
                    </label>
                    <input
                      id={`${s.uid}-target`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={s.mode === 'time' ? 3600 : s.mode === 'distance' ? 50000 : 1000}
                      value={(s.mode === 'time' ? s.durationSec : s.mode === 'distance' ? s.distanceM : s.targetReps) || ''}
                      onChange={(e) => {
                        const v = clampInt(num(e.target.value), 0, s.mode === 'time' ? 3600 : s.mode === 'distance' ? 50000 : 1000, 0);
                        update(
                          s.uid,
                          s.mode === 'time' ? { durationSec: v } : s.mode === 'distance' ? { distanceM: v } : { targetReps: v }
                        );
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div className="w-32 space-y-1">
                    <label htmlFor={`${s.uid}-weight`} className={labelCls}>
                      Weight ({wUnit()})
                    </label>
                    <input
                      id={`${s.uid}-weight`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={1000}
                      step={0.5}
                      value={s.weightKg ? toW(s.weightKg) : ''}
                      placeholder="optional"
                      onChange={(e) => update(s.uid, { weightKg: Math.min(1000, Math.max(0, fromW(num(e.target.value)))) })}
                      className={inputCls}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Schedule */}
      <div className="space-y-2">
        <span id="cb-days-label" className={labelCls}>
          Scheduled days (optional)
        </span>
        <div role="group" aria-labelledby="cb-days-label" className="flex flex-wrap gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(d)}
              onClick={() => toggleDay(d)}
              className={`min-h-[44px] min-w-[44px] rounded-lg px-3 text-xs font-semibold transition ${
                days.includes(d)
                  ? 'bg-[#B7F36B] text-[#0B0D0C]'
                  : 'bg-black/5 dark:bg-white/5 text-[#5A635C] dark:text-[#929B94]'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[#5A635C] dark:text-[#929B94]">
          A circuit scheduled on a day is part of that day’s programme, alongside any strength plan on the same day.
        </p>
      </div>

      {upgradePrompt && (
        <div role="alert" className="rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{upgradePrompt}</p>
          <button
            type="button"
            onClick={() => setConsumerTab('pricing')}
            className="min-h-[44px] rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C]"
          >
            See REPWISE Pro
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 dark:border-white/8 pt-4">
        <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]" aria-live="polite">
          {stations.length} exercises × {rounds} rounds · {stations.length ? `${formatEstimate(estimate)} estimated` : 'no estimate yet'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onDone(null)}
            className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-4 text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-5 text-xs font-semibold text-[#0B0D0C] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saving ? 'Saving...' : editing ? 'Save changes' : 'Save circuit'}</span>
          </button>
        </div>
      </div>

      {pickerOpen && (
        <ExercisePickerModal usedIds={stations.map((s) => s.exerciseId)} onPick={addExercise} onClose={() => setPickerOpen(false)} />
      )}
    </div>
  );
};
