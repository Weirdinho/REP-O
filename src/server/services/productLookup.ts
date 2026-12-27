/**
 * Barcode → product, from real databases, in order:
 *   1. Open Food Facts API v3 (v2 as a fallback if v3 errors)
 *   2. USDA FoodData Central Branded Foods (only when USDA_API_KEY is set)
 * The best complete record wins. Nothing is ever invented: an incomplete record says what is missing.
 */
import type { BarcodeProduct } from '../../types/nutrition.ts';
import { QUALITY_RANK, gtinKey, normalizeOffProduct, normalizeUsdaProduct, offV3ToV2 } from '../../utils/barcode.ts';

const UA = 'REPWISE/1.0 (https://github.com/Weirdinho/REP-O)';
export const offBase = () => (process.env.OPENFOODFACTS_URL || 'https://world.openfoodfacts.org').replace(/\/+$/, '');
export const usdaBase = () => (process.env.USDA_URL || 'https://api.nal.usda.gov/fdc/v1').replace(/\/+$/, '');
export const usdaKey = () => process.env.USDA_API_KEY?.trim() || '';
export const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,categories,serving_size,serving_quantity,image_front_small_url,image_small_url,nutriments';

export type ProviderResult = { state: 'found'; product: BarcodeProduct } | { state: 'not_found' } | { state: 'error' } | { state: 'skipped' };

async function getJson(url: string, timeoutMs = 7000): Promise<{ status: number; json: unknown } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: ctrl.signal });
    let json: unknown = null;
    try { json = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, json };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupOff(code: string): Promise<ProviderResult> {
  const v3 = await getJson(`${offBase()}/api/v3/product/${code}?fields=${OFF_FIELDS}`);
  if (v3 && (v3.status === 200 || v3.status === 404)) {
    const mapped = offV3ToV2(v3.json);
    const product = normalizeOffProduct(mapped, code);
    return product ? { state: 'found', product } : { state: 'not_found' };
  }
  // v3 failed (network, 5xx, 429): v2 is still served, so try it before giving up.
  const v2 = await getJson(`${offBase()}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
  if (!v2 || (v2.status !== 200 && v2.status !== 404)) return { state: 'error' };
  const product = normalizeOffProduct(v2.status === 404 ? { status: 0 } : v2.json, code);
  return product ? { state: 'found', product } : { state: 'not_found' };
}

export async function lookupUsda(code: string): Promise<ProviderResult> {
  const key = usdaKey();
  if (!key) return { state: 'skipped' };
  const r = await getJson(`${usdaBase()}/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(gtinKey(code))}&dataType=Branded&pageSize=10`);
  if (!r || r.status !== 200) return { state: 'error' };
  const product = normalizeUsdaProduct(r.json, code);
  return product ? { state: 'found', product } : { state: 'not_found' };
}

export interface LookupOutcome {
  product?: BarcodeProduct;
  /** Every configured provider answered "not found". Only then may the miss be cached. */
  definitiveMiss: boolean;
  /** No provider could be reached at all. */
  unavailable: boolean;
  sourcesTried: string[];
}

/** Picks the best record; when sources disagree on quality the more complete one wins, ties go to the first source. */
export function chooseBest(results: Array<{ name: string; result: ProviderResult }>): BarcodeProduct | undefined {
  let best: BarcodeProduct | undefined;
  for (const { result } of results) {
    if (result.state !== 'found') continue;
    if (!best || QUALITY_RANK[result.product.quality] > QUALITY_RANK[best.quality]) best = result.product;
  }
  return best;
}

export async function lookupProduct(code: string): Promise<LookupOutcome> {
  const results: Array<{ name: string; result: ProviderResult }> = [];
  const off = await lookupOff(code);
  results.push({ name: 'Open Food Facts', result: off });
  // A complete Open Food Facts record is enough; the second source is for misses and incomplete records.
  if (!(off.state === 'found' && off.product.quality === 'complete')) results.push({ name: 'USDA FoodData Central', result: await lookupUsda(code) });
  const product = chooseBest(results);
  const asked = results.filter((r) => r.result.state !== 'skipped');
  return {
    ...(product ? { product } : {}),
    definitiveMiss: !product && asked.length > 0 && asked.every((r) => r.result.state === 'not_found'),
    unavailable: !product && asked.length > 0 && asked.every((r) => r.result.state === 'error'),
    sourcesTried: asked.map((r) => r.name),
  };
}

/** Text search on Open Food Facts, for a package photo whose name was read but whose barcode was not. */
export async function searchOffByName(query: string, limit = 4): Promise<BarcodeProduct[]> {
  const q = query.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q.length < 3) return [];
  const r = await getJson(`${offBase()}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${limit * 2}&fields=${OFF_FIELDS}`);
  const products = (r?.json as { products?: Array<Record<string, any>> } | null)?.products;
  if (!r || r.status !== 200 || !Array.isArray(products)) return [];
  const out: BarcodeProduct[] = [];
  for (const p of products) {
    const code = String(p.code ?? '').replace(/\D/g, '');
    if (!/^\d{8}$|^\d{13}$/.test(code)) continue;
    const prod = normalizeOffProduct({ status: 1, product: p }, code);
    if (prod && prod.quality !== 'insufficient') out.push(prod);
    if (out.length >= limit) break;
  }
  return out;
}
