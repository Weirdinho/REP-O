import { fromW, height as heightText, heightInput, lUnit, parseHeight, toW, wUnit, wt } from '../../utils/units';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { SkeletonCard } from '../Skeleton';
import { ACTIVITY_LABELS, OBJECTIVE_LABELS, calculateTargets, macroCalories } from '../../utils/nutritionMath';
import type { ActivityLevel, NutritionGoals, NutritionObjective, Sex } from '../../types/nutrition';
import { AdaptiveCard } from './AdaptiveCard';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, Field, INPUT, MUTED, errMsg, fmt } from './ui';

interface Resp {
  goals: NutritionGoals | null;
  suggestion: Partial<{ sex: Sex; age: number; heightCm: number; weightKg: number }>;
}

const s = (n: number | undefined) => (n === undefined || n === null ? '' : String(n));

export const GoalsTab: React.FC<{ onSaved: () => void }> = ({ onSaved }) => {
  const { notify } = useApp();
  const [loaded, setLoaded] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sex, setSex] = useState<Sex>('male');
  const [age, setAge] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [objective, setObjective] = useState<NutritionObjective>('maintain');
  const [manual, setManual] = useState(false);
  const [m, setM] = useState({ calorieTarget: '', proteinG: '', carbsG: '', fatG: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState(0);

  const load = useCallback(() => {
    setError(null);
    apiRequest<Resp>('/api/nutrition/goals')
      .then((r) => {
        setLoaded(r);
        const g = r.goals;
        const sg = r.suggestion ?? {};
        setSex(g?.sex ?? sg.sex ?? 'male');
        setAge(s(g?.age ?? sg.age));
        setHeight(g?.heightCm ?? sg.heightCm ? heightInput((g?.heightCm ?? sg.heightCm)!) : '');
        setWeight(g?.weightKg ?? sg.weightKg ? String(toW((g?.weightKg ?? sg.weightKg)!)) : '');
        if (g) {
          setActivity(g.activity);
          setObjective(g.objective);
          setManual(g.manual);
          setM({ calorieTarget: s(g.calorieTarget), proteinG: s(g.proteinG), carbsG: s(g.carbsG), fatG: s(g.fatG) });
        }
      })
      .catch((e) => setError(errMsg(e, 'Could not load your goals.')));
  }, []);
  useEffect(load, [load]);

  const nAge = Number(age);
  const nH = Math.round(parseHeight(height) * 10) / 10;
  const nW = fromW(Number(weight.replace(',', '.')) || NaN);
  const valid = nAge >= 13 && nAge <= 100 && nH >= 100 && nH <= 250 && nW >= 30 && nW <= 300;
  const calc = useMemo(
    () => (valid ? calculateTargets({ sex, age: nAge, heightCm: nH, weightKg: nW, activity, objective }) : null),
    [valid, sex, nAge, nH, nW, activity, objective]
  );

  const switchManual = (on: boolean) => {
    setManual(on);
    if (on && calc && !m.calorieTarget) {
      setM({ calorieTarget: String(calc.calorieTarget), proteinG: String(calc.proteinG), carbsG: String(calc.carbsG), fatG: String(calc.fatG) });
    }
  };
  const useCalc = () => {
    if (!calc) return;
    setM({ calorieTarget: String(calc.calorieTarget), proteinG: String(calc.proteinG), carbsG: String(calc.carbsG), fatG: String(calc.fatG) });
    setManual(false);
  };

  const mv = { kcal: Number(m.calorieTarget), p: Number(m.proteinG), c: Number(m.carbsG), f: Number(m.fatG) };
  const macroKcal = macroCalories({ proteinG: mv.p || 0, carbsG: mv.c || 0, fatG: mv.f || 0 });
  const mismatch = manual && mv.kcal > 0 && Math.abs(macroKcal - mv.kcal) > Math.max(50, mv.kcal * 0.05);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!(nAge >= 13 && nAge <= 100)) errs.age = 'Enter an age from 13 to 100.';
    if (!(nH >= 100 && nH <= 250)) errs.height = `Enter a height from ${heightText(100)} to ${heightText(250)}.`;
    if (!(nW >= 30 && nW <= 300)) errs.weight = `Enter a weight from ${wt(30)} to ${wt(300)}.`;
    if (manual) {
      if (!(mv.kcal >= 800 && mv.kcal <= 8000)) errs.calorieTarget = 'Calories must be 800–8000.';
      if (!(mv.p >= 0 && mv.p <= 500) || m.proteinG === '') errs.proteinG = '0–500 g.';
      if (!(mv.c >= 0 && mv.c <= 1000) || m.carbsG === '') errs.carbsG = '0–1000 g.';
      if (!(mv.f >= 0 && mv.f <= 500) || m.fatG === '') errs.fatG = '0–500 g.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await apiRequest('/api/nutrition/goals', {
        method: 'PUT',
        body: JSON.stringify({
          sex,
          age: nAge,
          heightCm: nH,
          weightKg: nW,
          activity,
          objective,
          ...(manual ? { manual: { calorieTarget: mv.kcal, proteinG: mv.p, carbsG: mv.c, fatG: mv.f } } : {}),
        }),
      });
      notify('Goals saved', 'success');
      onSaved();
    } catch (err) {
      notify(errMsg(err, 'Could not save your goals.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!loaded) return <div className="grid gap-5 lg:grid-cols-2"><SkeletonCard lines={7} label="Loading your goals" /><SkeletonCard lines={5} /></div>;

  const isNew = !loaded.goals;
  const num = (id: string, label: string, v: string, set: (x: string) => void, hint?: string) => (
    <Field label={label} htmlFor={`g-${id}`} error={errors[id]} hint={hint}>
      <input id={`g-${id}`} type="number" inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} className={`${INPUT} font-mono-tabular`} />
    </Field>
  );
  const seg = <T extends string>(label: string, value: T, opts: [T, string][], set: (v: T) => void) => (
    <div className="space-y-1.5">
      <p className={`text-xs font-medium ${MUTED}`}>{label}</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {opts.map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            onClick={() => set(k)}
            className={`min-h-[44px] rounded-xl border px-4 text-xs font-semibold transition ${
              value === k ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <form onSubmit={save} className="grid grid-cols-1 gap-5 lg:grid-cols-2" noValidate>
      {!isNew && <AdaptiveCard refreshKey={ver} onChanged={() => { setVer((v) => v + 1); load(); }} />}
      <div className={`${CARD} p-5 space-y-5`}>
        <div>
          <h2 className="font-display text-xl font-bold">{isNew ? 'Set up your targets' : 'Your details'}</h2>
          <p className={`text-xs mt-1 ${MUTED}`}>
            {isNew
              ? 'Three quick steps: tell us about you, pick your objective, and save. We calculate calories and macros for you.'
              : 'Update these any time your body or training changes.'}
          </p>
        </div>
        {seg<Sex>('Sex', sex, [['male', 'Male'], ['female', 'Female']], setSex)}
        <div className="grid grid-cols-3 gap-3">
          {num('age', 'Age', age, setAge)}
          {num('height', `Height (${lUnit() === 'in' ? 'ft, in' : 'cm'})`, height, setHeight)}
          {num('weight', `Weight (${wUnit()})`, weight, setWeight)}
        </div>
        <Field label="Activity level" htmlFor="g-activity" hint={ACTIVITY_LABELS[activity].hint}>
          <select id="g-activity" value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel)} className={INPUT}>
            {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => (
              <option key={k} value={k} className="text-black">
                {ACTIVITY_LABELS[k].label}
              </option>
            ))}
          </select>
        </Field>
        {seg<NutritionObjective>(
          'Objective',
          objective,
          (Object.keys(OBJECTIVE_LABELS) as NutritionObjective[]).map((k) => [k, OBJECTIVE_LABELS[k]]),
          setObjective
        )}
      </div>

      <div className={`${CARD} p-5 space-y-5`}>
        <h2 className="font-display text-xl font-bold">Daily targets</h2>
        {calc ? (
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl bg-black/4 dark:bg-white/5 p-3">
              <p className="font-mono-tabular text-lg font-bold">{fmt(calc.bmr)}</p>
              <p className={`text-[11px] ${MUTED}`}>BMR (kcal at rest)</p>
            </div>
            <div className="rounded-xl bg-black/4 dark:bg-white/5 p-3">
              <p className="font-mono-tabular text-lg font-bold">{fmt(calc.tdee)}</p>
              <p className={`text-[11px] ${MUTED}`}>TDEE (kcal to maintain)</p>
            </div>
          </div>
        ) : (
          <p className={`text-sm ${MUTED}`}>Fill in your details to see calculated targets.</p>
        )}

        {calc && (
          <div className="rounded-xl border border-[#B7F36B]/50 p-4">
            <p className={`text-xs ${MUTED}`}>Calculated for “{OBJECTIVE_LABELS[objective]}”</p>
            <p className="font-mono-tabular text-3xl font-bold mt-1">
              {fmt(calc.calorieTarget)} <span className={`text-sm font-medium ${MUTED}`}>kcal/day</span>
            </p>
            <p className="font-mono-tabular text-xs mt-1">
              Protein {calc.proteinG} g · Carbs {calc.carbsG} g · Fat {calc.fatG} g
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1" role="group" aria-label="Target mode">
          {[
            [false, 'Use calculated'],
            [true, 'Adjust manually'],
          ].map(([v, l]) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={manual === v}
              onClick={() => switchManual(v as boolean)}
              className={`min-h-[40px] rounded-lg text-xs font-semibold ${manual === v ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}
            >
              {l as string}
            </button>
          ))}
        </div>

        {manual && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {num('calorieTarget', 'Calories', m.calorieTarget, (x) => setM((p) => ({ ...p, calorieTarget: x })))}
              {num('proteinG', 'Protein (g)', m.proteinG, (x) => setM((p) => ({ ...p, proteinG: x })))}
              {num('carbsG', 'Carbs (g)', m.carbsG, (x) => setM((p) => ({ ...p, carbsG: x })))}
              {num('fatG', 'Fat (g)', m.fatG, (x) => setM((p) => ({ ...p, fatG: x })))}
            </div>
            <p className={`font-mono-tabular text-[11px] ${MUTED}`}>Macros add up to {fmt(macroKcal)} kcal</p>
            {mismatch && (
              <div className="flex gap-2 rounded-xl border border-[#F2A33A]/60 bg-[#F2A33A]/10 p-3 text-xs" role="alert">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#F2A33A]" />
                <span>
                  Your macros total {fmt(macroKcal)} kcal but your calorie target is {fmt(mv.kcal)}. Adjust them so they match, or save anyway.
                </span>
              </div>
            )}
            <button type="button" onClick={useCalc} disabled={!calc} className={BTN_GHOST}>
              Reset to calculated
            </button>
          </div>
        )}

        <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
          {busy ? 'Saving…' : isNew ? 'Save & start tracking' : 'Save goals'}
        </button>
        <p className={`text-[11px] ${MUTED}`}>
          Estimates use the Mifflin–St Jeor equation. They are a starting point, not medical advice.
        </p>
      </div>
    </form>
  );
};
