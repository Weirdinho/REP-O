import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookmarkPlus, Camera, Check, Plus, ScanLine, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { adjustForOil, macrosForPortion } from '../../utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '../../types/nutrition';
import type { Food, FoodEntry, Macros, MealType, OilLevel, SavedMeal, ScannedProductRecord } from '../../types/nutrition';
import { BarcodeFlow, ProductPanel } from './ScannedProductSheet';
import { MealPhotoFlow } from './PhotoRecognition';
import { OilChoice } from './OilChoice';
import { ScanHistory } from './ScanHistory';
import { BTN_GHOST, BTN_PRIMARY, Field, INPUT, MUTED, MacroLine, ProBadge, ProPrompt, QuantityStepper, Sheet, Spinner, errMsg, fmt } from './ui';

export interface LogResult {
  entries: FoodEntry[];
  totals: Macros;
}

const useDebounced = <T,>(value: T, ms: number) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};

const MealSelect: React.FC<{ id: string; value: MealType; onChange: (m: MealType) => void }> = ({ id, value, onChange }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value as MealType)} className={INPUT}>
    {MEAL_TYPES.map((m) => (
      <option key={m} value={m} className="text-black">
        {MEAL_LABELS[m]}
      </option>
    ))}
  </select>
);

/* ───────────── Portion step ───────────── */
const PortionStep: React.FC<{
  food: Food;
  meal: MealType;
  date: string;
  onBack: () => void;
  onLogged: (r: LogResult, food: Food) => void;
}> = ({ food, meal: initialMeal, date, onBack, onLogged }) => {
  const { notify } = useApp();
  const servings = food.servings.length ? food.servings : [{ label: '100 g', grams: 100 }];
  const [idx, setIdx] = useState(Math.min(Math.max(0, food.defaultServing ?? 0), servings.length - 1));
  const [qty, setQty] = useState(1);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [busy, setBusy] = useState(false);
  const serving = servings[idx];
  const [oil, setOil] = useState<OilLevel>('usual');
  const m = macrosForPortion(adjustForOil(food, oil), serving.grams, qty);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await apiRequest<LogResult>('/api/nutrition/log', {
        method: 'POST',
        body: JSON.stringify({ date, meal, foodId: food.id, servingLabel: serving.label, servingGrams: serving.grams, quantity: qty, ...(oil !== 'usual' ? { oil } : {}) }),
      });
      onLogged(r, food);
    } catch (e) {
      notify(errMsg(e, 'Could not add this food.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold ${MUTED}`}>
        <ArrowLeft className="h-4 w-4" /> Back to results
      </button>
      <div>
        <h3 className="font-display text-xl font-bold leading-snug">{food.name}</h3>
        <p className={`text-xs ${MUTED}`}>
          {food.category}
          {food.isCustom ? ' · Custom' : ''}
          {food.source ? ` · ${food.source}` : ''}
        </p>
        {food.prepNote && <p className="mt-2 text-sm leading-relaxed">{food.prepNote}</p>}
      </div>

      <div className="space-y-2">
        <p className={`text-xs font-medium ${MUTED}`} id="serving-label">
          Serving
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="serving-label">
          {servings.map((s, i) => (
            <button
              key={`${s.label}-${i}`}
              type="button"
              role="radio"
              aria-checked={i === idx}
              onClick={() => setIdx(i)}
              className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition ${
                i === idx
                  ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]'
                  : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 items-end">
        <div className="space-y-1.5">
          <label htmlFor="portion-qty" className={`block text-xs font-medium ${MUTED}`}>
            Servings
          </label>
          <QuantityStepper id="portion-qty" value={qty} onChange={setQty} />
        </div>
        <Field label="Meal" htmlFor="portion-meal">
          <MealSelect id="portion-meal" value={meal} onChange={setMeal} />
        </Field>
      </div>

      {food.oilVaries && <OilChoice value={oil} onChange={setOil} />}

      <div className="rounded-xl bg-black/4 dark:bg-white/5 p-4" aria-live="polite">
        <p className="font-mono-tabular text-3xl font-bold">
          {fmt(m.kcal)} <span className={`text-sm font-medium ${MUTED}`}>kcal</span>
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[
            ['Protein', m.proteinG],
            ['Carbs', m.carbsG],
            ['Fat', m.fatG],
          ].map(([l, v]) => (
            <div key={l as string}>
              <p className="font-mono-tabular text-sm font-semibold">{fmt(v as number, 1)} g</p>
              <p className={`text-[11px] ${MUTED}`}>{l}</p>
            </div>
          ))}
        </div>
        <p className={`mt-2 text-[11px] ${MUTED}`}>{fmt(serving.grams * qty)} g total</p>
      </div>

      <button type="button" onClick={submit} disabled={busy} className={`${BTN_PRIMARY} w-full`}>
        <Plus className="h-4 w-4" /> {busy ? 'Adding…' : `Add to ${MEAL_LABELS[meal]}`}
      </button>
    </div>
  );
};

/* ───────────── Custom food form ───────────── */
const CustomFoodForm: React.FC<{ onCreated: (f: Food) => void; onCancel: () => void }> = ({ onCreated, onCancel }) => {
  const { notify } = useApp();
  const [v, setV] = useState({ name: '', servingLabel: '1 serving', servingGrams: '100', kcal: '', proteinG: '', carbsG: '', fatG: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!v.name.trim()) errs.name = 'Give the food a name.';
    if (!v.servingLabel.trim()) errs.servingLabel = 'Describe the serving, e.g. "1 bowl".';
    const num = (k: 'servingGrams' | 'kcal' | 'proteinG' | 'carbsG' | 'fatG', min: number, max: number) => {
      const n = Number(v[k]);
      if (v[k].trim() === '' || !Number.isFinite(n) || n < min || n > max) errs[k] = `Enter a number from ${min} to ${max}.`;
      return n;
    };
    const servingGrams = num('servingGrams', 1, 5000);
    const kcal = num('kcal', 0, 5000);
    const proteinG = num('proteinG', 0, 500);
    const carbsG = num('carbsG', 0, 800);
    const fatG = num('fatG', 0, 500);
    if (!errs.kcal && !errs.proteinG && !errs.carbsG && !errs.fatG && proteinG * 4 + carbsG * 4 + fatG * 9 > kcal * 1.6 + 50) {
      errs.kcal = 'Calories look too low for these macros.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await apiRequest<{ food: Food }>('/api/nutrition/foods', {
        method: 'POST',
        body: JSON.stringify({ name: v.name.trim(), servingLabel: v.servingLabel.trim(), servingGrams, kcal, proteinG, carbsG, fatG }),
      });
      notify('Custom food saved', 'success');
      onCreated(r.food);
    } catch (err) {
      notify(errMsg(err, 'Could not save this food.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const num = (id: keyof typeof v, label: string, step = '0.1') => (
    <Field label={label} htmlFor={`cf-${id}`} error={errors[id]}>
      <input id={`cf-${id}`} type="number" inputMode="decimal" min="0" step={step} value={v[id]} onChange={set(id)} className={`${INPUT} font-mono-tabular`} />
    </Field>
  );

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <button type="button" onClick={onCancel} className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold ${MUTED}`}>
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      <p className={`text-xs ${MUTED}`}>Enter the values for ONE serving, as printed on the label.</p>
      <Field label="Food name" htmlFor="cf-name" error={errors.name}>
        <input id="cf-name" data-autofocus value={v.name} onChange={set('name')} maxLength={80} className={INPUT} placeholder="e.g. Mum's jollof rice" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Serving label" htmlFor="cf-servingLabel" error={errors.servingLabel}>
          <input id="cf-servingLabel" value={v.servingLabel} onChange={set('servingLabel')} maxLength={60} className={INPUT} />
        </Field>
        {num('servingGrams', 'Serving size (g)', '1')}
        {num('kcal', 'Calories (kcal)', '1')}
        {num('proteinG', 'Protein (g)')}
        {num('carbsG', 'Carbs (g)')}
        {num('fatG', 'Fat (g)')}
      </div>
      <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
        {busy ? 'Saving…' : 'Save & choose portion'}
      </button>
    </form>
  );
};

/* ───────────── Add food sheet ───────────── */
type AddTab = 'search' | 'saved' | 'scanned';

export const AddFoodSheet: React.FC<{
  date: string;
  meal: MealType;
  onClose: () => void;
  onLogged: (r: LogResult) => void;
}> = ({ date, meal, onClose, onLogged }) => {
  const { notify, user } = useApp();
  const isPro = user?.planTier === 'pro';
  const [tab, setTab] = useState<AddTab>('search');
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 250);
  const [foods, setFoods] = useState<Food[]>([]);
  const [recent, setRecent] = useState<Food[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Food | null>(null);
  const [creating, setCreating] = useState(false);
  const [addedCount, setAddedCount] = useState(0);
  const [saved, setSaved] = useState<SavedMeal[] | null>(null);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [mealPhoto, setMealPhoto] = useState(false);
  const [historyItem, setHistoryItem] = useState<ScannedProductRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const run = async () => {
      try {
        const r = await apiRequest<{ foods: Food[] }>(`/api/nutrition/foods?q=${encodeURIComponent(dq)}&limit=30`);
        if (!cancelled) setFoods(r.foods);
      } catch (e) {
        if (!cancelled) setError(errMsg(e, 'Could not search foods.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [dq, nonce]);

  useEffect(() => {
    apiRequest<{ foods: Food[] }>('/api/nutrition/foods/recent')
      .then((r) => setRecent(r.foods))
      .catch(() => setRecent([]));
  }, []);

  const loadSaved = useCallback(() => {
    setSavedError(null);
    apiRequest<{ meals: SavedMeal[] }>('/api/nutrition/meals')
      .then((r) => setSaved(r.meals))
      .catch((e) => setSavedError(errMsg(e, 'Could not load saved meals.')));
  }, []);
  useEffect(() => {
    if (isPro && tab === 'saved' && saved === null) loadSaved();
  }, [tab, saved, loadSaved, isPro]);

  const deleteFood = async (f: Food) => {
    if (!window.confirm(`Delete custom food "${f.name}"? Past diary entries keep their numbers.`)) return;
    try {
      await apiRequest('/api/nutrition/foods/' + encodeURIComponent(f.id), { method: 'DELETE' });
      setFoods((p) => p.filter((x) => x.id !== f.id));
      setRecent((p) => p.filter((x) => x.id !== f.id));
      notify('Custom food deleted', 'success');
    } catch (e) {
      notify(errMsg(e, 'Could not delete this food.'), 'error');
    }
  };

  const logSaved = async (m: SavedMeal) => {
    setBusyId(m.id);
    try {
      const r = await apiRequest<LogResult>(`/api/nutrition/meals/${encodeURIComponent(m.id)}/log`, {
        method: 'POST',
        body: JSON.stringify({ date, meal }),
      });
      onLogged(r);
      notify(`${m.name} added to ${MEAL_LABELS[meal]}`, 'success');
      onClose();
    } catch (e) {
      notify(errMsg(e, 'Could not log this meal.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const deleteSaved = async (m: SavedMeal) => {
    if (!window.confirm(`Delete saved meal "${m.name}"?`)) return;
    try {
      const r = await apiRequest<{ meals: SavedMeal[] }>(`/api/nutrition/meals/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
      setSaved(r.meals);
    } catch (e) {
      notify(errMsg(e, 'Could not delete this meal.'), 'error');
    }
  };

  const handleLogged = (r: LogResult, f: Food) => {
    onLogged(r);
    setAddedCount((c) => c + 1);
    setSelected(null);
    notify(`${f.name} added to ${MEAL_LABELS[meal]}`, 'success');
  };

  const handleScanLogged = (r: LogResult, name: string) => {
    onLogged(r);
    setAddedCount((c) => c + 1);
    // Scanning stays open so several products can be added in one go; BarcodeFlow offers "Scan next" and "Done".
    setHistoryItem(null);
    setTab('search');
    notify(`${name} added to ${MEAL_LABELS[meal]}`, 'success');
  };

  const showRecent = dq === '' && recent.length > 0;
  const recentIds = useMemo(() => new Set(recent.map((r) => r.id)), [recent]);
  const popular = showRecent ? foods.filter((f) => !recentIds.has(f.id)) : foods;

  const FoodRow = (f: Food) => (
    <li key={f.id} className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setSelected(f)}
        className="flex min-h-[52px] flex-1 min-w-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{f.name}</span>
          <span className={`block truncate text-[11px] ${MUTED}`}>
            {f.servings[f.defaultServing]?.label ?? f.servings[0]?.label ?? '100 g'}
            {f.isCustom ? ' · Custom' : f.region === 'nigerian' ? ' · Nigerian' : ''}
          </span>
        </span>
        <span className="font-mono-tabular text-xs font-semibold shrink-0">
          {fmt(macrosForPortion(f, f.servings[f.defaultServing]?.grams ?? 100, 1).kcal)} kcal
        </span>
      </button>
      {f.isCustom && (
        <button
          type="button"
          aria-label={`Delete custom food ${f.name}`}
          onClick={() => deleteFood(f)}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A635C] dark:text-[#929B94] hover:text-red-500"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </li>
  );

  const title = mealPhoto ? 'Photo of your meal' : scanning ? 'Scan barcode' : historyItem ? 'Scanned product' : `Add to ${MEAL_LABELS[meal]}`;
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        addedCount > 0 && !selected && !creating && !scanning && !mealPhoto && !historyItem ? (
          <button type="button" onClick={onClose} className={`${BTN_PRIMARY} w-full`}>
            <Check className="h-4 w-4" /> Done ({addedCount} added)
          </button>
        ) : undefined
      }
    >
      {selected ? (
        <PortionStep food={selected} meal={meal} date={date} onBack={() => setSelected(null)} onLogged={handleLogged} />
      ) : mealPhoto ? (
        <MealPhotoFlow
          date={date}
          meal={meal}
          onBack={() => setMealPhoto(false)}
          onSearch={() => setMealPhoto(false)}
          onLogged={(r, n) => {
            onLogged(r);
            setAddedCount((c) => c + n);
            setMealPhoto(false);
            notify(`${n} item${n === 1 ? '' : 's'} added to ${MEAL_LABELS[meal]}`, 'success');
          }}
        />
      ) : scanning ? (
        <BarcodeFlow date={date} meal={meal} onExit={() => setScanning(false)} onLogged={handleScanLogged} />
      ) : historyItem ? (
        <ProductPanel product={historyItem.product} fromHistory date={date} meal={meal} onBack={() => setHistoryItem(null)} onLogged={handleScanLogged} />
      ) : creating ? (
        <CustomFoodForm
          onCancel={() => setCreating(false)}
          onCreated={(f) => {
            setCreating(false);
            setNonce((n) => n + 1);
            setSelected(f);
          }}
        />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1" role="tablist" aria-label="Food source">
            {(['search', 'saved', 'scanned'] as AddTab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                }}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-xs font-semibold transition ${
                  tab === t ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'
                }`}
              >
                {t === 'search' ? 'Search' : t === 'saved' ? 'Saved meals' : 'Scanned'}
                {t !== 'search' && !isPro && <ProBadge />}
              </button>
            ))}
          </div>

          {tab === 'search' ? (
            <>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" />
                  <input
                    data-autofocus
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    aria-label="Search foods"
                    placeholder="Search jollof, egusi, oats, chicken…"
                    className={`${INPUT} pl-9`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setScanning(true)} className={BTN_GHOST}>
                  <ScanLine className="h-4 w-4 text-[#B7F36B]" /> Scan barcode
                </button>
                <button type="button" onClick={() => setMealPhoto(true)} className={BTN_GHOST}>
                  <Camera className="h-4 w-4 text-[#B7F36B]" /> Food photo
                </button>
              </div>

              {error ? (
                <div className="space-y-2 py-4 text-center" role="alert">
                  <p className="text-sm">{error}</p>
                  <button type="button" onClick={() => setNonce((n) => n + 1)} className={BTN_GHOST}>
                    Try again
                  </button>
                </div>
              ) : loading && foods.length === 0 ? (
                <Spinner />
              ) : (
                <div aria-busy={loading}>
                  {showRecent && (
                    <div className="mb-3">
                      <p className={`px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>Recent</p>
                      <ul>{recent.slice(0, 8).map(FoodRow)}</ul>
                    </div>
                  )}
                  {popular.length > 0 && (
                    <div>
                      <p className={`px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>
                        {dq === '' ? 'Popular' : `Results for “${dq}”`}
                      </p>
                      <ul>{popular.map(FoodRow)}</ul>
                    </div>
                  )}
                  {!loading && foods.length === 0 && (
                    <p className={`py-6 text-center text-sm ${MUTED}`}>No foods match “{dq}”. Create it below.</p>
                  )}
                </div>
              )}

              <button type="button" onClick={() => setCreating(true)} className={`${BTN_GHOST} w-full`}>
                <Plus className="h-4 w-4" /> Enter food manually
              </button>
            </>
          ) : !isPro ? (
            tab === 'scanned' ? (
              <ProPrompt feature="Scan history" text="Your scanned-product history is part of Pro. Scanning barcodes and photos to log food is free." />
            ) : (
              <ProPrompt feature="Saved meals" text="Save meals as templates and re-log them in one tap with Pro. Logging foods one by one stays free." />
            )
          ) : tab === 'scanned' ? (
            <ScanHistory onOpen={setHistoryItem} onScan={() => setScanning(true)} />
          ) : savedError ? (
            <div className="space-y-2 py-4 text-center" role="alert">
              <p className="text-sm">{savedError}</p>
              <button type="button" onClick={loadSaved} className={BTN_GHOST}>
                Try again
              </button>
            </div>
          ) : saved === null ? (
            <Spinner />
          ) : saved.length === 0 ? (
            <p className={`py-8 text-center text-sm ${MUTED}`}>
              No saved meals yet. Log a meal, then tap “Save as meal” on it to reuse it in one tap.
            </p>
          ) : (
            <ul className="divide-y divide-black/8 dark:divide-white/8">
              {saved.map((m) => (
                <li key={m.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.name}</p>
                    <p className={`truncate text-[11px] ${MUTED}`}>
                      {m.items.length} item{m.items.length === 1 ? '' : 's'} · {fmt(m.totals.kcal)} kcal ·{' '}
                      {m.items.map((i) => i.name).join(', ')}
                    </p>
                  </div>
                  <button type="button" disabled={busyId === m.id} onClick={() => logSaved(m)} className={`${BTN_PRIMARY} !px-4 !py-2 text-xs`}>
                    {busyId === m.id ? '…' : 'Log'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete saved meal ${m.name}`}
                    onClick={() => deleteSaved(m)}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A635C] dark:text-[#929B94] hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
};

/* ───────────── Edit entry ───────────── */
export const EditEntrySheet: React.FC<{
  entry: FoodEntry;
  onClose: () => void;
  onChanged: (r: LogResult) => void;
}> = ({ entry, onClose, onChanged }) => {
  const { notify } = useApp();
  const [qty, setQty] = useState(entry.quantity);
  const [meal, setMeal] = useState<MealType>(entry.meal);
  const [servings, setServings] = useState<{ label: string; grams: number }[]>([{ label: entry.servingLabel, grams: entry.servingGrams }]);
  const [sIdx, setSIdx] = useState(0);
  const [food, setFood] = useState<Food | null>(null);
  const [oil, setOil] = useState<OilLevel>(entry.oil ?? 'usual');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!entry.foodId) return;
    let cancelled = false;
    apiRequest<{ foods: Food[] }>(`/api/nutrition/foods?q=${encodeURIComponent(entry.name)}&limit=20`)
      .then((r) => {
        const f = r.foods.find((x) => x.id === entry.foodId);
        if (cancelled || !f || f.servings.length === 0) return;
        setFood(f);
        const list = [...f.servings];
        let i = list.findIndex((s) => s.label === entry.servingLabel && s.grams === entry.servingGrams);
        if (i < 0) {
          list.unshift({ label: entry.servingLabel, grams: entry.servingGrams });
          i = 0;
        }
        setServings(list);
        setSIdx(i);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [entry]);

  const serving = servings[sIdx] ?? servings[0];
  const ratio = entry.grams > 0 ? (serving.grams * qty) / entry.grams : 1;
  const oilChanged = oil !== (entry.oil ?? 'usual');
  const preview = oilChanged && food ? macrosForPortion(adjustForOil(food, oil), serving.grams, qty) : {
    kcal: Math.round(entry.kcal * ratio),
    proteinG: Math.round(entry.proteinG * ratio * 10) / 10,
    carbsG: Math.round(entry.carbsG * ratio * 10) / 10,
    fatG: Math.round(entry.fatG * ratio * 10) / 10,
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await apiRequest<LogResult>(`/api/nutrition/log/${encodeURIComponent(entry.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ meal, servingLabel: serving.label, servingGrams: serving.grams, quantity: qty, ...(oilChanged ? { oil } : {}) }),
      });
      onChanged(r);
      onClose();
    } catch (e) {
      notify(errMsg(e, 'Could not update this entry.'), 'error');
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      const r = await apiRequest<LogResult>(`/api/nutrition/log/${encodeURIComponent(entry.id)}`, { method: 'DELETE' });
      onChanged(r);
      notify('Entry removed', 'success');
      onClose();
    } catch (e) {
      notify(errMsg(e, 'Could not delete this entry.'), 'error');
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Edit entry"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={remove} disabled={busy} className={`${BTN_GHOST} !text-red-500`} aria-label="Delete entry">
            <Trash2 className="h-4 w-4" /> Delete
          </button>
          <button type="button" onClick={save} disabled={busy} className={`${BTN_PRIMARY} flex-1`}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <h3 className="font-display text-xl font-bold leading-snug">{entry.name}</h3>
        {servings.length > 1 && (
          <Field label="Serving" htmlFor="edit-serving">
            <select id="edit-serving" value={sIdx} onChange={(e) => setSIdx(Number(e.target.value))} className={INPUT}>
              {servings.map((s, i) => (
                <option key={`${s.label}-${i}`} value={i} className="text-black">
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4 items-end">
          <div className="space-y-1.5">
            <label htmlFor="edit-qty" className={`block text-xs font-medium ${MUTED}`}>
              Servings{servings.length === 1 ? ` (${serving.label})` : ''}
            </label>
            <QuantityStepper id="edit-qty" value={qty} onChange={setQty} />
          </div>
          <Field label="Meal" htmlFor="edit-meal">
            <MealSelect id="edit-meal" value={meal} onChange={setMeal} />
          </Field>
        </div>
        {food?.oilVaries && <OilChoice value={oil} onChange={setOil} />}
        <div className="rounded-xl bg-black/4 dark:bg-white/5 p-4" aria-live="polite">
          <p className="font-mono-tabular text-2xl font-bold">
            {fmt(preview.kcal)} <span className={`text-sm font-medium ${MUTED}`}>kcal</span>
          </p>
          <MacroLine proteinG={preview.proteinG} carbsG={preview.carbsG} fatG={preview.fatG} />
        </div>
      </div>
    </Sheet>
  );
};

/* ───────────── Save as meal ───────────── */
export const SaveMealSheet: React.FC<{ date: string; meal: MealType; onClose: () => void }> = ({ date, meal, onClose }) => {
  const { notify } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give this meal a name.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/nutrition/meals', { method: 'POST', body: JSON.stringify({ name: name.trim(), date, meal }) });
      notify('Meal saved. Find it under “Saved meals” when adding food.', 'success');
      onClose();
    } catch (err) {
      setError(errMsg(err, 'Could not save this meal.'));
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Save ${MEAL_LABELS[meal]} as meal`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className={`text-xs ${MUTED}`}>Everything in this meal is saved so you can log it again in one tap.</p>
        <Field label="Meal name" htmlFor="save-meal-name" error={error}>
          <input
            id="save-meal-name"
            data-autofocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            maxLength={60}
            placeholder="e.g. Post-gym rice & chicken"
            className={INPUT}
          />
        </Field>
        <button type="submit" disabled={busy} className={`${BTN_PRIMARY} w-full`}>
          <BookmarkPlus className="h-4 w-4" /> {busy ? 'Saving…' : 'Save meal'}
        </button>
      </form>
    </Sheet>
  );
};
