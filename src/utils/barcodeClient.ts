/** Pure client-side helpers for barcode scanning (kept free of React / DOM so they are unit-testable). */
import type { BarcodeProduct, MacroKey, Macros, MealType } from '../types/nutrition.ts';
import { normalizeBarcode, type NormalizedBarcode } from './barcode.ts';

// ---------- manual barcode entry ----------
export interface BarcodeInputState {
  status: 'empty' | 'typing' | 'invalid' | 'valid';
  message?: string;
  barcode?: NormalizedBarcode;
}

/**
 * Live validation of typed digits. `typing` is a neutral hint while the person has not reached a valid length yet;
 * pass `final` (on submit) to turn it into an error.
 */
export function validateBarcodeInput(raw: string, final = false, formatHint?: string): BarcodeInputState {
  const cleaned = raw.replace(/[\s-]/g, '');
  if (!cleaned) return { status: 'empty', ...(final ? { message: 'Enter the digits printed under the barcode.' } : {}) };
  if (!/^\d+$/.test(cleaned)) return { status: 'invalid', message: 'Barcodes contain digits only.' };
  const n = cleaned.length;
  if (n > 13) return { status: 'invalid', message: `That is ${n} digits. Barcodes have 8, 12 or 13.` };
  if (n !== 8 && n !== 12 && n !== 13) {
    const msg = `${n} digit${n === 1 ? '' : 's'} so far. Barcodes have 8, 12 or 13.`;
    return { status: final ? 'invalid' : 'typing', message: msg };
  }
  const barcode = normalizeBarcode(cleaned, formatHint);
  if (!barcode) {
    return { status: 'invalid', message: 'The check digit (last digit) does not match. Re-check the digits against the pack.' };
  }
  return { status: 'valid', barcode };
}

// ---------- scan de-duplication ----------
/** Ignores the same code seen again within `windowMs` (cameras read the same barcode many times a second). */
export class DuplicateGuard {
  private last = '';
  private at = -Infinity;
  constructor(private readonly windowMs = 1500) {}
  accept(code: string, now: number): boolean {
    if (code === this.last && now - this.at < this.windowMs) return false;
    this.last = code;
    this.at = now;
    return true;
  }
  reset(): void {
    this.last = '';
    this.at = -Infinity;
  }
}

// ---------- camera errors ----------
export type CameraProblem = 'denied' | 'no-camera' | 'in-use' | 'insecure' | 'unsupported' | 'other';

export function classifyCameraError(err: unknown): CameraProblem {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-camera';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'in-use';
  return 'other';
}

// ---------- lookup errors ----------
export interface LookupProblem {
  kind: 'invalid' | 'unavailable' | 'rate-limit' | 'offline' | 'pro' | 'other';
  message: string;
  /** Whether typing the nutrition information in by hand is the sensible next step. */
  offerManual: boolean;
}

export function describeLookupError(err: unknown, online = true): LookupProblem {
  const status = (err as { status?: number } | null)?.status;
  if (status === 400) return { kind: 'invalid', message: 'That is not a valid barcode. Check the digits and try again.', offerManual: false };
  if (status === 403) return { kind: 'pro', message: 'This part of nutrition tracking is available with REPWISE Pro.', offerManual: false };
  if (status === 429)
    return { kind: 'rate-limit', message: 'You have looked up a lot of products in a short time. Wait a few minutes, or enter the product by hand.', offerManual: true };
  if (status === 503)
    return { kind: 'unavailable', message: 'The product database could not be reached right now. You can enter the nutrition information by hand.', offerManual: true };
  if (status === undefined && !online)
    return { kind: 'offline', message: 'You appear to be offline. Reconnect to look up products, or enter the nutrition information by hand.', offerManual: true };
  if (status === undefined)
    return { kind: 'offline', message: 'Could not reach REPWISE. Check your connection, then try again.', offerManual: true };
  return { kind: 'other', message: 'Something went wrong looking up this product. Try again, or enter it by hand.', offerManual: true };
}

// ---------- manual product form ----------
export interface ManualForm {
  barcode: string;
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

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Validates the manual form (same limits as the server) and converts to a per-100 g product. Never defaults a blank macro to 0. */
export function buildManualProduct(f: ManualForm): { ok: true; product: BarcodeProduct } | { ok: false; errors: ManualErrors } {
  const errors: ManualErrors = {};
  const name = f.name.trim();
  if (name.length < 2) errors.name = 'Give the product a name (at least 2 letters).';
  // A barcode is optional when the product was entered without scanning (for example after a package photo).
  const code = f.barcode.trim() === '' ? null : normalizeBarcode(f.barcode);
  if (f.barcode.trim() !== '' && !code) errors.barcode = 'Not a valid barcode.';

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

  const per100g: Macros = { kcal: r1(kcal * mult), proteinG: r1(proteinG * mult), carbsG: r1(carbsG * mult), fatG: r1(fatG * mult) };
  const brand = f.brand.trim();
  return {
    ok: true,
    product: {
      barcode: code ? code.code : '',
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

// ---------- product → save body ----------
export function scanSaveBody(p: BarcodeProduct, edited: boolean) {
  return {
    barcode: p.barcode,
    name: p.name,
    ...(p.brand ? { brand: p.brand } : {}),
    ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}),
    servingLabel: p.servingLabel,
    servingGrams: p.servingGrams,
    servingAssumed: p.servingAssumed,
    per100g: p.per100g,
    extras: p.extras,
    quality: edited ? 'complete' : p.quality,
    // Values the person typed in are theirs, whatever the original record said.
    source: edited ? 'manual' : p.source === 'cache' ? 'openfoodfacts' : p.source,
  };
}

export function isSafeImageUrl(url: string | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url);
}

/** Default meal slot by local time of day. */
export function defaultMealForHour(hour: number): MealType {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 15 && hour < 17) return 'snack';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}
