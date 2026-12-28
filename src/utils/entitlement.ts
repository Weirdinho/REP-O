/**
 * Who has Pro, and why. Pure functions shared by the backend (the only place that decides) and the tests.
 *
 * Three rules keep people from losing time they paid for or getting time they did not:
 *  1. Access runs to the end of the paid period, whatever the person does afterwards (cancel, turn off renewal).
 *  2. Only a refund or an expiry event ends access early; a failed charge keeps access through the store's grace period.
 *  3. Sources never overwrite each other: web payments, store subscriptions and administrator grants are combined,
 *     and the latest end date wins.
 */
import type { Entitlement, EntitlementSource, EntitlementStatus } from '../types/billing.ts';

export interface StoreSubLike {
  store: 'app_store' | 'play_store';
  productId: string;
  interval?: 'monthly' | 'yearly' | null;
  periodType?: 'trial' | 'intro' | 'normal' | null;
  expiresAt?: Date | null;
  graceUntil?: Date | null;
  willRenew?: boolean;
  billingIssueAt?: Date | null;
  refundedAt?: Date | null;
  paused?: boolean;
  environment?: 'production' | 'sandbox';
}

const ms = (d?: Date | null) => (d ? d.getTime() : 0);

/** Monthly or yearly from a store product id ("repwise_pro_annual", "pro:monthly", ...). */
export function intervalOfProduct(productId: string): 'monthly' | 'yearly' | undefined {
  if (/year|annual|12m|\b1y\b/i.test(productId)) return 'yearly';
  if (/month|\b1m\b/i.test(productId)) return 'monthly';
  return undefined;
}

export const manageUrl = (store: 'app_store' | 'play_store'): string =>
  store === 'app_store' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';

export interface SubState {
  access: boolean;
  /** When access ends if nothing else happens. */
  until: Date | null;
  status: EntitlementStatus;
}

/** State of one store subscription at `now`. */
export function subState(sub: StoreSubLike, now: Date): SubState {
  const expires = sub.expiresAt ?? null;
  if (sub.refundedAt) return { access: false, until: null, status: 'refunded' };
  const grace = sub.billingIssueAt && sub.graceUntil ? sub.graceUntil : null;
  const end = grace && ms(grace) > ms(expires) ? grace : expires;
  if (!end || now.getTime() >= end.getTime()) return { access: false, until: end, status: 'expired' };
  const pastPaidPeriod = expires ? now.getTime() >= expires.getTime() : false;
  let status: EntitlementStatus;
  if (pastPaidPeriod) status = 'grace';
  else if (sub.billingIssueAt) status = 'billing_issue';
  else if (sub.willRenew === false || sub.paused) status = 'cancelled';
  else if (sub.periodType === 'trial') status = 'trial';
  else if (sub.periodType === 'intro') status = 'intro';
  else status = 'active';
  return { access: true, until: end, status };
}

export interface EntitlementInputs {
  /** End of access paid for on the web (or a trial). `'forever'` = granted with no end date. Null = none. */
  webUntil: Date | 'forever' | null;
  webInterval?: 'monthly' | 'yearly' | null;
  webIsTrial?: boolean;
  /** The person asked to stop; the time already paid for still counts. */
  webCancelled?: boolean;
  subs: StoreSubLike[];
}

