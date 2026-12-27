import type { BarcodeLookupResponse, BarcodeProduct, ScannedProductRecord } from '../../types/nutrition.ts';
import { normalizeBarcode, normalizeOffProduct } from '../../utils/barcode.ts';
import type { AuthedRequest } from '../auth.ts';
import { CustomFoodModel, ProductCacheModel, ScannedProductModel } from '../models/index.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';
import { lookupProduct, usdaKey } from '../services/productLookup.ts';
import { customFoodOut } from './nutritionController.ts';

const round1 = (n: number) => Math.round(n * 10) / 10;
const NEGATIVE_CACHE_MS = 24 * 3600_000; // a miss is re-checked after a day: databases gain products

/**
 * Looks a barcode up (Open Food Facts v3, then USDA when configured), with a shared cache so each product is fetched at most
 * every two weeks. Only a definite "not found" from every source is cached, never a network failure.
 */
export const lookupBarcode = route(async (req: AuthedRequest, res) => {
  const norm = normalizeBarcode(String(req.params.code ?? ''), typeof req.query.format === 'string' ? req.query.format : undefined);
  if (!norm) throw new HttpError(400, 'That is not a valid EAN or UPC barcode. Check the digits and try again.');
  const code = norm.code;

  const cached = await ProductCacheModel.findById(code).lean();
  if (cached && (cached.found || Date.now() - new Date(cached.fetchedAt as Date).getTime() < NEGATIVE_CACHE_MS)) {
    const out: BarcodeLookupResponse = cached.found && cached.product
      ? { barcode: code, found: true, product: { ...(cached.product as BarcodeProduct), source: 'cache' as const } }
      : { barcode: code, found: false, reason: 'not_found', usdaConfigured: Boolean(usdaKey()) };
    return res.json(out);
  }
  const outcome = await lookupProduct(code);
  if (outcome.unavailable) throw new HttpError(503, 'The product database could not be reached. You can photograph the package or enter the nutrition information manually.');
  if (outcome.product || outcome.definitiveMiss) {
    await ProductCacheModel.updateOne(
      { _id: code },
      { $set: { found: Boolean(outcome.product), ...(outcome.product ? { product: outcome.product } : {}), fetchedAt: new Date() }, ...(outcome.product ? {} : { $unset: { product: 1 } }) },
      { upsert: true },
    ).catch(() => undefined);
  }
  const out: BarcodeLookupResponse = outcome.product
    ? { barcode: code, found: true, product: outcome.product }
    : { barcode: code, found: false, reason: 'not_found', usdaConfigured: Boolean(usdaKey()) };
  res.json(out);
});

const PROVENANCE: Record<string, Pick<BarcodeProduct, 'provenance' | 'sourceName'>> = {
  openfoodfacts: { provenance: 'database', sourceName: 'Open Food Facts (community database)' },
  usda: { provenance: 'database', sourceName: 'USDA FoodData Central (Branded Foods, from manufacturer labels)' },
  label: { provenance: 'label', sourceName: 'Read from the package label and confirmed by you' },
  estimate: { provenance: 'estimated', sourceName: 'Estimated by AI from a photo' },
  manual: { provenance: 'manual', sourceName: 'Entered by you' },
};

function recordOut(doc: any): ScannedProductRecord {
  const missing: BarcodeProduct['missing'] = [];
  const product: BarcodeProduct = {
    barcode: doc.barcode,
    name: doc.name,
    ...(doc.brand ? { brand: doc.brand } : {}),
    ...(doc.imageUrl ? { imageUrl: doc.imageUrl } : {}),
    servingLabel: doc.servingLabel,
    servingGrams: doc.servingGrams,
    servingAssumed: Boolean(doc.servingAssumed),
    per100g: { kcal: doc.per100g.kcal, proteinG: doc.per100g.proteinG, carbsG: doc.per100g.carbsG, fatG: doc.per100g.fatG },
    missing,
    extras: doc.extras ?? {},
    quality: doc.quality,
    warnings: [],
    source: doc.source,
    ...PROVENANCE[doc.source as string],
  };
  const food = doc.__food ?? {
    id: doc.customFoodId ?? '',
    name: doc.name,
    category: 'My foods',
    region: 'international' as const,
    per100g: product.per100g,
    servings: [{ label: doc.servingLabel, grams: doc.servingGrams }, { label: '100 g', grams: 100 }],
    defaultServing: 0,
    isCustom: true,
    source: 'Scanned product',
  };
  return { barcode: doc.barcode, product, food, scanCount: doc.scanCount, lastScannedAt: new Date(doc.lastScannedAt).toISOString() };
}

async function withFoods(docs: any[], userId: string): Promise<ScannedProductRecord[]> {
  const foods = new Map((await CustomFoodModel.find({ userId, _id: { $in: docs.map((d) => d.customFoodId).filter(Boolean) } })).map((f) => [String(f._id), customFoodOut(f)]));
  return docs.map((d) => recordOut({ ...(d.toObject ? d.toObject() : d), __food: foods.get(d.customFoodId) }));
}

