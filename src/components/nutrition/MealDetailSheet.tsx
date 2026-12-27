import React, { useState } from 'react';
import { AlertTriangle, Lock, Plus } from 'lucide-react';
import type { Meal } from '../../types/meals';
import { MEAL_LABELS, MEAL_TYPES } from '../../types/nutrition';
import type { MealType } from '../../types/nutrition';
import { BTN_GHOST, BTN_PRIMARY, Field, INPUT, MUTED, MacroLine, QuantityStepper, Sheet, fmt } from './ui';
import { ALLERGEN_LABELS, scaleMacros } from './mealUtils';
import { FavoriteButton, MealBadges, MealMeta, MealTile } from './MealCard';

export const MealDetailSheet: React.FC<{
  meal: Meal;
  servings: number;
  slot: MealType;
  favorite: boolean;
  isPro: boolean;
  logging: boolean;
  onFavorite: () => void;
  onLog: (meal: MealType, servings: number) => void;
  onUpgrade: () => void;
  onClose: () => void;
}> = ({ meal, servings: initial, slot, favorite, isPro, logging, onFavorite, onLog, onUpgrade, onClose }) => {
  const [servings, setServings] = useState(initial);
  const [target, setTarget] = useState<MealType>(slot);
  const m = scaleMacros(meal.perServing, servings);

  return (
    <Sheet
      title={meal.name}
      onClose={onClose}
      footer={
        isPro ? (
          <button type="button" onClick={() => onLog(target, servings)} disabled={logging} className={`${BTN_PRIMARY} w-full`}>
            <Plus className="h-4 w-4" /> {logging ? 'Logging…' : `Log this meal to ${MEAL_LABELS[target]}`}
          </button>
        ) : (
          <button type="button" onClick={onUpgrade} className={`${BTN_GHOST} w-full`}>
            <Lock className="h-4 w-4" /> Upgrade to Pro to log meals
          </button>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <MealTile name={meal.name} size="lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className={`text-sm ${MUTED}`}>{meal.summary}</p>
            <MealMeta meal={meal} />
          </div>
          <FavoriteButton on={favorite} name={meal.name} onClick={onFavorite} />
        </div>
        <MealBadges meal={meal} />

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 min-[420px]:items-end">
          <div className="space-y-1.5">
            <label htmlFor="md-servings" className={`block text-xs font-medium ${MUTED}`}>
              Servings ({meal.servingLabel})
            </label>
            <QuantityStepper id="md-servings" value={servings} onChange={setServings} step={0.5} min={0.5} max={4} label="Servings" />
          </div>
          {isPro && (
            <Field label="Log to" htmlFor="md-meal">
              <select id="md-meal" value={target} onChange={(e) => setTarget(e.target.value as MealType)} className={INPUT}>
                {MEAL_TYPES.map((t) => (
                  <option key={t} value={t} className="text-black">
                    {MEAL_LABELS[t]}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <div className="rounded-xl bg-black/4 dark:bg-white/5 p-4" aria-live="polite">
          <p className="font-mono-tabular text-3xl font-bold">
            {fmt(m.kcal)} <span className={`text-sm font-medium ${MUTED}`}>kcal</span>
          </p>
          <MacroLine proteinG={m.proteinG} carbsG={m.carbsG} fatG={m.fatG} />
          <p className={`mt-2 text-[11px] ${MUTED}`}>
            Estimated from typical recipes; portion, oil and meat change the numbers.
            {meal.estimateNote ? ` ${meal.estimateNote}` : ''}
          </p>
        </div>

        <section aria-labelledby="md-ing">
          <h3 id="md-ing" className="font-display text-base font-bold">
            Ingredients <span className={`text-xs font-medium ${MUTED}`}>for {servings} serving{servings === 1 ? '' : 's'}</span>
          </h3>
          <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">
            {meal.ingredients.map((i) => (
              <li key={`${i.foodId}-${i.name}`} className="flex items-start justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block">{i.name}</span>
                  {servings !== 1 && <span className={`block text-[11px] ${MUTED}`}>per serving: {i.amount}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono-tabular font-semibold">{fmt(i.grams * servings, 0)} g</span>
                  {servings === 1 && <span className={`block max-w-[10rem] text-[11px] ${MUTED}`}>{i.amount}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="md-steps">
          <h3 id="md-steps" className="font-display text-base font-bold">
            Preparation
          </h3>
          <ol className="mt-2 space-y-3">
            {meal.steps.map((s, idx) => (
              <li key={idx} className="flex gap-3 text-sm">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#B7F36B] font-mono-tabular text-xs font-bold text-[#0B0D0C]" aria-hidden="true">
                  {idx + 1}
                </span>
                <span>
                  <span className="sr-only">Step {idx + 1}: </span>
                  {s}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-xl border border-black/10 dark:border-white/10 p-3 text-xs" aria-labelledby="md-all">
          <h3 id="md-all" className="flex items-center gap-1.5 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" /> Allergens
          </h3>
          <p className="mt-1">{meal.allergens.length ? `Contains: ${meal.allergens.map((a) => ALLERGEN_LABELS[a] ?? a).join(', ')}.` : 'No common allergens are tagged for this recipe.'}</p>
          <p className={`mt-1 ${MUTED}`}>Check ingredient labels: tags are a guide, not a guarantee.</p>
        </section>
      </div>
    </Sheet>
  );
};
