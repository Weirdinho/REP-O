/** Pure helpers for the meal-ideas screens (shared by the mobile app and tests). */
import type { Meal } from '../types/meals.ts';
import type { Macros, MealType } from '../types/nutrition.ts';
import { defaultMealForHour } from './barcodeClient.ts';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Same rounding the server uses when it logs a meal. */
export function scaleMacros(m: Macros, servings: number): Macros {
  return { kcal: Math.round(m.kcal * servings), proteinG: r1(m.proteinG * servings), carbsG: r1(m.carbsG * servings), fatG: r1(m.fatG * servings) };
}

export function recommendationPath(o: { mealType: MealType; date: string; limit: number; exclude: string[] }): string {
  const ex = o.exclude.slice(-60);
  return `/api/meals/recommendations?mealType=${o.mealType}&date=${o.date}&limit=${o.limit}${ex.length ? `&exclude=${encodeURIComponent(ex.join(','))}` : ''}`;
}

export function browsePath(o: { mealType?: MealType | ''; q?: string; diet?: string; maxCost?: number }): string {
  const p: string[] = [];
  if (o.mealType) p.push(`mealType=${o.mealType}`);
  if (o.q?.trim()) p.push(`q=${encodeURIComponent(o.q.trim())}`);
  if (o.diet) p.push(`diet=${encodeURIComponent(o.diet)}`);
  if (o.maxCost) p.push(`maxCost=${o.maxCost}`);
  return `/api/meals${p.length ? `?${p.join('&')}` : ''}`;
}

/** Adds comma/newline separated tags (lowercased, trimmed, 40 chars max, de-duplicated) up to `max`. */
export function addTags(existing: string[], raw: string, max: number): string[] {
  const parts = raw
    .split(/[,\n]/)
    .map((p) => p.trim().toLowerCase().slice(0, 40))
    .filter(Boolean);
  return [...new Set([...existing, ...parts])].slice(0, max);
}

/** The slot a meal is logged to: the preferred one if the meal suits it, else by time of day, else its first type. */
export function slotFor(meal: Pick<Meal, 'mealTypes'>, preferred?: MealType | '', hour = new Date().getHours()): MealType {
  if (preferred && meal.mealTypes.includes(preferred)) return preferred;
  const now = defaultMealForHour(hour);
  return meal.mealTypes.includes(now) ? now : (meal.mealTypes[0] ?? now);
}

/** Remaining allowance after logging something, never below zero. */
export function subtractLogged<T extends Macros>(remaining: T, logged: Macros): T {
  const z = (n: number) => Math.max(0, r1(n));
  return { ...remaining, kcal: Math.max(0, Math.round(remaining.kcal - logged.kcal)), proteinG: z(remaining.proteinG - logged.proteinG), carbsG: z(remaining.carbsG - logged.carbsG), fatG: z(remaining.fatG - logged.fatG) };
}

export const costSymbol = (tier: 1 | 2 | 3) => '₦'.repeat(tier);
