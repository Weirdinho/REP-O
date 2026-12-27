import React from 'react';
import { Clock, Heart, Plus, RefreshCw, Sparkles, Lock } from 'lucide-react';
import type { Meal } from '../../types/meals';
import { MEAL_LABELS } from '../../types/nutrition';
import type { MealType } from '../../types/nutrition';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED, MacroLine, QuantityStepper, fmt } from './ui';
import { COST_LABELS, DIET_LABELS, REGION_LABELS, costSymbol, initialsOf, scaleMacros } from './mealUtils';

export const Chip: React.FC<{ children: React.ReactNode; accent?: boolean; title?: string }> = ({ children, accent, title }) => (
  <span
    title={title}
    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
      accent ? 'border-[#B7F36B]/60 text-[#3F6B0E] dark:text-[#B7F36B]' : 'border-black/12 dark:border-white/12'
    }`}
  >
    {children}
  </span>
);

/** Typographic tile that stands in for a photo (the catalogue has no images). */
export const MealTile: React.FC<{ name: string; size?: 'md' | 'lg' }> = ({ name, size = 'md' }) => (
  <span
    aria-hidden="true"
    className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-[#B7F36B]/40 bg-[#B7F36B]/10 font-display font-bold tracking-tight text-[#3F6B0E] dark:text-[#B7F36B] ${
      size === 'lg' ? 'h-16 w-16 text-2xl' : 'h-12 w-12 text-base'
    }`}
  >
    {initialsOf(name)}
  </span>
);

export const MealBadges: React.FC<{ meal: Meal }> = ({ meal }) => {
  const special = new Set(['budget', 'quick']);
  return (
    <div className="flex flex-wrap gap-1.5">
      {meal.isEstimate && <Chip title="Numbers are estimated from typical recipes">Estimate</Chip>}
      <Chip accent>{REGION_LABELS[meal.region]}</Chip>
      {meal.diets.includes('budget') && <Chip>Budget</Chip>}
      {meal.diets.includes('quick') && <Chip>Quick</Chip>}
      {meal.diets.filter((d) => !special.has(d)).map((d) => (
        <Chip key={d}>{DIET_LABELS[d]}</Chip>
      ))}
    </div>
  );
};

export const MealMeta: React.FC<{ meal: Meal }> = ({ meal }) => (
  <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${MUTED}`}>
    <span className="inline-flex items-center gap-1">
      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {meal.prepMinutes} min
    </span>
    <span aria-label={COST_LABELS[meal.costTier]} title={COST_LABELS[meal.costTier]} className="font-mono-tabular">
      <span className="text-[#3F6B0E] dark:text-[#B7F36B]">{costSymbol(meal.costTier)}</span>
      <span className="opacity-40">{'₦'.repeat(3 - meal.costTier)}</span>
    </span>
    <span>{meal.servingLabel}</span>
  </p>
);

export const FavoriteButton: React.FC<{ on: boolean; name: string; onClick: () => void; busy?: boolean }> = ({ on, name, onClick, busy }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={busy}
    aria-pressed={on}
    aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-[#B7F36B] disabled:opacity-50"
  >
    <Heart className={`h-5 w-5 ${on ? 'fill-[#B7F36B] text-[#B7F36B]' : 'text-[#5A635C] dark:text-[#929B94]'}`} />
  </button>
);

export const MealCard: React.FC<{
  meal: Meal;
  servings: number;
  onServings: (n: number) => void;
  slot: MealType;
  favorite: boolean;
  onFavorite: () => void;
  onOpen: () => void;
  onLog: () => void;
  logging?: boolean;
  isPro: boolean;
  reasons?: string[];
  pantryMatches?: string[];
  onReplace?: () => void;
  replacing?: boolean;
}> = ({ meal, servings, onServings, slot, favorite, onFavorite, onOpen, onLog, logging, isPro, reasons = [], pantryMatches = [], onReplace, replacing }) => {
  const m = scaleMacros(meal.perServing, servings);
  return (
    <article className={`${CARD} p-4`} aria-label={meal.name} aria-busy={replacing}>
      <div className="flex items-start gap-3">
        <MealTile name={meal.name} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
            <h3 className="font-display text-base font-bold leading-snug">{meal.name}</h3>
          </button>
          <p className={`mt-0.5 text-xs ${MUTED}`}>{meal.summary}</p>
        </div>
        <FavoriteButton on={favorite} name={meal.name} onClick={onFavorite} />
      </div>

      <div className="mt-3 space-y-2">
        <MealBadges meal={meal} />
        <MealMeta meal={meal} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/4 dark:bg-white/5 p-3">
        <div aria-live="polite">
          <p className="font-mono-tabular text-2xl font-bold">
            {fmt(m.kcal)} <span className={`text-xs font-medium ${MUTED}`}>kcal</span>
          </p>
          <MacroLine proteinG={m.proteinG} carbsG={m.carbsG} fatG={m.fatG} />
          <p className={`text-[11px] ${MUTED}`}>
            for {servings} serving{servings === 1 ? '' : 's'} · estimate
          </p>
        </div>
        <QuantityStepper value={servings} onChange={onServings} step={0.5} min={0.5} max={4} label={`Servings of ${meal.name}`} />
      </div>

      {(reasons.length > 0 || pantryMatches.length > 0) && (
        <div className="mt-3 space-y-1.5">
          {reasons.length > 0 && (
            <ul className={`space-y-0.5 text-xs ${MUTED}`}>
              {reasons.map((r) => (
                <li key={r} className="flex items-start gap-1.5">
                  <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[#B7F36B]" aria-hidden="true" /> <span>{r}</span>
                </li>
              ))}
            </ul>
          )}
          {pantryMatches.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className={MUTED}>Uses what you have:</span>
              {pantryMatches.map((p) => (
                <Chip key={p} accent>
                  {p}
                </Chip>
              ))}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={onLog} disabled={logging} className={`${isPro ? BTN_PRIMARY : BTN_GHOST} col-span-2 !text-sm`}>
          {isPro ? (
            <>
              <Plus className="h-4 w-4" /> {logging ? 'Logging…' : `Log to ${MEAL_LABELS[slot]}`}
            </>
          ) : (
            <>
              <Lock className="h-4 w-4" /> Log with Pro
            </>
          )}
        </button>
        <button type="button" onClick={onOpen} className={BTN_GHOST}>
          Recipe & details
        </button>
        {onReplace ? (
          <button type="button" onClick={onReplace} disabled={replacing} className={BTN_GHOST}>
            <RefreshCw className={`h-3.5 w-3.5 ${replacing ? 'animate-spin' : ''}`} /> Show another
          </button>
        ) : (
          <span />
        )}
      </div>
    </article>
  );
};