/** Combines every source into the single answer the app shows. */
export function computeEntitlement(input: EntitlementInputs, now: Date = new Date()): Entitlement {
  type Candidate = { until: Date | null; source: EntitlementSource; status: EntitlementStatus; willRenew: boolean; interval?: 'monthly' | 'yearly'; manage?: string; sandbox?: boolean };
  const candidates: Candidate[] = [];

  if (input.webUntil === 'forever') {
    candidates.push({ until: null, source: 'granted', status: 'active', willRenew: false });
  } else if (input.webUntil && input.webUntil.getTime() > now.getTime()) {
    candidates.push({
      until: input.webUntil,
      source: input.webIsTrial ? 'trial' : 'web',
      status: input.webIsTrial ? 'trial' : input.webCancelled ? 'cancelled' : 'active', // web payments are prepaid: `willRenew` is false either way
      willRenew: false,
      interval: input.webInterval ?? undefined,
    });
  }
  for (const sub of input.subs) {
    const st = subState(sub, now);
    if (!st.access) continue;
    candidates.push({
      until: st.until,
      source: sub.store,
      status: st.status,
      willRenew: sub.willRenew !== false && !sub.paused && !sub.billingIssueAt,
      interval: sub.interval ?? intervalOfProduct(sub.productId),
      manage: manageUrl(sub.store),
      sandbox: sub.environment === 'sandbox',
    });
  }

  if (candidates.length === 0) {
    // Report why access ended when the most recent store subscription ended by refund or expiry.
    const last = [...input.subs].sort((a, b) => ms(b.expiresAt) - ms(a.expiresAt))[0];
    const status: EntitlementStatus = last ? subState(last, now).status : 'none';
    return { active: false, status: last ? status : 'none', source: last ? last.store : 'none', willRenew: false, until: last?.expiresAt?.toISOString(), manageUrl: last ? manageUrl(last.store) : undefined };
  }
  // No end date beats any end date; otherwise the latest end wins.
  candidates.sort((a, b) => (a.until === null ? Infinity : a.until.getTime()) - (b.until === null ? Infinity : b.until.getTime()));
  const best = candidates[candidates.length - 1];
  return {
    active: true,
    status: best.status,
    source: best.source,
    until: best.until?.toISOString(),
    willRenew: best.willRenew,
    interval: best.interval,
    manageUrl: best.manage,
    sandbox: best.sandbox || undefined,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// RevenueCat events
// ---------------------------------------------------------------------------------------------------------------

export interface RevenueCatEvent {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  product_id?: string;
  new_product_id?: string;
  entitlement_ids?: string[] | null;
  period_type?: string;
  purchased_at_ms?: number;
  expiration_at_ms?: number | null;
  grace_period_expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  store?: string;
  environment?: string;
  cancel_reason?: string;
  expiration_reason?: string;
  transferred_from?: string[];
  transferred_to?: string[];
}

export type StoreName = 'app_store' | 'play_store';

export const storeOf = (s?: string): StoreName | null => {
  const v = String(s ?? '').toUpperCase();
  return v === 'APP_STORE' || v === 'MAC_APP_STORE' ? 'app_store' : v === 'PLAY_STORE' ? 'play_store' : null;
};

/** The fields of a stored subscription an event may change. */
export interface SubPatch {
  productId: string;
  interval?: 'monthly' | 'yearly';
  periodType?: 'trial' | 'intro' | 'normal';
  purchasedAt?: Date;
  expiresAt?: Date;
  graceUntil?: Date | null;
  willRenew?: boolean;
  billingIssueAt?: Date | null;
  refundedAt?: Date | null;
  paused?: boolean;
  environment: 'production' | 'sandbox';
}

const date = (v?: number | null) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? new Date(v) : undefined);

/** Event types that change access. Everything else (TEST, INVOICE_ISSUANCE, ...) is acknowledged and ignored. */
export const HANDLED_EVENTS = new Set([
  'INITIAL_PURCHASE', 'RENEWAL', 'CANCELLATION', 'UNCANCELLATION', 'EXPIRATION', 'BILLING_ISSUE', 'PRODUCT_CHANGE',
  'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_EXTENDED', 'REFUND_REVERSED', 'TRANSFER',
]);

/**
 * Turns one RevenueCat event into a change to a stored subscription. Returns null when the event does not
 * concern a store subscription (a different store, or not our entitlement).
 */
export function patchFromEvent(ev: RevenueCatEvent, entitlementId: string): SubPatch | null {
  const store = storeOf(ev.store);
  if (!store || !ev.product_id) return null;
  if (Array.isArray(ev.entitlement_ids) && ev.entitlement_ids.length > 0 && !ev.entitlement_ids.includes(entitlementId)) return null;
  const at = date(ev.event_timestamp_ms) ?? new Date();
  const patch: SubPatch = {
    productId: ev.product_id,
    interval: intervalOfProduct(ev.product_id),
    environment: String(ev.environment).toUpperCase() === 'SANDBOX' ? 'sandbox' : 'production',
  };
  const period = String(ev.period_type ?? '').toUpperCase();
  const periodType = period === 'TRIAL' ? 'trial' : period === 'INTRO' ? 'intro' : 'normal';
  const purchased = date(ev.purchased_at_ms);
  const expires = date(ev.expiration_at_ms);

  switch (ev.type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'UNCANCELLATION':
    case 'SUBSCRIPTION_EXTENDED':
    case 'REFUND_REVERSED':
      Object.assign(patch, { periodType, purchasedAt: purchased, expiresAt: expires, willRenew: true, billingIssueAt: null, graceUntil: null, paused: false });
      if (ev.type === 'REFUND_REVERSED') patch.refundedAt = null;
      return patch;
    case 'PRODUCT_CHANGE':
      // The new product starts at the next renewal; what is already paid for stays valid.
      return { ...patch, willRenew: true };
    case 'CANCELLATION': {
      const reason = String(ev.cancel_reason ?? '').toUpperCase();
      if (reason === 'CUSTOMER_SUPPORT') return { ...patch, refundedAt: at, willRenew: false }; // refunded: access ends now
      if (reason === 'BILLING_ERROR') return { ...patch, expiresAt: expires, willRenew: false, billingIssueAt: at, graceUntil: date(ev.grace_period_expiration_at_ms) ?? null };
      return { ...patch, expiresAt: expires, willRenew: false }; // turned off renewal: keeps access until `expiresAt`
    }
    case 'BILLING_ISSUE':
      return { ...patch, billingIssueAt: at, graceUntil: date(ev.grace_period_expiration_at_ms) ?? null };
    case 'SUBSCRIPTION_PAUSED':
      return { ...patch, expiresAt: expires, willRenew: false, paused: true };
    case 'EXPIRATION':
      // The store says the subscription is over. Grace, if any, ended with it.
      return { ...patch, expiresAt: expires ?? at, willRenew: false, graceUntil: null };
    default:
      return null;
  }
}

/** Applies a patch to the stored row (or a new one). Fields the patch leaves out keep their value. */
export function mergePatch<T extends Partial<SubPatch>>(current: T | null, patch: SubPatch): SubPatch {
  const base = (current ?? {}) as Partial<SubPatch>;
  const out = { ...base, ...patch } as SubPatch;
  for (const key of Object.keys(patch) as (keyof SubPatch)[]) if (patch[key] === undefined && base[key] !== undefined) (out as any)[key] = base[key];
  return out;
}

/** RevenueCat app user ids that are real REPWISE user ids ("usr-..."). Anonymous ids are never matched to an account. */
export const isAnonymousRcId = (id?: string) => !id || id.startsWith('$RCAnonymousID');
