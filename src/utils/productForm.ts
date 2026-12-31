/** Pure logic for the "packaged product" form (shared by the mobile app and tests): label-number parsing, validation, portion and extras maths. */
import type { FoodProduct, MacroKey, Macros, ProductExtras } from '../types/nutrition.ts';

export const PRODUCT_MACRO_FIELDS: Array<{ key: MacroKey; label: string; unit: string; max: number }> = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', max: 900 },
  { key: 'proteinG', label: 'Protein', unit: 'g', max: 100 },
  { key: 'carbsG', label: 'Carbs', unit: 'g', max: 100 },
  { key: 'fatG', label: 'Fat', unit: 'g', max: 100 },
];

/** Parses a number typed from a label. Blank, negative or non-numeric text gives NaN (never 0). */
export function parseLabelNumber(s: string): number {
  const t = s.trim().replace(',', '.');
  if (t === '') return NaN;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export interface ProductCheck {
  /** Per-100 g values; NaN where the field is blank or invalid. */
  per100g: Record<MacroKey, number>;
  /** Fields still blank or invalid. */
  incomplete: MacroKey[];
  /** First problem to show next to the submit button, or '' when the product can be logged. */
  problem: string;
}

export function checkProductValues(name: string, values: Record<MacroKey, string>): ProductCheck {
  const per100g = {} as Record<MacroKey, number>;
  const incomplete: MacroKey[] = [];
  for (const f of PRODUCT_MACRO_FIELDS) {
    per100g[f.key] = parseLabelNumber(values[f.key]);
    if (Number.isNaN(per100g[f.key])) incomplete.push(f.key);
  }
  const label = (k: MacroKey) => PRODUCT_MACRO_FIELDS.find((f) => f.key === k)!.label;
  const over = PRODUCT_MACRO_FIELDS.find((f) => !Number.isNaN(per100g[f.key]) && per100g[f.key] > f.max);
  const sumTooBig = incomplete.length === 0 && per100g.proteinG + per100g.carbsG + per100g.fatG > 105;
  let problem = '';
  if (name.trim().length < 2) problem = 'Give the product a name.';
  else if (incomplete.length) problem = `Fill in ${incomplete.map((k) => label(k).toLowerCase()).join(', ')} from the label before logging.`;
  else if (over) problem = `${over.label} per 100 g cannot be more than ${over.max}. Check the label.`;
  else if (sumTooBig) problem = 'Protein, carbs and fat add up to more than 100 g per 100 g. Check the label.';
  return { per100g, incomplete, problem };
}

/** True when the person changed the name or any value (or had to fill a missing one), so the saved copy is theirs. */
export function productEdited(product: FoodProduct, name: string, values: Record<MacroKey, string>): boolean {
  return (
    name.trim() !== product.name ||
    PRODUCT_MACRO_FIELDS.some((f) => product.missing.includes(f.key) || parseLabelNumber(values[f.key]) !== product.per100g[f.key])
  );
}

export function initialValues(product: FoodProduct): Record<MacroKey, string> {
  const o = {} as Record<MacroKey, string>;
  for (const f of PRODUCT_MACRO_FIELDS) o[f.key] = product.missing.includes(f.key) ? '' : String(product.per100g[f.key]);
  return o;
}

/** The portion choices: the product's own serving, plus 100 g. */
export function productServings(product: Pick<FoodProduct, 'servingLabel' | 'servingGrams'>): Array<{ label: string; grams: number }> {
  const list = [{ label: product.servingLabel, grams: product.servingGrams }];
  if (product.servingGrams !== 100) list.push({ label: '100 g', grams: 100 });
  return list;
}

/** Macros for the portion, treating blank fields as 0 only for the live preview (the UI shows them as "—"). */
export function previewMacros(per100g: Record<MacroKey, number>, grams: number): Macros {
  const f = grams / 100;
  const s = (n: number) => (Number.isNaN(n) ? 0 : n);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return { kcal: Math.round(s(per100g.kcal) * f), proteinG: r1(s(per100g.proteinG) * f), carbsG: r1(s(per100g.carbsG) * f), fatG: r1(s(per100g.fatG) * f) };
}

/** Extra nutrients scaled to the portion, as label/value pairs. */
export function extraRows(extras: ProductExtras, totalGrams: number): Array<[string, string]> {
  const scale = (v: number) => Math.round(((v * totalGrams) / 100) * 10) / 10;
  const rows: Array<[string, string]> = [];
  if (extras.fiberG !== undefined) rows.push(['Fibre', `${scale(extras.fiberG)} g`]);
  if (extras.sugarG !== undefined) rows.push(['Sugar', `${scale(extras.sugarG)} g`]);
  if (extras.saturatedFatG !== undefined) rows.push(['Saturated fat', `${scale(extras.saturatedFatG)} g`]);
  if (extras.saltG !== undefined) rows.push(['Salt', `${scale(extras.saltG)} g`]);
  else if (extras.sodiumMg !== undefined) rows.push(['Sodium', `${Math.round((extras.sodiumMg * totalGrams) / 100)} mg`]);
  return rows;
}

// ---------- manual product form ----------
export interface ManualForm {
  name: string;
  brand: string;
  servingLabel: string;
  servingGrams: string;
  basis: 'per100g' | 'perServing';
  kcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
}

export type ManualErrors = Partial<Record<keyof ManualForm, string>>;

/** Validates the manual form (same limits as the server) and converts to a per-100 g product. Never defaults a blank macro to 0. */
export function buildManualProduct(f: ManualForm): { ok: true; product: FoodProduct } | { ok: false; errors: ManualErrors } {
  const errors: ManualErrors = {};
  const name = f.name.trim();
  if (name.length < 2) errors.name = 'Give the product a name (at least 2 letters).';
  const read = (key: 'servingGrams' | MacroKey, min: number, max: number, label: string): number => {
    const raw = f[key].trim().replace(',', '.');
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < min || n > max) {
      errors[key] = raw === '' ? `${label} is required.` : `Enter a number from ${min} to ${max}.`;
      return NaN;
    }
    return n;
  };
  const servingGrams = read('servingGrams', 1, 5000, 'Serving size');
  const perServing = f.basis === 'perServing';
  const mult = perServing && servingGrams > 0 ? 100 / servingGrams : 1;
  const kcal = read('kcal', 0, perServing ? 5000 : 900, 'Calories');
  const proteinG = read('proteinG', 0, perServing ? 5000 : 100, 'Protein');
  const carbsG = read('carbsG', 0, perServing ? 5000 : 100, 'Carbohydrate');
  const fatG = read('fatG', 0, perServing ? 5000 : 100, 'Fat');
  const servingLabel = f.servingLabel.trim() || `${Number.isFinite(servingGrams) ? servingGrams : ''} g`.trim();
  if (!f.servingLabel.trim()) errors.servingLabel = 'Describe the serving, e.g. "1 bar (40 g)".';

  if (Number.isFinite(servingGrams)) {
    const over = (key: MacroKey, v: number, max: number, label: string) => {
      if (!errors[key] && Number.isFinite(v) && v * mult > max) errors[key] = `${label} is more than ${max} per 100 g. Check the label${perServing ? ' and the serving size' : ''}.`;
    };
    over('kcal', kcal, 900, 'Calories');
    over('proteinG', proteinG, 100, 'Protein');
    over('carbsG', carbsG, 100, 'Carbohydrate');
    over('fatG', fatG, 100, 'Fat');
    if (!errors.kcal && !errors.proteinG && !errors.carbsG && !errors.fatG && (proteinG + carbsG + fatG) * mult > 105) {
      errors.proteinG = 'Protein, carbs and fat add up to more than 100 g per 100 g. Check the label.';
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const r1 = (n: number) => Math.round(n * 10) / 10;
  const per100g: Macros = { kcal: r1(kcal * mult), proteinG: r1(proteinG * mult), carbsG: r1(carbsG * mult), fatG: r1(fatG * mult) };
  const brand = f.brand.trim();
  return {
    ok: true,
    product: {
      name,
      ...(brand ? { brand } : {}),
      servingLabel,
      servingGrams: r1(servingGrams),
      servingAssumed: false,
      per100g,
      missing: [],
      extras: {},
      quality: 'complete',
      warnings: [],
      source: 'manual',
      provenance: 'manual',
    },
  };
}

export function isSafeImageUrl(url: string | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url);
}
