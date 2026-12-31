import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Info, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { macrosForPortion, todayLocal } from '../../utils/nutritionMath';
import { buildManualProduct, isSafeImageUrl, type ManualErrors, type ManualForm } from '../../utils/productForm';
import { MEAL_LABELS, MEAL_TYPES } from '../../types/nutrition';
import type { FoodProduct, MacroKey, MealType } from '../../types/nutrition';
import type { LogResult } from './FoodSheets';
import { PackagePhotoFlow } from './PhotoRecognition';
import { BTN_GHOST, BTN_PRIMARY, Field, INPUT, MUTED, QuantityStepper, errMsg, fmt } from './ui';

const MACRO_FIELDS: Array<{ key: MacroKey; label: string; unit: string; max: number }> = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', max: 900 },
  { key: 'proteinG', label: 'Protein', unit: 'g', max: 100 },
  { key: 'carbsG', label: 'Carbs', unit: 'g', max: 100 },
  { key: 'fatG', label: 'Fat', unit: 'g', max: 100 },
];

const parseNum = (s: string): number => {
  const t = s.trim().replace(',', '.');
  if (t === '') return NaN;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

const BackButton: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold ${MUTED}`}>
    <ArrowLeft className="h-4 w-4" /> {children}
  </button>
);

const MealSelect: React.FC<{ id: string; value: MealType; onChange: (m: MealType) => void }> = ({ id, value, onChange }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value as MealType)} className={INPUT}>
    {MEAL_TYPES.map((m) => (
      <option key={m} value={m} className="text-black">
        {MEAL_LABELS[m]}
      </option>
    ))}
  </select>
);

function prettyLogDate(date: string): string {
  return date === todayLocal() ? 'today' : date;
}

const PROVENANCE_LABEL: Record<NonNullable<FoodProduct['provenance']>, { text: string; tone: string }> = {
  database: { text: 'From a product database', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  label: { text: 'Read from the label · check it', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  estimated: { text: 'Estimate', tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  manual: { text: 'Entered by you', tone: 'bg-black/8 dark:bg-white/10' },
};
const ProvenanceBadge: React.FC<{ value?: FoodProduct['provenance'] }> = ({ value }) => {
  if (!value) return null;
  const p = PROVENANCE_LABEL[value];
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.tone}`}>{p.text}</span>;
};

