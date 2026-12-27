/** Shared (server, web, mobile) types for meal recommendations. */
import type { Macros, MealType } from './nutrition.ts';

export type DietTag = 'vegetarian' | 'vegan' | 'pescatarian' | 'halal' | 'high_protein' | 'budget' | 'quick';
export type Allergen = 'gluten' | 'dairy' | 'egg' | 'fish' | 'shellfish' | 'peanut' | 'tree_nut' | 'soy' | 'sesame';

export const ALLERGENS: Array<{ id: Allergen; label: string }> = [
  { id: 'gluten', label: 'Gluten (wheat)' },
  { id: 'dairy', label: 'Milk / dairy' },
  { id: 'egg', label: 'Egg' },
  { id: 'fish', label: 'Fish' },
  { id: 'shellfish', label: 'Shellfish' },
  { id: 'peanut', label: 'Peanut / groundnut' },
  { id: 'tree_nut', label: 'Tree nuts' },
  { id: 'soy', label: 'Soy' },
  { id: 'sesame', label: 'Sesame' },
];

/** Diets a person can ask for. "halal" and the pescatarian/vegetarian/vegan tags are filters on meal.diets. */
export const DIET_OPTIONS: Array<{ id: DietTag; label: string }> = [
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'pescatarian', label: 'Pescatarian' },
  { id: 'halal', label: 'Halal' },
];

export interface MealIngredient {
  /** Matches a Food id in src/data/foods.ts so macros are computed from the same data as the food log. */
  foodId: string;
  /** Display name, e.g. "Long-grain parboiled rice (cooked)". */
  name: string;
  /** Grams in ONE serving of the meal. */
  grams: number;
  /** Human quantity for one serving, e.g. "1 cup cooked (about 180 g)". */
  amount: string;
  /** Pantry matching keywords (lowercase), e.g. ["rice"]. */
  keywords: string[];
}

export interface Meal {
  id: string;
  name: string;
  /** Short description, one sentence. */
  summary: string;
  mealTypes: MealType[];
  region: 'nigerian' | 'west_african' | 'african' | 'international';
  /** Diet tags this meal satisfies (a meal tagged vegan also carries vegetarian and pescatarian). */
  diets: DietTag[];
  /** Allergens the meal CONTAINS. Best-effort tagging: people must still check ingredients. */
  allergens: Allergen[];
  /** 1 = cheap staple, 2 = moderate, 3 = pricier (fish, beef, many proteins). */
  costTier: 1 | 2 | 3;
  prepMinutes: number;
  ingredients: MealIngredient[];
  steps: string[];
  /** Per ONE serving, computed from ingredients. Always an estimate for prepared dishes. */
  perServing: Macros;
  /** The serving size used for perServing, e.g. "1 plate". */
  servingLabel: string;
  /** True when the numbers rest on recipe-based estimates (all prepared dishes). */
  isEstimate: boolean;
  /** Optional note on what drives the estimate (oil, portion, meat). */
  estimateNote?: string;
}

export interface MealPreferences {
  diets: DietTag[];
  allergens: Allergen[];
  /** Ingredients the person does not want (free text, lowercase keywords). */
  dislikes: string[];
  /** Ingredients on hand (free text keywords). */
  pantry: string[];
  /** Highest cost tier to suggest. */
  maxCostTier: 1 | 2 | 3;
}

export interface MealRecommendation {
  meal: Meal;
  /** Suggested number of servings to fit the remaining allowance (0.5 to 2.5). */
  servings: number;
  /** perServing x servings. */
  scaled: Macros;
  /** Why it was picked, in plain words. */
  reasons: string[];
  pantryMatches: string[];
  isFavorite: boolean;
}

export interface MealRecommendationResponse {
  mealType: MealType;
  date: string;
  /** False for free accounts: goal-based ideas only, no remaining-allowance or pantry matching. */
  personalised: boolean;
  /** Pantry matching is Pro; everything else in the response is free. */
  pantryMatching?: boolean;
  remaining: (Macros & { hasGoals: boolean }) | null;
  /** Calories aimed at for this meal slot. */
  slotTarget: Macros | null;
  recommendations: MealRecommendation[];
  preferences: MealPreferences;
}
