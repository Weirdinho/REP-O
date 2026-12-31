/** Meal planning shared by the server, the website and the app: limits, day totals and the shopping list. */
import type { Meal } from '../types/meals.ts';
import type { Macros, MealType, NutritionGoals } from '../types/nutrition.ts';
import { sumMacros } from './nutritionMath.ts';

/** How far ahead each plan can go, today included. */
export const PLAN_DAYS = { free: 3, pro: 14 } as const;
export const MAX_PER_SLOT = 4;

export interface PlannedMeal extends Macros {
  id: string;
  date: string;
  meal: MealType;
  source: 'recipe' | 'saved';
  refId: string;
  name: string;
  servings: number;
  /** Set once it was added to the food diary. */
  loggedAt?: string;
}
export interface PlanDay { date: string; meals: PlannedMeal[]; totals: Macros; logged: Macros }
export interface ShoppingItem { name: string; grams: number; meals: string[] }
export interface MealPlanResponse {
  plan: 'free' | 'pro';
  from: string;
  days: PlanDay[];
  goals: Pick<NutritionGoals, 'calorieTarget' | 'proteinG' | 'carbsG' | 'fatG'> | null;
  maxDays: number;
  shopping: ShoppingItem[] | null;
  /** Planned saved meals are not broken down into ingredients, so they are missing from the list. */
  shoppingSkipped: number;
  proLocked: string[];
}

/** Ingredients for meals not eaten yet, grouped by ingredient. Weights are as eaten (cooked), as in the recipes. */
export function shoppingList(planned: PlannedMeal[], recipe: (id: string) => Meal | undefined): { items: ShoppingItem[]; skipped: number } {
  const by = new Map<string, ShoppingItem>();
  let skipped = 0;
  for (const p of planned) {
    if (p.loggedAt) continue;
    const m = p.source === 'recipe' ? recipe(p.refId) : undefined;
    if (!m) { skipped += 1; continue; }
    for (const i of m.ingredients) {
      const row = by.get(i.foodId) ?? { name: i.name, grams: 0, meals: [] };
      row.grams += i.grams * p.servings;
      if (!row.meals.includes(m.name)) row.meals.push(m.name);
      by.set(i.foodId, row);
    }
  }
  return { items: [...by.values()].map((r) => ({ ...r, grams: Math.max(5, Math.round(r.grams / 5) * 5) })).sort((a, b) => b.grams - a.grams || a.name.localeCompare(b.name)), skipped };
}

export const dayOf = (date: string, meals: PlannedMeal[], logged: Macros): PlanDay => ({ date, meals, totals: sumMacros(meals), logged });
export const grams = (g: number): string => (g >= 1000 ? `${Math.round(g / 100) / 10} kg` : `${g} g`);

/** What the day would come to: what is already in the diary plus what is planned and not eaten yet. */
export const expectedTotals = (d: PlanDay): Macros => sumMacros([d.logged, ...d.meals.filter((m) => !m.loggedAt)]);

export function dayVerdict(d: PlanDay, goals: MealPlanResponse['goals']): string {
  if (!d.meals.length) return 'Nothing planned yet.';
  if (!goals) return 'Set your goals to see how this day compares.';
  const t = expectedTotals(d), k = Math.round(goals.calorieTarget - t.kcal), p = Math.round(goals.proteinG - t.proteinG);
  const kcal = Math.abs(k) <= goals.calorieTarget * 0.07 ? 'Close to your calorie target' : k > 0 ? `${k} kcal still open` : `${-k} kcal over your target`;
  return `${kcal}, ${p <= goals.proteinG * 0.07 ? 'protein covered' : `${p} g protein to go`}.`;
}
