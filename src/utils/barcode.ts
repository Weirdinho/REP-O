import type { BarcodeProduct, MacroKey, ProductExtras } from '../types/nutrition.ts';

/** GTIN check digit: weights 3,1,3,1... applied from the digit left of the check digit. */
export function hasValidCheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 8) return false;
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const d = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/** Expands an 8-digit UPC-E (number system + 6 digits + check) to its 12-digit UPC-A. */
export function upcEToUpcA(upcE: string): string | null {
  if (!/^[01]\d{7}$/.test(upcE)) return null;
  const ns = upcE[0];
  const d = upcE.slice(1, 7);
  const check = upcE[7];
  let body: string;
  switch (d[5]) {
    case '0':
    case '1':
    case '2':
      body = `${d.slice(0, 2)}${d[5]}0000${d.slice(2, 5)}`;
      break;
    case '3':
      body = `${d.slice(0, 3)}00000${d.slice(3, 5)}`;
      break;
    case '4':
      body = `${d.slice(0, 4)}00000${d[4]}`;
      break;
    default:
      body = `${d.slice(0, 5)}0000${d[5]}`;
  }
  return `${ns}${body}${check}`;
}

export interface NormalizedBarcode {
  /** Canonical code used for storage and lookup: EAN-13 (UPC-A is left padded with 0) or EAN-8. */
  code: string;
  format: 'EAN-13' | 'EAN-8' | 'UPC-A' | 'UPC-E';
}

/** Accepts what scanners and people produce and returns a canonical code, or null when it is not a valid EAN/UPC. */
export function normalizeBarcode(input: unknown, formatHint?: string): NormalizedBarcode | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const digits = String(input).replace(/[\s-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 13) return hasValidCheckDigit(digits) ? { code: digits, format: 'EAN-13' } : null;
  if (digits.length === 12) return hasValidCheckDigit(digits) ? { code: `0${digits}`, format: 'UPC-A' } : null;
  if (digits.length === 8) {
    // Some 8-digit codes are valid as both EAN-8 and UPC-E. The scanner's reported format decides; otherwise EAN-8 wins.
    const preferUpcE = /upc[-_ ]?e/i.test(formatHint ?? '');
    const a = upcEToUpcA(digits);
    const asUpcE = a && hasValidCheckDigit(a) ? { code: `0${a}`, format: 'UPC-E' as const } : null;
    const asEan8 = hasValidCheckDigit(digits) ? { code: digits, format: 'EAN-8' as const } : null;
    return preferUpcE ? (asUpcE ?? asEan8) : (asEan8 ?? asUpcE);
  }
  return null;
}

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
  barcode: string;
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
  source: BarcodeProduct['source'];
  sourceName: string;
  provenance: NonNullable<BarcodeProduct['provenance']>;
}

/**
 * Shared validation for every source (Open Food Facts, USDA, label reading): never invents values.
 * Anything absent or implausible is listed in `missing` and the person must supply it.
 */
export function buildProduct(raw: RawProduct): BarcodeProduct {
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
  const quality: BarcodeProduct['quality'] = missing.length >= 3 ? 'insufficient' : missing.length || inconsistent ? 'partial' : 'complete';
  return {
    barcode: raw.barcode,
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

/** Turns an Open Food Facts record (API v2, or v3 once mapped by `offV3ToV2`) into a BarcodeProduct. */
export function normalizeOffProduct(json: unknown, barcode: string): BarcodeProduct | null {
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
    barcode,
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

// ---------- USDA FOODDATA CENTRAL ----------
/** USDA nutrient numbers as they appear in FoodData Central search results. */
const USDA = { kcal: '208', protein: '203', fat: '204', carbs: '205', fiber: '291', sugar: '269', satFat: '606', sodium: '307' } as const;

/** GTIN digits without leading zeros, so a 12-digit UPC from USDA matches our 13-digit canonical code. */
export const gtinKey = (v: unknown): string => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');

/**
 * Picks the Branded Foods record whose GTIN/UPC equals the scanned code (a text search can return near matches, and a
 * near match is a different product) and maps it. Branded Foods nutrient values are per 100 g or 100 ml.
 */
export function normalizeUsdaProduct(json: unknown, barcode: string): BarcodeProduct | null {
  const foods = (json as { foods?: Array<Record<string, any>> } | null)?.foods;
  if (!Array.isArray(foods)) return null;
  const f = foods.find((x) => gtinKey(x.gtinUpc) === gtinKey(barcode) && gtinKey(barcode) !== '');
  if (!f) return null;
  const nutrients = new Map<string, number>();
  for (const x of Array.isArray(f.foodNutrients) ? f.foodNutrients : []) {
    const key = String(x.nutrientNumber ?? '');
    const v = num(x.value);
    if (key && v !== undefined) nutrients.set(key, v);
  }
  const unit = String(f.servingSizeUnit ?? '').toLowerCase();
  const servingG = (unit === 'g' || unit === 'grm' || unit === 'ml' || unit === 'mlt') ? num(f.servingSize) : undefined;
  const household = clean(f.householdServingFullText, 40);
  const category = clean(f.foodCategory, 60);
  return buildProduct({
    barcode,
    name: clean(String(f.description ?? '').toLowerCase().replace(/(^|\s)\S/g, (c: string) => c.toUpperCase()), 120),
    brand: f.brandName ?? f.brandOwner,
    kcal: nutrients.get(USDA.kcal),
    proteinG: nutrients.get(USDA.protein),
    carbsG: nutrients.get(USDA.carbs),
    fatG: nutrients.get(USDA.fat),
    servingG,
    servingText: household,
    fiberG: nutrients.get(USDA.fiber),
    sugarG: nutrients.get(USDA.sugar),
    saturatedFatG: nutrients.get(USDA.satFat),
    sodiumMg: nutrients.get(USDA.sodium),
    category,
    source: 'usda',
    sourceName: 'USDA FoodData Central (Branded Foods, from manufacturer labels)',
    provenance: 'database',
  });
}

/** Open Food Facts API v3 answers `{status: "success" | "failure", product}`; map it onto the shape the normaliser reads. */
export function offV3ToV2(json: unknown): { status: number; product?: Record<string, any> } {
  const j = json as { status?: string | number; product?: Record<string, any> } | null;
  const ok = (j?.status === 'success' || j?.status === 1) && j?.product;
  return ok ? { status: 1, product: j!.product } : { status: 0 };
}

/** Quality order used to choose between sources. */
export const QUALITY_RANK: Record<BarcodeProduct['quality'], number> = { complete: 3, partial: 2, insufficient: 1 };
