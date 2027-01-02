import React, { useEffect, useId, useState } from 'react';
import { SkeletonRows } from '../Skeleton';
import { X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { ALLERGENS, DIET_OPTIONS } from '../../types/meals';
import type { Allergen, DietTag, MealPreferences } from '../../types/meals';
import { BTN_GHOST, BTN_PRIMARY, MUTED, ProBadge, Sheet, INPUT, errMsg } from './ui';

const TagInput: React.FC<{ label: string; hint: string; value: string[]; onChange: (v: string[]) => void; max: number; placeholder: string }> = ({
  label,
  hint,
  value,
  onChange,
  max,
  placeholder,
}) => {
  const id = useId();
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((p) => p.trim().toLowerCase().slice(0, 40))
      .filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])].slice(0, max));
    setDraft('');
  };
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={`block text-xs font-medium ${MUTED}`}>
        {label}
      </label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Tags: ${value.join(", ")}`}>
          {value.map((t) => (
            <li key={t} className="inline-flex items-center gap-1 rounded-lg border border-black/12 dark:border-white/12 pl-2.5 text-xs font-semibold">
              {t}
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x !== t))}
                aria-label={`Remove ${t}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:text-red-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        value={draft}
        maxLength={40}
        disabled={value.length >= max}
        onChange={(e) => {
          if (e.target.value.includes(',')) add(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => add(draft)}
        placeholder={value.length >= max ? `Limit of ${max} reached` : placeholder}
        className={INPUT}
      />
      <p className={`text-[11px] ${MUTED}`}>
        {hint} {value.length}/{max}
      </p>
    </div>
  );
};

const Check: React.FC<{ checked: boolean; label: string; onChange: () => void }> = ({ checked, label, onChange }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    onClick={onChange}
    className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
      checked ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
    }`}
  >
    {label}
  </button>
);

export const MealPreferencesSheet: React.FC<{ isPro: boolean; onClose: () => void; onSaved: (p: MealPreferences) => void }> = ({ isPro, onClose, onSaved }) => {
  const { notify, openPro } = useApp();
  const [prefs, setPrefs] = useState<MealPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    apiRequest<{ preferences: MealPreferences }>('/api/meals/preferences')
      .then((r) => !cancelled && setPrefs(r.preferences))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load your preferences.')));
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const toggle = <T extends string>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    if (!prefs) return;
    setBusy(true);
    try {
      const r = await apiRequest<{ preferences: MealPreferences }>('/api/meals/preferences', { method: 'PUT', body: JSON.stringify(prefs) });
      notify('Meal preferences saved', 'success');
      onSaved(r.preferences);
    } catch (e) {
      notify(errMsg(e, 'Could not save your preferences.'), 'error');
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Meal preferences"
      onClose={onClose}
      footer={
        prefs ? (
          <button type="button" onClick={save} disabled={busy} className={`${BTN_PRIMARY} w-full`}>
            {busy ? 'Saving…' : 'Save preferences'}
          </button>
        ) : undefined
      }
    >
      {error ? (
        <div className="space-y-2 py-4 text-center" role="alert">
          <p className="text-sm">{error}</p>
          <button type="button" onClick={() => setNonce((n) => n + 1)} className={BTN_GHOST}>
            Try again
          </button>
        </div>
      ) : !prefs ? (
        <SkeletonRows rows={5} picture={false} label="Loading preferences" />
      ) : (
        <div className="space-y-6">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Diet</legend>
            <div className="flex flex-wrap gap-2">
              {DIET_OPTIONS.map((d) => (
                <Check key={d.id} label={d.label} checked={prefs.diets.includes(d.id)} onChange={() => setPrefs({ ...prefs, diets: toggle<DietTag>(prefs.diets, d.id) })} />
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Allergens to avoid</legend>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => (
                <Check key={a.id} label={a.label} checked={prefs.allergens.includes(a.id)} onChange={() => setPrefs({ ...prefs, allergens: toggle<Allergen>(prefs.allergens, a.id) })} />
              ))}
            </div>
            <p className={`text-[11px] ${MUTED}`}>
              Meals containing these are hidden. Allergen tags are a best-effort guide, not a guarantee: always check ingredient labels, especially with a serious allergy.
            </p>
          </fieldset>

          <TagInput
            label="Ingredients you dislike"
            hint="Type and press Enter or comma."
            value={prefs.dislikes}
            max={30}
            placeholder="e.g. okra, liver"
            onChange={(dislikes) => setPrefs({ ...prefs, dislikes })}
          />
          {isPro ? (
            <TagInput
              label="What is in your kitchen (pantry)"
              hint="Ideas that use these rank higher."
              value={prefs.pantry}
              max={40}
              placeholder="e.g. rice, eggs, beans"
              onChange={(pantry) => setPrefs({ ...prefs, pantry })}
            />
          ) : (
            <div className="space-y-1.5 rounded-xl border border-black/10 dark:border-white/10 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                Pantry matching <ProBadge />
              </p>
              <p className={`text-xs ${MUTED}`}>Tell us what is in your kitchen and Pro ranks ideas that use it higher. Everything else here is free.</p>
              <button type="button" onClick={() => openPro('pantry')} className={BTN_GHOST}>
                See what Pro adds
              </button>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Budget</legend>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/5 dark:bg-white/5 p-1" role="radiogroup">
              {(
                [
                  [1, '₦', 'Budget only'],
                  [2, '₦₦', 'Up to moderate'],
                  [3, '₦₦₦', 'Any price'],
                ] as const
              ).map(([v, sym, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={prefs.maxCostTier === v}
                  aria-label={label}
                  onClick={() => setPrefs({ ...prefs, maxCostTier: v })}
                  className={`min-h-[44px] rounded-lg text-xs font-semibold transition ${prefs.maxCostTier === v ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}
                >
                  <span className="font-mono-tabular">{sym}</span>
                  <span className="block text-[10px] font-medium">{label}</span>
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </Sheet>
  );
};