/* ───────────── Product panel ───────────── */
const ProductPanel: React.FC<{
  product: FoodProduct;
  date: string;
  meal: MealType;
  onBack: () => void;
  onLogged: (r: LogResult, name: string) => void;
}> = ({ product, date, meal: initialMeal, onBack, onLogged }) => {
  const { notify } = useApp();
  const [name, setName] = useState(product.name);
  const [values, setValues] = useState<Record<MacroKey, string>>(() => {
    const o = {} as Record<MacroKey, string>;
    for (const f of MACRO_FIELDS) o[f.key] = product.missing.includes(f.key) ? '' : String(product.per100g[f.key]);
    return o;
  });
  const [editing, setEditing] = useState(false);
  const [tried, setTried] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  const [idx, setIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [busy, setBusy] = useState(false);

  const servings = useMemo(() => {
    const list = [{ label: product.servingLabel, grams: product.servingGrams }];
    if (!(product.servingGrams === 100)) list.push({ label: '100 g', grams: 100 });
    return list;
  }, [product]);
  const serving = servings[Math.min(idx, servings.length - 1)];

  const nameNeeded = product.name === 'Unnamed product' || product.warnings.some((w) => /no name/i.test(w));
  const parsed = MACRO_FIELDS.map((f) => ({ ...f, n: parseNum(values[f.key]) }));
  const per100g = { kcal: parsed[0].n, proteinG: parsed[1].n, carbsG: parsed[2].n, fatG: parsed[3].n };
  const incomplete = parsed.filter((p) => Number.isNaN(p.n));
  const overMax = parsed.find((p) => !Number.isNaN(p.n) && p.n > p.max);
  const sumTooBig = incomplete.length === 0 && per100g.proteinG + per100g.carbsG + per100g.fatG > 105;
  const nameOk = name.trim().length >= 2;
  const problem = !nameOk
    ? 'Give the product a name.'
    : incomplete.length
      ? `Fill in ${incomplete.map((p) => p.label.toLowerCase()).join(', ')} from the label before logging.`
      : overMax
        ? `${overMax.label} per 100 g cannot be more than ${overMax.max}. Check the label.`
        : sumTooBig
          ? 'Protein, carbs and fat add up to more than 100 g per 100 g. Check the label.'
          : '';
  const edited =
    name.trim() !== product.name ||
    MACRO_FIELDS.some((f) => product.missing.includes(f.key) || parseNum(values[f.key]) !== product.per100g[f.key]);

  const safe = (n: number) => (Number.isNaN(n) ? 0 : n);
  const totals = macrosForPortion({ per100g: { kcal: safe(per100g.kcal), proteinG: safe(per100g.proteinG), carbsG: safe(per100g.carbsG), fatG: safe(per100g.fatG) } }, serving.grams, qty);
  const totalGrams = serving.grams * qty;
  const shown = (k: MacroKey) => (Number.isNaN(per100g[k]) ? '—' : fmt(totals[k], k === 'kcal' ? 0 : 1));

  const extras = product.extras;
  const scaleExtra = (v: number | undefined) => (v === undefined ? undefined : Math.round(((v * totalGrams) / 100) * 10) / 10);
  const extraRows: Array<[string, string]> = [];
  if (extras.fiberG !== undefined) extraRows.push(['Fibre', `${fmt(scaleExtra(extras.fiberG)!, 1)} g`]);
  if (extras.sugarG !== undefined) extraRows.push(['Sugar', `${fmt(scaleExtra(extras.sugarG)!, 1)} g`]);
  if (extras.saturatedFatG !== undefined) extraRows.push(['Saturated fat', `${fmt(scaleExtra(extras.saturatedFatG)!, 1)} g`]);
  if (extras.saltG !== undefined) extraRows.push(['Salt', `${fmt(scaleExtra(extras.saltG)!, 1)} g`]);
  else if (extras.sodiumMg !== undefined) extraRows.push(['Sodium', `${fmt(Math.round((extras.sodiumMg * totalGrams) / 100))} mg`]);

  const submit = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    try {
      const n = name.trim();
      const r = await apiRequest<LogResult>('/api/nutrition/log/batch', {
        method: 'POST',
        body: JSON.stringify({
          date,
          meal,
          items: [{ name: (product.brand ? `${n} (${product.brand})` : n).slice(0, 80), grams: totalGrams, per100g, servingLabel: qty === 1 ? serving.label : `${qty} × ${serving.label}` }],
        }),
      });
      onLogged(r, n);
    } catch (e) {
      notify(errMsg(e, 'Could not add this product.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const prov = edited ? 'manual' : product.provenance;
  const source = edited
    ? 'Values corrected by you.'
    : product.sourceName
      ? `${product.sourceName}. Check the label.`
      : product.source === 'manual'
        ? 'Entered by you. Check the label.'
        : 'Product database. Check the label.';
  const fixed = (k: MacroKey) => !editing && !product.missing.includes(k);
  const editableFields = MACRO_FIELDS.filter((f) => !fixed(f.key));

  return (
    <div className="space-y-5">
      <BackButton onClick={onBack}>Back</BackButton>

      <div className="flex items-start gap-3">
        {isSafeImageUrl(product.imageUrl) && imgOk && (
          <img
            src={product.imageUrl}
            alt={`Photo of ${product.name}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgOk(false)}
            className="h-16 w-16 shrink-0 rounded-xl border border-black/10 dark:border-white/10 bg-white object-contain"
          />
        )}
        <div className="min-w-0">
          <h3 className="font-display text-xl font-bold leading-snug break-words">{nameNeeded ? 'Name this product' : product.name}</h3>
          {product.brand && <p className={`text-sm ${MUTED}`}>{product.brand}</p>}
          {product.category && <p className={`text-xs ${MUTED}`}>{product.category}</p>}
          <p className={`mt-0.5 text-xs ${MUTED}`}>
            Serving: {product.servingLabel}
            {product.servingAssumed ? ' (serving size assumed 100 g)' : ''}
          </p>
        </div>
      </div>

      {product.warnings.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3" role="note">
          {product.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2 text-xs">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" /> <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {nameNeeded && (
        <Field label="Product name" htmlFor="sp-name" error={tried && !nameOk ? 'Give the product a name.' : undefined}>
          <input id="sp-name" value={name === 'Unnamed product' ? '' : name} onChange={(e) => setName(e.target.value)} maxLength={120} className={INPUT} />
        </Field>
      )}

      {editableFields.length > 0 && (
        <fieldset className="space-y-2 rounded-xl border border-black/10 dark:border-white/10 p-3">
          <legend className="px-1 text-xs font-semibold">{product.missing.length ? 'Fill in from the label (per 100 g)' : 'Correct the values (per 100 g)'}</legend>
          <div className="grid grid-cols-2 gap-3">
            {editableFields.map((f) => {
              const required = product.missing.includes(f.key);
              const bad = tried && Number.isNaN(parseNum(values[f.key]));
              return (
                <Field
                  key={f.key}
                  label={`${f.label} (${f.unit})${required ? ' · required' : ''}`}
                  htmlFor={`sp-${f.key}`}
                  error={bad ? 'Enter a number from the label.' : undefined}
                >
                  <input
                    id={`sp-${f.key}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    required={required}
                    aria-invalid={bad}
                    value={values[f.key]}
                    onChange={(e) => setValues((p) => ({ ...p, [f.key]: e.target.value }))}
                    className={`${INPUT} font-mono-tabular`}
                  />
                </Field>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="space-y-2">
        <p className={`text-xs font-medium ${MUTED}`} id="sp-serving-label">
          Amount
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="sp-serving-label">
          {servings.map((s, i) => (
            <button
              key={`${s.label}-${i}`}
              type="button"
              role="radio"
              aria-checked={i === idx}
              onClick={() => setIdx(i)}
              className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition ${
                i === idx ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
              }`}
            >
              {i === 0 && servings.length > 1 ? `1 serving · ${s.label}` : s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 min-[420px]:items-end">
        <div className="space-y-1.5">
          <label htmlFor="sp-qty" className={`block text-xs font-medium ${MUTED}`}>
            Quantity ({serving.label === '100 g' ? '× 100 g' : '× serving'})
          </label>
          <QuantityStepper id="sp-qty" value={qty} onChange={setQty} step={0.25} min={0.25} max={100} />
        </div>
        <Field label="Meal" htmlFor="sp-meal">
          <MealSelect id="sp-meal" value={meal} onChange={setMeal} />
        </Field>
      </div>

      <div className="rounded-xl bg-black/4 dark:bg-white/5 p-4" aria-live="polite">
        <p className="font-mono-tabular text-3xl font-bold">
          {shown('kcal')} <span className={`text-sm font-medium ${MUTED}`}>kcal</span>
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {(
            [
              ['Protein', 'proteinG'],
              ['Carbs', 'carbsG'],
              ['Fat', 'fatG'],
            ] as Array<[string, MacroKey]>
          ).map(([l, k]) => (
            <div key={k}>
              <p className="font-mono-tabular text-sm font-semibold">{shown(k)} g</p>
              <p className={`text-[11px] ${MUTED}`}>{l}</p>
            </div>
          ))}
        </div>
        <p className={`mt-2 text-[11px] ${MUTED}`}>{fmt(totalGrams, 1)} g total</p>
        {extraRows.length > 0 && (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-black/8 dark:border-white/8 pt-3 text-xs">
            {extraRows.map(([l, v]) => (
              <div key={l} className="flex justify-between gap-2">
                <dt className={MUTED}>{l}</dt>
                <dd className="font-mono-tabular font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="space-y-1">
        <ProvenanceBadge value={prov} />
        <p className={`flex items-start gap-1.5 text-[11px] ${MUTED}`}>
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {source}
        </p>
      </div>

      {product.missing.length === 0 && (
        <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing} className={`${BTN_GHOST} w-full`}>
          {editing ? 'Done correcting values' : 'This looks wrong? Correct the values'}
        </button>
      )}

      {tried && problem && (
        <p className="text-xs text-red-500" role="alert">
          {problem}
        </p>
      )}
      <button type="button" onClick={() => void submit()} disabled={busy} className={`${BTN_PRIMARY} w-full`}>
        <Plus className="h-4 w-4" /> {busy ? 'Adding…' : `Add to ${MEAL_LABELS[meal]} (${prettyLogDate(date)})`}
      </button>
    </div>
  );
};

/* ───────────── Type the label in by hand ───────────── */
const ManualProductForm: React.FC<{
  onBack: () => void;
  onProduct: (p: FoodProduct) => void;
}> = ({ onBack, onProduct }) => {
  const [f, setF] = useState<ManualForm>({
    name: '',
    brand: '',
    servingLabel: '1 serving',
    servingGrams: '100',
    basis: 'per100g',
    kcal: '',
    proteinG: '',
    carbsG: '',
    fatG: '',
  });
  const [errors, setErrors] = useState<ManualErrors>({});
  const set = (k: keyof ManualForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    setErrors((p) => (p[k] ? { ...p, [k]: undefined } : p));
  };
  const basisLabel = f.basis === 'per100g' ? 'per 100 g' : 'per serving';

  const num = (k: MacroKey, label: string) => (
    <Field label={`${label} (${basisLabel})`} htmlFor={`mp-${k}`} error={errors[k]}>
      <input id={`mp-${k}`} type="number" inputMode="decimal" min="0" step="0.1" value={f[k]} onChange={set(k)} aria-invalid={Boolean(errors[k])} className={`${INPUT} font-mono-tabular`} />
    </Field>
  );

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const r = buildManualProduct(f);
        if (r.ok) {
          setErrors({});
          onProduct(r.product);
        } else setErrors(r.errors);
      }}
    >
      <BackButton onClick={onBack}>Back</BackButton>
      <div className="space-y-1">
        <h3 className="font-display text-xl font-bold">Enter this product by hand</h3>
        <p className={`text-sm ${MUTED}`}>Enter the nutrition information from the label.</p>
      </div>
      <Field label="Product name" htmlFor="mp-name" error={errors.name}>
        <input id="mp-name" data-autofocus value={f.name} onChange={set('name')} maxLength={120} className={INPUT} />
      </Field>
      <Field label="Brand (optional)" htmlFor="mp-brand">
        <input id="mp-brand" value={f.brand} onChange={set('brand')} maxLength={60} className={INPUT} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Serving label" htmlFor="mp-servingLabel" error={errors.servingLabel}>
          <input id="mp-servingLabel" value={f.servingLabel} onChange={set('servingLabel')} maxLength={80} className={INPUT} />
        </Field>
        <Field label="Serving size (g)" htmlFor="mp-servingGrams" error={errors.servingGrams}>
          <input id="mp-servingGrams" type="number" inputMode="decimal" min="1" step="0.1" value={f.servingGrams} onChange={set('servingGrams')} className={`${INPUT} font-mono-tabular`} />
        </Field>
      </div>
      <div className="space-y-2">
        <p className={`text-xs font-medium ${MUTED}`} id="mp-basis">
          The label lists values
        </p>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1" role="radiogroup" aria-labelledby="mp-basis">
          {(
            [
              ['per100g', 'Per 100 g'],
              ['perServing', 'Per serving'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={f.basis === v}
              onClick={() => setF((p) => ({ ...p, basis: v }))}
              className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${f.basis === v ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {num('kcal', 'Calories')}
        {num('proteinG', 'Protein g')}
        {num('carbsG', 'Carbs g')}
        {num('fatG', 'Fat g')}
      </div>
      <button type="submit" className={`${BTN_PRIMARY} w-full`}>
        Continue
      </button>
    </form>
  );
};

/* ───────────── Flow: photograph the label → check it → add it ───────────── */
type Step = { id: 'photo' } | { id: 'manual' } | { id: 'product'; product: FoodProduct };

export const LabelPhotoFlow: React.FC<{
  date: string;
  meal: MealType;
  onExit: () => void;
  onLogged: (r: LogResult, name: string) => void;
}> = ({ date, meal, onExit, onLogged }) => {
  const [step, setStep] = useState<Step>({ id: 'photo' });
  const toProduct = (product: FoodProduct) => setStep({ id: 'product', product });
  const restart = () => setStep({ id: 'photo' });

  if (step.id === 'product') return <ProductPanel product={step.product} date={date} meal={meal} onBack={restart} onLogged={onLogged} />;
  if (step.id === 'manual') return <ManualProductForm onBack={restart} onProduct={toProduct} />;
  return (
    <div className="space-y-3">
      <BackButton onClick={onExit}>Back to food search</BackButton>
      <PackagePhotoFlow onProduct={toProduct} onSearch={onExit} onManual={() => setStep({ id: 'manual' })} />
    </div>
  );
};
