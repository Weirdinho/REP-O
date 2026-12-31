/** Pure nutrition calculations shared by the server, the website and the mobile app. */
import type {
  ActivityLevel,
  Food,
  FoodEntry,
  Macros,
  MealType,
  NutritionGoals,
  NutritionObjective,
  OilLevel,
  Sex,
} from '../types/nutrition.ts';

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, { label: string; hint: string }> = {
  sedentary: { label: 'Sedentary', hint: 'Desk job, little exercise' },
  light: { label: 'Lightly active', hint: 'Exercise 1–3 days a week' },
  moderate: { label: 'Moderately active', hint: 'Exercise 3–5 days a week' },
  active: { label: 'Very active', hint: 'Hard exercise 6–7 days a week' },
  very_active: { label: 'Athlete / physical job', hint: 'Twice-daily training or a very physical job' },
};

export const OBJECTIVE_LABELS: Record<NutritionObjective, string> = {
  lose: 'Lose weight',
  maintain: 'Maintain weight',
  gain: 'Build muscle',
};

const round = (n: number, step = 1) => Math.round(n / step) * step;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Mifflin–St Jeor resting energy expenditure (kcal/day). */
export function calculateBmr(sex: Sex, age: number, heightCm: number, weightKg: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function calculateTdee(bmr: number, activity: ActivityLevel): number {
  return bmr * ACTIVITY_FACTORS[activity];
}

export interface TargetInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  objective: NutritionObjective;
}

export interface CalculatedTargets {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/**
 * Calorie and macro targets. Deficit of 20% to lose weight (never below a safe floor),
 * 10% surplus to build muscle. Protein 2.0 / 1.8 / 1.6 g per kg, fat ≥ 25% of calories (≥ 0.6 g/kg),
 * carbohydrate fills the rest.
 */
export function calculateTargets(input: TargetInput): CalculatedTargets {
  const bmr = calculateBmr(input.sex, input.age, input.heightCm, input.weightKg);
  const tdee = calculateTdee(bmr, input.activity);
  const floor = input.sex === 'male' ? 1500 : 1200;
  let calories = tdee;
  if (input.objective === 'lose') calories = Math.max(floor, tdee * 0.8);
  if (input.objective === 'gain') calories = tdee * 1.1;
  calories = round(calories, 10);

  return { bmr: Math.round(bmr), tdee: Math.round(tdee), calorieTarget: calories, ...macrosForCalories(calories, input.weightKg, input.objective) };
}

/** Protein 2.0 / 1.6 / 1.8 g per kg (lose / maintain / gain), fat at least 25% of calories and 0.6 g/kg, carbohydrate fills the rest. */
export function macrosForCalories(calories: number, weightKg: number, objective: NutritionObjective): { proteinG: number; carbsG: number; fatG: number } {
  const proteinPerKg = objective === 'lose' ? 2.0 : objective === 'gain' ? 1.8 : 1.6;
  const proteinG = round(weightKg * proteinPerKg);
  const fatG = round(Math.max(weightKg * 0.6, (calories * 0.25) / 9));
  const carbsG = Math.max(0, round((calories - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, carbsG, fatG };
}

export function macroCalories(m: Pick<Macros, 'proteinG' | 'carbsG' | 'fatG'>): number {
  return m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9;
}

export const ZERO_MACROS: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

export function sumMacros(items: Array<Partial<Macros>>): Macros {
  const t = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const i of items) {
    t.kcal += i.kcal ?? 0;
    t.proteinG += i.proteinG ?? 0;
    t.carbsG += i.carbsG ?? 0;
    t.fatG += i.fatG ?? 0;
  }
  return { kcal: Math.round(t.kcal), proteinG: round1(t.proteinG), carbsG: round1(t.carbsG), fatG: round1(t.fatG) };
}

/** One tablespoon of oil (about 13.5 g) in a 300 g plate, per 100 g of food. */
export const OIL_STEP_G = 4.5;
export const OIL_HINT = 'About one tablespoon of oil per 300 g plate';

/**
 * The same food cooked with about a tablespoon less or more oil per 300 g plate. Less oil can remove at most half of the listed fat,
 * because the rest comes from the food itself. Only fat and calories change.
 */
export function adjustForOil<T extends Pick<Food, 'per100g'> & { oilVaries?: boolean }>(food: T, oil: OilLevel | undefined): T {
  if (!oil || oil === 'usual' || !food.oilVaries) return food;
  const d = oil === 'more' ? OIL_STEP_G : -Math.min(OIL_STEP_G, food.per100g.fatG / 2);
  return { ...food, per100g: { ...food.per100g, fatG: round1(food.per100g.fatG + d), kcal: Math.round(food.per100g.kcal + d * 9) } };
}

/** Nutrition for `quantity` servings of `servingGrams` grams of a food. */
export function macrosForPortion(food: Pick<Food, 'per100g'>, servingGrams: number, quantity: number): Macros {
  const grams = servingGrams * quantity;
  const f = grams / 100;
  return {
    kcal: Math.round(food.per100g.kcal * f),
    proteinG: round1(food.per100g.proteinG * f),
    carbsG: round1(food.per100g.carbsG * f),
    fatG: round1(food.per100g.fatG * f),
  };
}

export function remainingCalories(goals: Pick<NutritionGoals, 'calorieTarget'> | null, consumed: number): number | null {
  return goals ? Math.round(goals.calorieTarget - consumed) : null;
}

/** 0..1+ progress against a target (never NaN). */
export function progressOf(value: number, target: number | undefined | null): number {
  if (!target || target <= 0) return 0;
  return value / target;
}

export function groupByMeal(entries: FoodEntry[]) {
  const out: Record<'breakfast' | 'lunch' | 'dinner' | 'snack', FoodEntry[]> = {
    breakfast: [],
    lunch: [],
    dinner: [],
    snack: [],
  };
  for (const e of entries) out[e.meal].push(e);
  return out;
}

export function todayLocal(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Default meal slot by local time of day. */
export function defaultMealForHour(hour: number): MealType {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 15 && hour < 17) return 'snack';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}
