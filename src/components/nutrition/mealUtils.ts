import type { DietTag, Meal } from '../../types/meals';
import type { Macros, MealType } from '../../types/nutrition';
import { defaultMealForHour } from '../../utils/nutritionMath';

export const REGION_LABELS: Record<Meal['region'], string> = {
  nigerian: 'Nigerian',
  west_african: 'West African',
  african: 'African',
  international: 'International',
};

export const DIET_LABELS: Record<DietTag, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
  halal: 'Halal',
  high_protein: 'High protein',
  budget: 'Budget',
  quick: 'Quick',
};

export const ALLERGEN_LABELS: Record<string, string> = {
  gluten: 'Gluten (wheat)',
  dairy: 'Milk / dairy',
  egg: 'Egg',
  fish: 'Fish',
  shellfish: 'Shellfish',
  peanut: 'Peanut / groundnut',
  tree_nut: 'Tree nuts',
  soy: 'Soy',
  sesame: 'Sesame',
};

export const COST_LABELS = { 1: 'Budget friendly', 2: 'Moderate cost', 3: 'Higher cost' } as const;
export const costSymbol = (tier: 1 | 2 | 3) => '₦'.repeat(tier);

/** Same rounding the server uses when it logs a meal. */
export function scaleMacros(m: Macros, servings: number): Macros {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { kcal: Math.round(m.kcal * servings), proteinG: r1(m.proteinG * servings), carbsG: r1(m.carbsG * servings), fatG: r1(m.fatG * servings) };
}

export function initialsOf(name: string): string {
  const words = name.replace(/\(.*?\)/g, '').split(/[\s/&-]+/).filter((w) => /^[A-Za-zÀ-ÿ]/.test(w));
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase();
}

/** The slot a meal is logged to when the person taps "Log" outside a meal-type context. */
export function slotFor(meal: Meal, preferred?: MealType | ''): MealType {
  if (preferred && meal.mealTypes.includes(preferred)) return preferred;
  const now = defaultMealForHour(new Date().getHours());
  return meal.mealTypes.includes(now) ? now : (meal.mealTypes[0] ?? now);
}
