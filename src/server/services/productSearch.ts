/**
 * Finds packaged products by name in Open Food Facts, to offer beside what was read from a food-label photo.
 * Nothing is ever invented: an incomplete record says what is missing, and the person always chooses.
 */
import type { FoodProduct } from '../../types/nutrition.ts';
import { normalizeOffProduct } from '../../utils/foodProduct.ts';

const UA = 'REPWISE/1.0 (https://github.com/Weirdinho/REP-O)';
export const offBase = () => (process.env.OPENFOODFACTS_URL || 'https://world.openfoodfacts.org').replace(/\/+$/, '');
const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,categories,serving_size,serving_quantity,image_front_small_url,image_small_url,nutriments';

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

/** Text search on Open Food Facts, for a package photo whose name was read. */
export async function searchOffByName(query: string, limit = 4): Promise<FoodProduct[]> {
  const q = query.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q.length < 3) return [];
  const r = await getJson(`${offBase()}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${limit * 2}&fields=${OFF_FIELDS}`);
  const products = (r?.json as { products?: Array<Record<string, any>> } | null)?.products;
  if (!r || r.status !== 200 || !Array.isArray(products)) return [];
  const out: FoodProduct[] = [];
  for (const p of products) {
    const code = String(p.code ?? '').replace(/\D/g, '');
    if (!code) continue;
    const prod = normalizeOffProduct({ status: 1, product: p }, code);
    if (prod && prod.quality !== 'insufficient') out.push(prod);
    if (out.length >= limit) break;
  }
  return out;
}
