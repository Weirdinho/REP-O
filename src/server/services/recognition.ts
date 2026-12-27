import { createHash } from 'node:crypto';
import type { BarcodeProduct } from '../../types/nutrition.ts';
import { SEED_FOODS, searchFoods } from '../../data/foods.ts';
import { buildProduct } from '../../utils/barcode.ts';
import { MEAL_DISCLAIMER, parseLabelRead, parseMealRead, type LabelRead, type MealItem } from '../../utils/recognition.ts';
import { GeminiType as T, generateVisionJson } from '../gemini.ts';
import { RecognitionCacheModel, RecognitionUsageModel } from '../models/index.ts';
import { lookupProduct, searchOffByName } from './productLookup.ts';

export type VisionFn = typeof generateVisionJson;

export const MAX_BASE64_CHARS = 1_500_000; // about 1.1 MB of image; the apps downscale to well under this
const DAILY_FREE = Number(process.env.RECOGNITION_DAILY_FREE) || 3;
const DAILY_PRO = Number(process.env.RECOGNITION_DAILY_PRO) || 40;
export const dailyLimit = (isPro: boolean) => (isPro ? DAILY_PRO : DAILY_FREE);

/** Checks the bytes really are a JPEG, PNG or WebP, whatever the client claimed. */
export function sniffImage(base64: string): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  let head: Buffer;
  try { head = Buffer.from(base64.slice(0, 32), 'base64'); } catch { return null; }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (head.length >= 12 && head.subarray(0, 4).toString() === 'RIFF' && head.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

const NUM = { type: T.NUMBER, nullable: true };
const PACKAGE_SCHEMA = {
  type: T.OBJECT,
  properties: {
    legible: { type: T.BOOLEAN }, name: { type: T.STRING, nullable: true }, brand: { type: T.STRING, nullable: true },
    barcodeDigits: { type: T.STRING, nullable: true }, servingSizeText: { type: T.STRING, nullable: true }, servingGrams: NUM,
    basis: { type: T.STRING, enum: ['per100g', 'perServing', 'unknown'] },
    kcal: NUM, proteinG: NUM, carbsG: NUM, fatG: NUM, fiberG: NUM, sugarG: NUM, saturatedFatG: NUM, saltG: NUM, sodiumMg: NUM,
    ingredients: { type: T.STRING, nullable: true }, notes: { type: T.STRING, nullable: true },
  },
  required: ['legible', 'basis'],
};
const PACKAGE_PROMPT = `Read this photo of a food package (front, nutrition facts panel, ingredients, or barcode). Return only what is actually printed and legible.
- name and brand: as printed on the pack.
- barcodeDigits: the digits printed under a barcode, only if every digit is clearly readable.
- Nutrition panel: copy the numbers exactly. basis is "per100g" if the column is per 100 g or 100 ml, "perServing" if per serving, otherwise "unknown". servingGrams is the serving weight in grams (or ml) if printed.
- energy in kcal (convert from kJ only if kcal is not printed: kJ / 4.184). sodiumMg in milligrams, saltG in grams.
- Use null for anything not visible. NEVER guess or fill in typical values. If the photo is blurry or the label is not visible set legible to false.`;

const MEAL_SCHEMA = {
  type: T.OBJECT,
  properties: {
    isFood: { type: T.BOOLEAN },
    items: {
      type: T.ARRAY,
      items: {
        type: T.OBJECT,
        properties: {
          name: { type: T.STRING }, estimatedGrams: { type: T.NUMBER }, confidence: { type: T.STRING, enum: ['low', 'medium', 'high'] },
          per100g: { type: T.OBJECT, properties: { kcal: NUM, proteinG: NUM, carbsG: NUM, fatG: NUM } },
        },
        required: ['name', 'estimatedGrams', 'confidence'],
      },
    },
  },
  required: ['isFood'],
};
const MEAL_PROMPT = `This is a photo of a prepared meal. List each distinct food item you can see (max 8) with a typical cooked-weight estimate in grams for the portion shown.
- Use common names. For Nigerian dishes use the usual name (e.g. "Jollof rice", "Moi moi", "Egusi soup", "Fried plantain", "Pounded yam", "Suya").
- Separate components that are served together (rice, stew, chicken, plantain) as separate items.
- per100g: your best estimate of nutrition per 100 g of that food as eaten (kcal, protein, carbs, fat in grams).
- confidence reflects how sure you are of the identification, not of the weight.
- If the photo is not food, set isFood to false and return no items.`;

/** The same photo is never analysed twice within a day. */
export async function cached<T>(key: string, compute: () => Promise<T>): Promise<{ value: T; fromCache: boolean }> {
  const hit = await RecognitionCacheModel.findById(key).lean();
  if (hit) return { value: hit.result as T, fromCache: true };
  const value = await compute();
  await RecognitionCacheModel.updateOne({ _id: key }, { $set: { result: value, createdAt: new Date() } }, { upsert: true }).catch(() => undefined);
  return { value, fromCache: false };
}

/** Counts a recognition against the person's daily allowance. Returns false when they are over it. */
export async function takeAllowance(userId: string, isPro: boolean, today: string): Promise<{ ok: boolean; used: number; limit: number }> {
  const limit = dailyLimit(isPro);
  const doc = await RecognitionUsageModel.findOneAndUpdate(
    { _id: `${userId}:${today}` },
    { $inc: { count: 1 }, $setOnInsert: { userId, expiresAt: new Date(Date.now() + 3 * 86_400_000) } },
    { upsert: true, returnDocument: 'after' },
  );
  return { ok: doc.count <= limit, used: Math.min(doc.count, limit), limit };
}
export async function refundAllowance(userId: string, today: string): Promise<void> {
  await RecognitionUsageModel.updateOne({ _id: `${userId}:${today}`, count: { $gt: 0 } }, { $inc: { count: -1 } }).catch(() => undefined);
}

export interface PackageResult {
  mode: 'package';
  legible: boolean;
  /** A database record found from a printed barcode number. */
  match?: BarcodeProduct;
  /** Database records whose name looks like the package (never auto-selected: the person chooses). */
  candidates: BarcodeProduct[];
  /** Nutrition read from the label itself, for the person to confirm. */
  label: LabelRead;
  /** A product draft built from the label values, ready for the person to review; absent if nothing usable was read. */
  draft?: BarcodeProduct;
}

const imageKey = (mode: string, base64: string) => createHash('sha256').update(mode).update(base64).digest('hex');

export async function recognisePackage(base64: string, mimeType: string, vision: VisionFn = generateVisionJson): Promise<{ result: PackageResult; fromCache: boolean }> {
  const { value, fromCache } = await cached(imageKey('package', base64), async () => {
    const raw = await vision({ prompt: PACKAGE_PROMPT, system: 'You are a careful OCR assistant for food packaging.', schema: PACKAGE_SCHEMA, image: { mimeType, base64 } });
    return parseLabelRead(raw);
  });
  const label = value;
  const result: PackageResult = { mode: 'package', legible: label.legible, candidates: [], label };
  if (label.barcode) {
    const o = await lookupProduct(label.barcode).catch(() => null);
    if (o?.product) result.match = o.product;
  }
  if (!result.match && label.name) {
    result.candidates = await searchOffByName(`${label.brand ?? ''} ${label.name}`.trim(), 3).catch(() => []);
  }
  const p = label.per100g;
  if (label.name || Object.keys(p).length) {
    result.draft = buildProduct({
      barcode: label.barcode ?? '',
      name: label.name, brand: label.brand,
      kcal: p.kcal, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG,
      servingG: label.servingGrams, servingText: label.servingText,
      fiberG: label.extras.fiberG, sugarG: label.extras.sugarG, saturatedFatG: label.extras.saturatedFatG, saltG: label.extras.saltG, sodiumMg: label.extras.sodiumMg,
      source: 'label', sourceName: 'Read from the package label by AI. Confirm each value against the pack.', provenance: 'label',
    });
  }
  return { result, fromCache };
}

export interface MealResult { mode: 'meal'; isFood: boolean; items: MealItem[]; warnings: string[]; disclaimer: string }

const matchFood = (name: string) => searchFoods(SEED_FOODS, name, 1)[0];

export async function recogniseMeal(base64: string, mimeType: string, vision: VisionFn = generateVisionJson): Promise<{ result: MealResult; fromCache: boolean }> {
  const { value, fromCache } = await cached(imageKey('meal', base64), async () =>
    vision({ prompt: MEAL_PROMPT, system: 'You are a food-recognition assistant for a nutrition tracker.', schema: MEAL_SCHEMA, image: { mimeType, base64 } }),
  );
  const parsed = parseMealRead(value, matchFood);
  return { result: { mode: 'meal', ...parsed, disclaimer: MEAL_DISCLAIMER }, fromCache };
}
