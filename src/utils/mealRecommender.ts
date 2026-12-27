import type { Macros, MealType } from '../types/nutrition.ts';
import type { Meal, MealPreferences, MealRecommendation } from '../types/meals.ts';

export const DEFAULT_PREFERENCES: MealPreferences = { diets: [], allergens: [], dislikes: [], pantry: [], maxCostTier: 3 };
export type MealGoal = 'lose' | 'maintain' | 'gain';

/** Share of the day's remaining calories aimed at each meal when all are still to come. */
const SLOT_SHARE: Record<MealType, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
/** Typical per-slot calories when no goals are set. */
const DEFAULT_SLOT_KCAL: Record<MealType, number> = { breakfast: 400, lunch: 600, dinner: 600, snack: 200 };

const round = (n: number, d = 0) => {
  const k = 10 ** d;
  return Math.round(n * k) / k;
};
const norm = (s: string) => s.toLowerCase().trim();

export function slotTarget(
  mealType: MealType,
  remaining: Macros | null,
  loggedTypes: MealType[],
  goal: MealGoal,
): Macros {
  if (!remaining) {
    const f = goal === 'lose' ? 0.85 : goal === 'gain' ? 1.2 : 1;
    const kcal = DEFAULT_SLOT_KCAL[mealType] * f;
    return { kcal: round(kcal), proteinG: round((kcal * 0.25) / 4), carbsG: round((kcal * 0.45) / 4), fatG: round((kcal * 0.3) / 9) };
  }
  const open = (['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).filter((t) => t === mealType || !loggedTypes.includes(t));
  const total = open.reduce((s, t) => s + SLOT_SHARE[t], 0);
  const share = SLOT_SHARE[mealType] / total;
  const k = Math.max(0, share);
  return {
    kcal: round(Math.max(120, remaining.kcal * k)),
    proteinG: round(Math.max(0, remaining.proteinG * k)),
    carbsG: round(Math.max(0, remaining.carbsG * k)),
    fatG: round(Math.max(0, remaining.fatG * k)),
  };
}

export function isEligible(meal: Meal, prefs: MealPreferences, mealType?: MealType): boolean {
  if (mealType && !meal.mealTypes.includes(mealType)) return false;
  if (meal.costTier > prefs.maxCostTier) return false;
  if (meal.allergens.some((a) => prefs.allergens.includes(a))) return false;
  if (prefs.diets.some((d) => !meal.diets.includes(d))) return false;
  if (prefs.dislikes.length) {
    const hay = norm(`${meal.name} ${meal.ingredients.map((i) => `${i.name} ${i.keywords.join(' ')}`).join(' ')}`);
    if (prefs.dislikes.some((d) => d && hay.includes(norm(d)))) return false;
  }
  return true;
}

export function pantryMatches(meal: Meal, pantry: string[]): string[] {
  const out: string[] = [];
  for (const p of pantry.map(norm).filter(Boolean)) {
    const hit = meal.ingredients.some((i) => i.keywords.some((k) => k.includes(p) || p.includes(k)) || norm(i.name).includes(p));
    if (hit) out.push(p);
  }
  return out;
}

const SERVING_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5];

function bestServings(meal: Meal, targetKcal: number): number {
  let best = 1;
  let bestErr = Infinity;
  for (const s of SERVING_STEPS) {
    const err = Math.abs(meal.perServing.kcal * s - targetKcal);
    if (err < bestErr - 1e-9) {
      best = s;
      bestErr = err;
    }
  }
  return best;
}

/** Stable pseudo-random number in [0,1) so suggestions rotate day to day but do not flicker on refresh. */
function jitter(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

export interface RecommendInput {
  meals: Meal[];
  mealType: MealType;
  date: string;
  goal: MealGoal;
  /** Remaining allowance for the day; null for accounts without goals or without personalisation. */
  remaining: Macros | null;
  loggedTypes: MealType[];
  prefs: MealPreferences;
  favorites: Set<string>;
  /** mealId -> days since it was last shown (0 = today). */
  lastShownDaysAgo: Map<string, number>;
  /** mealId -> times shown in the last 30 days. */
  shownCount: Map<string, number>;
  exclude: Set<string>;
  personalised: boolean;
  /** Pantry matching is a Pro convenience; defaults to `personalised`. */
  usePantry?: boolean;
  limit: number;
}

export function recommendMeals(input: RecommendInput): { recommendations: MealRecommendation[]; target: Macros } {
  const { meals, mealType, prefs, personalised } = input;
  const target = slotTarget(mealType, personalised ? input.remaining : null, input.loggedTypes, input.goal);
  const pantry = (input.usePantry ?? personalised) ? prefs.pantry : [];

  const scored = meals
    .filter((m) => !input.exclude.has(m.id) && isEligible(m, prefs, mealType))
    .map((meal) => {
      const servings = bestServings(meal, target.kcal);
      const scaled: Macros = {
        kcal: round(meal.perServing.kcal * servings),
        proteinG: round(meal.perServing.proteinG * servings, 1),
        carbsG: round(meal.perServing.carbsG * servings, 1),
        fatG: round(meal.perServing.fatG * servings, 1),
      };
      const reasons: string[] = [];
      let score = 0;

      const kcalErr = Math.abs(scaled.kcal - target.kcal) / Math.max(target.kcal, 1);
      score -= Math.min(kcalErr, 1) * 40;
      if (kcalErr <= 0.15) reasons.push(`Close to your ~${target.kcal} kcal for this meal`);

      const proteinErr = Math.abs(scaled.proteinG - target.proteinG) / Math.max(target.proteinG, 10);
      score -= Math.min(proteinErr, 1.5) * 12;
      const proteinShare = (scaled.proteinG * 4) / Math.max(scaled.kcal, 1);
      if (input.goal === 'lose') {
        score += proteinShare * 30;
        if (proteinShare >= 0.25) reasons.push('High protein for its calories, which helps while cutting');
      } else if (input.goal === 'gain') {
        score += Math.min(scaled.proteinG, 45) * 0.35;
        if (scaled.proteinG >= 30) reasons.push(`${Math.round(scaled.proteinG)} g protein to support muscle gain`);
      } else {
        score += proteinShare * 12;
      }

      const matches = pantryMatches(meal, pantry);
      if (matches.length) {
        score += Math.min(matches.length, 3) * 8;
        reasons.push(`Uses what you have: ${matches.slice(0, 3).join(', ')}`);
      }
      const favorite = input.favorites.has(meal.id);
      if (favorite) {
        score += 10;
        reasons.push('One of your favourites');
      }
      score += (3 - meal.costTier) * 2;
      if (meal.costTier === 1) reasons.push('Budget-friendly');
      if (meal.region === 'nigerian' || meal.region === 'west_african') score += 3;
      if (meal.prepMinutes <= 20) score += 1;

      const ago = input.lastShownDaysAgo.get(meal.id);
      if (ago !== undefined) score -= ago <= 3 ? 30 : ago <= 7 ? 25 : ago <= 14 ? 12 : 4;
      score -= (input.shownCount.get(meal.id) ?? 0) * 3;
      score += (jitter(`${meal.id}:${input.date}`) - 0.5) * 8;

      if (!reasons.length) reasons.push(`Fits ${mealType === 'snack' ? 'a snack' : mealType}`);
      const rec: MealRecommendation = { meal, servings, scaled, reasons: reasons.slice(0, 3), pantryMatches: matches, isFavorite: favorite };
      return { rec, score };
    })
    .sort((a, b) => b.score - a.score);

  return { recommendations: scored.slice(0, input.limit).map((s) => s.rec), target };
}
