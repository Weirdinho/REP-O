/**
 * Validation of what a vision model read from a photo. The model is untrusted: every number is range-checked, per-serving
 * values are converted to per 100 g only when the serving weight was read, and nothing is filled in when it was not seen.
 */
import type { BarcodeProduct, Food, Macros, ProductExtras } from '../types/nutrition.ts';
import { normalizeBarcode } from './barcode.ts';

const r1 = (n: number) => Math.round(n * 10) / 10;
const numOrNull = (v: unknown, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  // Strip control characters and angle brackets: this text is displayed and may be stored as a food name.
  const t = v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return t || undefined;
};

// ---------- packaged product (front / nutrition label / ingredients) ----------
export interface LabelRead {
  legible: boolean;
  name?: string;
  brand?: string;
  /** A valid EAN/UPC if one was printed and read correctly (check digit verified). */
  barcode?: string;
  servingText?: string;
  servingGrams?: number;
  /** Per 100 g (or 100 ml) after conversion; each field is undefined when it was not read. */
  per100g: Partial<Macros>;
  extras: ProductExtras;
  ingredients?: string;
  notes?: string;
  /** What the label's numbers were stated per, as read. */
  basis: 'per100g' | 'perServing' | 'unknown';
  /** True when values had to be dropped or could not be converted; the person must check the label. */
  needsCheck: boolean;
  warnings: string[];
}

export function parseLabelRead(raw: unknown): LabelRead {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const warnings: string[] = [];
  const legible = o.legible !== false;
  const servingGrams = numOrNull(o.servingGrams, 1, 2000) ?? undefined;
  let basis: LabelRead['basis'] = o.basis === 'per100g' || o.basis === 'perServing' ? o.basis : 'unknown';

  const read = (key: string, max: number): number | undefined => numOrNull(o[key], 0, max) ?? undefined;
  const values = {
    kcal: read('kcal', 4000),
    proteinG: read('proteinG', 1000),
    carbsG: read('carbsG', 1000),
    fatG: read('fatG', 1000),
    fiberG: read('fiberG', 1000),
    sugarG: read('sugarG', 1000),
    saturatedFatG: read('saturatedFatG', 1000),
    saltG: read('saltG', 1000),
    sodiumMg: read('sodiumMg', 100_000),
  };
  const anyValue = Object.values(values).some((v) => v !== undefined);

  let factor = 1;
  let needsCheck = false;
  if (anyValue) {
    if (basis === 'perServing') {
      if (servingGrams) factor = 100 / servingGrams;
      else {
        warnings.push('The label gives values per serving but the serving weight was not readable, so they could not be converted to per 100 g. Please enter the serving size.');
        needsCheck = true;
      }
    } else if (basis === 'unknown') {
      warnings.push('Could not tell whether the label values are per 100 g or per serving. Please check the label.');
      needsCheck = true;
    }
  }
  const convertible = !needsCheck;
  const conv = (v: number | undefined): number | undefined => (v === undefined || !convertible ? undefined : r1(v * factor));
  const per100g: Partial<Macros> = {};
  const extras: ProductExtras = {};
  const put = <K extends keyof Macros>(k: K, v: number | undefined, max: number) => {
    if (v === undefined) return;
    if (v > max) { warnings.push('A value looked impossible after conversion and was dropped. Please check the label.'); needsCheck = true; return; }
    per100g[k] = v;
  };
  put('kcal', conv(values.kcal), 900);
  put('proteinG', conv(values.proteinG), 100);
  put('carbsG', conv(values.carbsG), 100);
  put('fatG', conv(values.fatG), 100);
  const ex = (k: keyof ProductExtras, v: number | undefined, max: number) => { const c = conv(v); if (c !== undefined && c <= max) extras[k] = k === 'sodiumMg' ? Math.round(c) : c; };
  ex('fiberG', values.fiberG, 100); ex('sugarG', values.sugarG, 100); ex('saturatedFatG', values.saturatedFatG, 100); ex('saltG', values.saltG, 100); ex('sodiumMg', values.sodiumMg, 40_000);

  const barcodeDigits = typeof o.barcodeDigits === 'string' ? o.barcodeDigits : '';
  const bc = barcodeDigits ? normalizeBarcode(barcodeDigits) : null;
  if (barcodeDigits && !bc) warnings.push('A barcode number was seen but did not pass its check digit, so it was ignored.');
  if (!legible) warnings.push('The photo was hard to read. Try again with better light, hold the camera steady and fill the frame with the label.');

  return {
    legible,
    ...(str(o.name, 120) ? { name: str(o.name, 120) } : {}),
    ...(str(o.brand, 60) ? { brand: str(o.brand, 60) } : {}),
    ...(bc ? { barcode: bc.code } : {}),
    ...(str(o.servingSizeText, 40) ? { servingText: str(o.servingSizeText, 40) } : {}),
    ...(servingGrams ? { servingGrams } : {}),
    per100g,
    extras,
    ...(str(o.ingredients, 400) ? { ingredients: str(o.ingredients, 400) } : {}),
    ...(str(o.notes, 200) ? { notes: str(o.notes, 200) } : {}),
    basis,
    needsCheck,
    warnings,
  };
}

