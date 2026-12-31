import type { FoodProduct, MacroKey, ProductExtras } from '../types/nutrition.ts';

// ---------- OPEN FOOD FACTS RECORDS ----------
const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const clean = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return t || undefined;
};

export interface RawProduct {
  id?: string;
  name?: string;
  brand?: string;
  image?: string;
  /** Per 100 g (or 100 ml). Undefined means the source did not state it. */
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  servingG?: number;
  servingText?: string;
  fiberG?: number;
  sugarG?: number;
  saturatedFatG?: number;
  saltG?: number;
  sodiumMg?: number;
  category?: string;
  source: FoodProduct['source'];
  sourceName: string;
  provenance: NonNullable<FoodProduct['provenance']>;
}

/**
 * Shared validation for every source (Open Food Facts, label reading): never invents values.
 * Anything absent or implausible is listed in `missing` and the person must supply it.
 */
export function buildProduct(raw: RawProduct): FoodProduct {
  const warnings: string[] = [];
  const missing: MacroKey[] = [];
  const checked = (value: number | undefined, key: MacroKey, max: number): number => {
    if (value === undefined) {
      missing.push(key);
      return 0;
    }
    if (!Number.isFinite(value) || value < 0 || value > max) {
      missing.push(key);
      warnings.push('One nutrition value in this record looked impossible and was ignored.');
      return 0;
    }
    return r1(value);
  };
  const per100g = {
    kcal: checked(raw.kcal, 'kcal', 900),
    proteinG: checked(raw.proteinG, 'proteinG', 100),
    carbsG: checked(raw.carbsG, 'carbsG', 100),
    fatG: checked(raw.fatG, 'fatG', 100),
  };

  let inconsistent = false;
  if (!missing.length) {
    if (per100g.proteinG + per100g.carbsG + per100g.fatG > 105) {
      inconsistent = true;
      warnings.push('The macronutrients add up to more than 100 g per 100 g, so this record is probably wrong. Check the label.');
    } else {
      const derived = per100g.proteinG * 4 + per100g.carbsG * 4 + per100g.fatG * 9;
      if (per100g.kcal > 20 && Math.abs(derived - per100g.kcal) / per100g.kcal > 0.4) {
        inconsistent = true;
        warnings.push('The calories do not match the protein, carbohydrate and fat in this record. Check the label.');
      }
    }
  }

  const name = clean(raw.name, 120);
  if (!name) warnings.push('This product has no name in the database. Please name it.');
  if (missing.length) warnings.push('Some nutrition values are missing. Fill them in from the label before logging.');

  const servingAssumed = !(raw.servingG && raw.servingG > 0 && raw.servingG <= 2000);
  const servingGrams = servingAssumed ? 100 : r1(raw.servingG!);
  const servingText = clean(raw.servingText, 40);
  if (servingAssumed) warnings.push('No serving size is recorded, so 100 g is used. Adjust the amount you ate.');
  const servingLabel = servingAssumed
    ? '100 g'
    : servingText
      ? servingText.includes(String(Math.round(servingGrams))) || servingText.includes(String(servingGrams))
        ? servingText
        : `${servingText} (${servingGrams} g)`
      : `${servingGrams} g`;

  const extras: ProductExtras = {};
  const setExtra = (k: keyof ProductExtras, v: number | undefined, max: number) => {
    if (v !== undefined && Number.isFinite(v) && v >= 0 && v <= max) extras[k] = r1(v);
  };
  setExtra('fiberG', raw.fiberG, 100);
  setExtra('sugarG', raw.sugarG, 100);
  setExtra('saturatedFatG', raw.saturatedFatG, 100);
  setExtra('saltG', raw.saltG, 100);
  if (raw.sodiumMg !== undefined && Number.isFinite(raw.sodiumMg) && raw.sodiumMg >= 0 && raw.sodiumMg <= 40_000) extras.sodiumMg = Math.round(raw.sodiumMg);

  const image = clean(raw.image, 400);
  const category = clean(raw.category, 60);
  const brand = clean(raw.brand, 60);
  const quality: FoodProduct['quality'] = missing.length >= 3 ? 'insufficient' : missing.length || inconsistent ? 'partial' : 'complete';
  return {
    ...(raw.id ? { id: raw.id } : {}),
    name: name ?? 'Unnamed product',
    ...(brand ? { brand } : {}),
    ...(category ? { category } : {}),
    ...(image && /^https:\/\//.test(image) ? { imageUrl: image } : {}),
    servingLabel,
    servingGrams,
    servingAssumed,
    per100g,
    missing,
    extras,
    quality,
    warnings: [...new Set(warnings)],
    source: raw.source,
    sourceName: raw.sourceName,
    provenance: raw.provenance,
  };
}

/** Turns an Open Food Facts record into a FoodProduct. */
export function normalizeOffProduct(json: unknown, id: string): FoodProduct | null {
  const payload = json as { status?: number | string; product?: Record<string, any> } | null;
  const p = payload?.product;
  if (!p || payload?.status === 0 || payload?.status === 'failure') return null;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === undefined) {
    const kj = num(n['energy_100g']) ?? num(n['energy-kj_100g']);
    if (kj !== undefined) kcal = r1(kj / 4.184);
  }
  const sodiumG = num(n['sodium_100g']);
  const firstCategory = String(p.categories ?? '').split(',')[0];
  return buildProduct({
    id,
    name: clean(p.product_name_en, 120) ?? clean(p.product_name, 120) ?? clean(p.generic_name, 120),
    brand: String(p.brands ?? '').split(',')[0],
    image: p.image_front_small_url ?? p.image_small_url ?? p.image_url,
    kcal,
    proteinG: num(n['proteins_100g']),
    carbsG: num(n['carbohydrates_100g']),
    fatG: num(n['fat_100g']),
    servingG: num(p.serving_quantity),
    servingText: p.serving_size,
    fiberG: num(n['fiber_100g']),
    sugarG: num(n['sugars_100g']),
    saturatedFatG: num(n['saturated-fat_100g']),
    saltG: num(n['salt_100g']),
    sodiumMg: sodiumG !== undefined && sodiumG <= 40 ? sodiumG * 1000 : undefined,
    category: firstCategory.includes(':') ? firstCategory.split(':').pop() : firstCategory,
    source: 'openfoodfacts',
    sourceName: 'Open Food Facts (community database)',
    provenance: 'database',
  });
}
