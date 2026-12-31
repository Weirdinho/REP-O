/** Shared (server, web, mobile) types for food logging and nutrition goals. */

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snacks',
};

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type NutritionObjective = 'lose' | 'maintain' | 'gain';

export interface Macros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface FoodServing {
  /** e.g. "1 plate (300 g)", "1 slice", "100 g" */
  label: string;
  grams: number;
}

export interface Food {
  id: string;
  name: string;
  /** e.g. "Nigerian staples", "Soups & stews", "Proteins", "Fruit" */
  category: string;
  region: 'nigerian' | 'international';
  /** Nutrition per 100 g (or 100 ml for drinks, treated as 100 g). */
  per100g: Macros;
  servings: FoodServing[];
  /** Index into `servings` used by default. */
  defaultServing: number;
  aliases?: string[];
  /** Present on foods a user created. */
  isCustom?: boolean;
  /** Where the numbers come from (shown in the UI). */
  source?: string;
  /** What the numbers assume, e.g. "soup only, without the swallow". */
  prepNote?: string;
  /** True when the amount of cooking oil changes the total a lot, so the person can choose less or more. */
  oilVaries?: boolean;
}

/** How oily a dish was compared with the listed value. */
export type OilLevel = 'less' | 'usual' | 'more';
export const OIL_LEVELS: OilLevel[] = ['less', 'usual', 'more'];

export interface FoodEntry extends Macros {
  id: string;
  userId: string;
  /** YYYY-MM-DD */
  date: string;
  meal: MealType;
  foodId?: string;
  name: string;
  servingLabel: string;
  servingGrams: number;
  quantity: number;
  /** servingGrams * quantity */
  grams: number;
  /** Only stored when the person said the dish had less or more oil than usual. */
  oil?: OilLevel;
}

export interface SavedMealItem {
  foodId?: string;
  name: string;
  servingLabel: string;
  servingGrams: number;
  quantity: number;
  /** Nutrition for the whole item (quantity applied) so a saved meal is self-contained. */
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  totals: Macros;
}

export interface NutritionGoals {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  objective: NutritionObjective;
  /** Targets actually used for tracking (calculated, or manually adjusted). */
  calorieTarget: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** True when the person overrode the calculated targets. */
  manual: boolean;
  /** Calculated estimates, always kept so the person can reset. */
  bmr: number;
  tdee: number;
  updatedAt: string;
}

export interface DayTotals extends Macros {
  date: string;
  entryCount: number;
}

export interface NutritionDayLog {
  date: string;
  entries: FoodEntry[];
  totals: Macros;
  goals: NutritionGoals | null;
}

export interface NutritionInsight {
  tone: 'good' | 'info' | 'warning';
  title: string;
  body: string;
}

export interface NutritionSummaryDay extends DayTotals {
  weightKg?: number;
  workouts: number;
  workoutMinutes: number;
}

export interface NutritionSummary {
  days: NutritionSummaryDay[];
  goals: NutritionGoals | null;
  averages: Macros & { loggedDays: number };
  /** Weight change (kg) between first and last weigh-in in the range, if two or more exist. */
  weightChangeKg: number | null;
  workoutsInRange: number;
  insights: NutritionInsight[];
}

// ---------- BARCODE SCANNING ----------
export type MacroKey = 'kcal' | 'proteinG' | 'carbsG' | 'fatG';

export interface ProductExtras {
  fiberG?: number;
  sugarG?: number;
  saturatedFatG?: number;
  saltG?: number;
  sodiumMg?: number;
}

/** A packaged product as returned by a barcode lookup. Values are per 100 g (or 100 ml). */
export interface BarcodeProduct {
  barcode: string;
  name: string;
  brand?: string;
  imageUrl?: string;
  servingLabel: string;
  servingGrams: number;
  /** True when the product record had no serving size and 100 g was assumed. */
  servingAssumed: boolean;
  per100g: Macros;
  /** Macros the source record did not contain. They default to 0 in per100g: the UI must ask the person to fill them in. */
  missing: MacroKey[];
  extras: ProductExtras;
  /** complete = all four macros present and consistent; partial = something missing or inconsistent; insufficient = unusable. */
  quality: 'complete' | 'partial' | 'insufficient';
  warnings: string[];
  /** Where the record came from. 'cache' only appears on responses served from our shared cache; see sourceName for the origin. */
  source: 'openfoodfacts' | 'usda' | 'label' | 'estimate' | 'manual' | 'cache';
  /** Human-readable origin, shown in the UI. */
  sourceName?: string;
  /** Food category when the source has one. */
  category?: string;
  /**
   * database = from a product database (community or manufacturer-label data, not independently verified by REPWISE);
   * label = read from a package label photo and confirmed by you; estimated = an AI estimate; manual = typed by you.
   */
  provenance?: 'database' | 'label' | 'estimated' | 'manual';
}

export interface BarcodeLookupResponse {
  barcode: string;
  found: boolean;
  product?: BarcodeProduct;
  /** Set when found is false. */
  reason?: 'not_found' | 'insufficient';
  /** Whether the server also searches USDA FoodData Central (needs USDA_API_KEY). */
  usdaConfigured?: boolean;
}

/** A product the person scanned and saved. Its `food` can be logged with POST /nutrition/log (foodId = food.id). */
export interface ScannedProductRecord {
  barcode: string;
  product: BarcodeProduct;
  food: Food;
  scanCount: number;
  lastScannedAt: string;
}