// ---------- prepared meal ----------
export interface MealItem {
  name: string;
  grams: number;
  confidence: 'low' | 'medium' | 'high';
  /** database = matched to a REPWISE food (Nigerian or international table); estimated = AI estimate; unknown = no usable values. */
  basis: 'database' | 'estimated' | 'unknown';
  matchedFoodId?: string;
  matchedName?: string;
  per100g: Macros | null;
  /** For this portion. null when per100g is unknown. */
  totals: Macros | null;
}

export const MAX_MEAL_ITEMS = 8;
export const MEAL_DISCLAIMER = 'Calories and portion sizes from a photo are approximations, not measurements. Check each item and adjust the amounts before you log.';

const confidenceOf = (v: unknown): MealItem['confidence'] => (v === 'high' || v === 'medium' ? v : 'low');

export function totalsFor(per100g: Macros, grams: number): Macros {
  const f = grams / 100;
  return { kcal: Math.round(per100g.kcal * f), proteinG: r1(per100g.proteinG * f), carbsG: r1(per100g.carbsG * f), fatG: r1(per100g.fatG * f) };
}

const plausibleMacros = (m: Macros): boolean =>
  m.kcal >= 0 && m.kcal <= 900 && m.proteinG + m.carbsG + m.fatG <= 105 &&
  (m.kcal < 20 || Math.abs(m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9 - m.kcal) / m.kcal <= 0.5);

/**
 * `match` looks a dish name up in REPWISE's own food tables (including Nigerian dishes). A table match is preferred over the
 * model's own numbers because it is a published value rather than a guess.
 */
export function parseMealRead(raw: unknown, match: (name: string) => Food | undefined): { isFood: boolean; items: MealItem[]; warnings: string[] } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as { isFood?: unknown; items?: unknown };
  const warnings: string[] = [];
  if (o.isFood === false || !Array.isArray(o.items)) return { isFood: false, items: [], warnings };
  const items: MealItem[] = [];
  for (const it of o.items.slice(0, MAX_MEAL_ITEMS)) {
    const r = (it ?? {}) as Record<string, unknown>;
    const name = str(r.name, 60);
    const grams = numOrNull(r.estimatedGrams, 5, 1500);
    if (!name || grams === null) continue;
    const food = match(name);
    let per100g: Macros | null = null;
    let basis: MealItem['basis'] = 'unknown';
    if (food) { per100g = food.per100g; basis = 'database'; }
    else {
      const e = (r.per100g ?? {}) as Record<string, unknown>;
      const m = { kcal: numOrNull(e.kcal, 0, 900), proteinG: numOrNull(e.proteinG, 0, 100), carbsG: numOrNull(e.carbsG, 0, 100), fatG: numOrNull(e.fatG, 0, 100) };
      if (m.kcal !== null && m.proteinG !== null && m.carbsG !== null && m.fatG !== null && plausibleMacros(m as Macros)) { per100g = m as Macros; basis = 'estimated'; }
    }
    items.push({
      name: food ? food.name : name,
      grams: r1(grams),
      confidence: confidenceOf(r.confidence),
      basis,
      ...(food ? { matchedFoodId: food.id, matchedName: food.name } : {}),
      per100g,
      totals: per100g ? totalsFor(per100g, grams) : null,
    });
  }
  if (o.items.length > MAX_MEAL_ITEMS) warnings.push(`Only the first ${MAX_MEAL_ITEMS} items were kept.`);
  if (items.some((i) => i.basis === 'unknown')) warnings.push('Some items have no nutrition values. Search for them to add values.');
  return { isFood: items.length > 0, items, warnings };
}

/** Response shapes of POST /api/food/recognize, shared with the apps. */
export interface RecognitionAllowance { used: number; limit: number }
export interface PackageRecognitionResponse {
  mode: 'package';
  legible: boolean;
  match?: BarcodeProduct;
  candidates: BarcodeProduct[];
  label: LabelRead;
  draft?: BarcodeProduct;
  cached: boolean;
  allowance: RecognitionAllowance;
}
export interface MealRecognitionResponse {
  mode: 'meal';
  isFood: boolean;
  items: MealItem[];
  warnings: string[];
  disclaimer: string;
  cached: boolean;
  allowance: RecognitionAllowance;
}

/** Body item for POST /api/nutrition/log/batch built from a reviewed meal item. */
export function batchItemFromMeal(i: Pick<MealItem, 'name' | 'matchedFoodId' | 'per100g' | 'basis'>, grams: number) {
  if (i.matchedFoodId) return { foodId: i.matchedFoodId, grams, servingLabel: `~${Math.round(grams)} g (photo estimate)` };
  return { name: i.name, grams, per100g: i.per100g };
}
