/**
 * In-app purchases through RevenueCat (Apple App Store / Google Play Billing).
 *
 * The app only ever *starts* a purchase here. Whether a person is Pro is decided by the REPWISE server, which hears
 * about every purchase from RevenueCat and answers on /api/subscriptions/me. Nothing in this file grants access.
 * The native module is loaded defensively so Expo Go, web and builds without store keys keep working (the paywall
 * then says purchases are unavailable instead of crashing).
 */
import { Platform } from 'react-native';
import { api } from '@/lib/api';
import type { Entitlement, StoreBillingInfo } from '@shared/types/billing';
import type { User } from '@shared/types/repwise';

export interface StorePackage {
  id: string;
  interval: 'monthly' | 'yearly';
  title: string;
  /** Localised price straight from the store, e.g. "$14.00". */
  priceString: string;
  /** Per-month equivalent for yearly plans, from the store's own numbers. */
  perMonthString?: string;
  /** e.g. "7 days free" — only when the store reports an introductory free trial for this person. */
  trialText?: string;
  introText?: string;
  raw: unknown;
}

type PurchasesModule = typeof import('react-native-purchases').default;
let mod: PurchasesModule | null | undefined;
let configuredFor: string | null = null;

const apiKey = () => (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : Platform.OS === 'android' ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY : undefined);

function load(): PurchasesModule | null {
  if (mod !== undefined) return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = (require('react-native-purchases') as { default: PurchasesModule }).default;
  } catch {
    mod = null; // native module not in this build (Expo Go)
  }
  return mod;
}

export const storePurchasesAvailable = (): boolean => Platform.OS !== 'web' && !!apiKey() && !!load();

/** Links this device's purchases to the signed-in REPWISE account. Safe to call repeatedly; never throws. */
export async function identifyPurchaser(userId: string | null): Promise<void> {
  const P = load();
  const key = apiKey();
  if (!P || !key) return;
  try {
    if (!userId) {
      if (configuredFor) await P.logOut().catch(() => undefined);
      configuredFor = null;
      return;
    }
    if (configuredFor === userId) return;
    if (!configuredFor) {
      P.configure({ apiKey: key, appUserID: userId });
    } else {
      await P.logIn(userId);
    }
    configuredFor = userId;
  } catch {
    /* purchases stay unavailable; the paywall explains */
  }
}

const unitWord = (unit: string, n: number): string => {
  const base = { DAY: 'day', WEEK: 'week', MONTH: 'month', YEAR: 'year' }[unit] ?? unit.toLowerCase();
  return `${n} ${base}${n === 1 ? '' : 's'}`;
};

export async function loadStorePackages(): Promise<StorePackage[]> {
  const P = load();
  if (!P || !configuredFor) return [];
  const offerings = await P.getOfferings();
  const cur = offerings.current;
  if (!cur) return [];
  const out: StorePackage[] = [];
  const add = (pkg: any, interval: 'monthly' | 'yearly') => {
    if (!pkg) return;
    const p = pkg.product;
    const intro = p.introPrice;
    const free = intro && Number(intro.price) === 0;
    out.push({
      id: pkg.identifier,
      interval,
      title: interval === 'yearly' ? 'Yearly' : 'Monthly',
      priceString: p.priceString,
      perMonthString: interval === 'yearly' && p.pricePerMonthString ? p.pricePerMonthString : undefined,
      trialText: free ? `${unitWord(intro.periodUnit, intro.periodNumberOfUnits * (intro.cycles || 1))} free` : undefined,
      introText: intro && !free ? `${intro.priceString} for ${unitWord(intro.periodUnit, intro.periodNumberOfUnits * (intro.cycles || 1))}` : undefined,
      raw: pkg,
    });
  };
  add(cur.annual, 'yearly');
  add(cur.monthly, 'monthly');
  return out;
}

export type PurchaseResult = { cancelled: true } | { cancelled: false; entitlement: Entitlement | null; user: User | null; verified: boolean };

/** Asks the server to re-check this account's store subscriptions. The server decides; the client only waits. */
export async function syncWithServer(): Promise<{ entitlement: Entitlement; user: User; verified: boolean; store?: StoreBillingInfo }> {
  return api('/api/subscriptions/native/sync', { method: 'POST', body: {} });
}

/** Buy a package, then let the server confirm. Retries the confirmation briefly because webhooks can lag a moment. */
export async function purchase(pkg: StorePackage): Promise<PurchaseResult> {
  const P = load();
  if (!P) throw new Error('Purchases are not available in this build.');
  try {
    await P.purchasePackage(pkg.raw as never);
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return { cancelled: true };
    throw e;
  }
  return { cancelled: false, ...(await confirmWithServer()) };
}

export async function restore(): Promise<PurchaseResult> {
  const P = load();
  if (!P) throw new Error('Purchases are not available in this build.');
  await P.restorePurchases();
  return { cancelled: false, ...(await confirmWithServer()) };
}

async function confirmWithServer(): Promise<{ entitlement: Entitlement | null; user: User | null; verified: boolean }> {
  let last: { entitlement: Entitlement; user: User; verified: boolean } | null = null;
  for (let i = 0; i < 4; i++) {
    last = await syncWithServer();
    if (last.entitlement.active) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return last ?? { entitlement: null, user: null, verified: false };
}