const foodName = (name: string, brand?: string) => (brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name).slice(0, 80);

/** Saves (or updates) a scanned or manually entered product and keeps a matching custom food, so the normal food log can use it. */
export const saveScan = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const b = req.body ?? {};
  const norm = normalizeBarcode(String(b.barcode ?? ''));
  if (!norm) throw new HttpError(400, 'That is not a valid EAN or UPC barcode.');
  const name = text(b.name, 120);
  if (name.length < 2) throw new HttpError(400, 'Please give the product a name.');
  const brand = text(b.brand, 60) || undefined;
  const servingGrams = round1(numberInRange(b.servingGrams, 1, 5000, 'Serving size (g)'));
  const per = b.per100g ?? {};
  const per100g = {
    kcal: round1(numberInRange(per.kcal, 0, 900, 'Calories per 100 g')),
    proteinG: round1(numberInRange(per.proteinG ?? 0, 0, 100, 'Protein per 100 g')),
    carbsG: round1(numberInRange(per.carbsG ?? 0, 0, 100, 'Carbohydrate per 100 g')),
    fatG: round1(numberInRange(per.fatG ?? 0, 0, 100, 'Fat per 100 g')),
  };
  if (per100g.proteinG + per100g.carbsG + per100g.fatG > 105) throw new HttpError(400, 'Protein, carbohydrate and fat cannot add up to more than 100 g per 100 g. Check the label.');
  const servingLabel = text(b.servingLabel, 80) || `${servingGrams} g`;
  const extras: Record<string, number> = {};
  for (const k of ['fiberG', 'sugarG', 'saturatedFatG', 'saltG', 'sodiumMg'] as const) {
    const v = Number(b.extras?.[k]);
    if (Number.isFinite(v) && v >= 0 && v <= 100_000) extras[k] = round1(v);
  }
  const source = oneOf(b.source ?? 'manual', ['openfoodfacts', 'usda', 'label', 'estimate', 'manual', 'cache'] as const, 'source');
  const imageUrl = typeof b.imageUrl === 'string' && /^https:\/\/[^\s]{1,380}$/.test(b.imageUrl) ? b.imageUrl : undefined;

  const existing = await ScannedProductModel.findOne({ userId: user.id, barcode: norm.code });
  if (!existing && (await ScannedProductModel.countDocuments({ userId: user.id })) >= 300) {
    throw new HttpError(400, 'You have saved the maximum number of scanned products (300). Delete some to add more.');
  }

  let customFoodId = existing?.customFoodId;
  const foodFields = { name: foodName(name, brand), servingLabel: servingLabel.slice(0, 60), servingGrams: Math.min(5000, servingGrams), per100g };
  const existingFood = customFoodId ? await CustomFoodModel.findOne({ _id: customFoodId, userId: user.id }) : null;
  if (existingFood) {
    existingFood.set(foodFields);
    await existingFood.save();
  } else {
    if ((await CustomFoodModel.countDocuments({ userId: user.id })) >= 300) throw new HttpError(400, 'You have reached the limit of 300 custom foods. Delete some to add more.');
    customFoodId = String((await CustomFoodModel.create({ userId: user.id, ...foodFields }))._id);
  }

  const fields = {
    name,
    ...(brand ? { brand } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    servingLabel,
    servingGrams,
    servingAssumed: Boolean(b.servingAssumed),
    per100g,
    extras,
    quality: oneOf(b.quality ?? 'complete', ['complete', 'partial', 'insufficient'] as const, 'quality'),
    source,
    customFoodId,
    lastScannedAt: new Date(),
  };
  const doc = await ScannedProductModel.findOneAndUpdate(
    { userId: user.id, barcode: norm.code },
    { $set: fields, $inc: { scanCount: 1 }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
  res.status(201).json({ record: (await withFoods([doc], user.id))[0] });
});

export const listScans = route(async (req: AuthedRequest, res) => {
  const frequent = req.query.sort === 'frequent';
  const docs = await ScannedProductModel.find({ userId: req.authUser!.id })
    .sort(frequent ? { scanCount: -1, lastScannedAt: -1 } : { lastScannedAt: -1 })
    .limit(60);
  res.json({ scans: await withFoods(docs, req.authUser!.id) });
});

export const deleteScan = route(async (req: AuthedRequest, res) => {
  const norm = normalizeBarcode(String(req.params.barcode ?? ''));
  if (!norm) throw new HttpError(400, 'That is not a valid barcode.');
  const doc = await ScannedProductModel.findOneAndDelete({ userId: req.authUser!.id, barcode: norm.code });
  if (!doc) throw new HttpError(404, 'That product is not in your scan history.');
  if (doc.customFoodId) await CustomFoodModel.deleteOne({ _id: doc.customFoodId, userId: req.authUser!.id });
  res.json({ ok: true });
});
