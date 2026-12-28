/**
 * App Store and Google Play subscriptions, through RevenueCat.
 *
 * The phone never grants Pro. Two server-side paths do:
 *  - the RevenueCat webhook (authenticated with a shared secret), and
 *  - a lookup against RevenueCat's REST API using a secret key, run when the app says "I just bought" or "restore".
 * Both end in `recomputeUserEntitlement`, which merges every source (web payments, store subscriptions, grants)
 * into the user's `planTier` and `proUntil`, the fields the rest of the app already reads.
 */
import { config } from '../config.ts';
import { BillingEventModel, StoreSubscriptionModel, UserModel } from '../models/index.ts';
import { notify } from './notifications.ts';
import {
  HANDLED_EVENTS,
  computeEntitlement,
  intervalOfProduct,
  isAnonymousRcId,
  mergePatch,
  patchFromEvent,
  storeOf,
  type RevenueCatEvent,
  type StoreSubLike,
  type SubPatch,
} from '../../utils/entitlement.ts';
import type { Entitlement } from '../../types/billing.ts';

const FOREVER = new Date('9999-12-31T00:00:00Z');
const subId = (userId: string, store: string, productId: string) => `${userId}:${store}:${productId}`;

export const isStoreBillingEnabled = () => Boolean(config.revenueCatWebhookSecret);

/** Reads what the user is entitled to right now, from the user record and every store subscription. */
export async function entitlementFor(userId: string, now = new Date()): Promise<Entitlement> {
  const [user, subs] = await Promise.all([
    UserModel.findById(userId).select('planTier proUntil webProUntil subscriptionStatus billingInterval').lean<any>(),
    StoreSubscriptionModel.find({ userId }).lean<any[]>(),
  ]);
  return computeEntitlement(inputsFor(user, subs), now);
}

function inputsFor(user: any, subs: any[]) {
  // Before the first store event a user has only `proUntil` (web payment, trial or administrator grant).
  let webUntil: Date | 'forever' | null = null;
  if (user?.webProUntil) webUntil = user.webProUntil >= FOREVER ? 'forever' : user.webProUntil;
  else if (!subs.length || !user?.storeProUntil) {
    if (user?.planTier === 'pro' && !user?.proUntil && !user?.storeProUntil) webUntil = 'forever';
    else if (user?.proUntil && !user?.storeProUntil) webUntil = user.proUntil;
  }
  return {
    webUntil,
    webInterval: user?.billingInterval ?? null,
    webIsTrial: user?.subscriptionStatus === 'trial',
    webCancelled: user?.subscriptionStatus === 'cancelled',
    subs: subs as StoreSubLike[],
  };
}

/** Writes the merged answer onto the user. Does nothing for people with no store subscription, so web-only accounts are untouched. */
export async function recomputeUserEntitlement(userId: string, now = new Date()): Promise<Entitlement | null> {
  const subs = await StoreSubscriptionModel.find({ userId }).lean<any[]>();
  const user = await UserModel.findById(userId).select('planTier proUntil webProUntil storeProUntil subscriptionStatus billingInterval').lean<any>();
  if (!user) return null;
  // Web-only accounts are never touched. An account that used to have a store subscription (moved away) is re-evaluated.
  if (!subs.length && !user.storeProUntil) return null;
  const input = inputsFor(user, subs);
  const ent = computeEntitlement(input, now);

  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  // Remember the web side on its own so a store event can never overwrite or lose it.
  if (!user.webProUntil) set.webProUntil = input.webUntil === 'forever' ? FOREVER : input.webUntil ?? undefined;
  if (set.webProUntil === undefined) delete set.webProUntil;
  const storeUntil = subs.map((s) => s.expiresAt as Date | undefined).filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0];
  if (storeUntil) set.storeProUntil = storeUntil;
  else unset.storeProUntil = 1;

  if (ent.active) {
    set.planTier = 'pro';
    set.subscriptionStatus = ent.status === 'trial' || ent.status === 'intro' ? 'trial' : ent.status === 'cancelled' ? 'cancelled' : 'active';
    if (ent.interval) set.billingInterval = ent.interval;
    if (ent.until) set.proUntil = new Date(ent.until);
    else unset.proUntil = 1;
  } else {
    set.planTier = 'free';
    set.subscriptionStatus = 'free';
    unset.proUntil = 1;
  }
  const wasPro = user.planTier === 'pro';
  await UserModel.updateOne({ _id: userId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });

  if (!wasPro && ent.active) {
    await notify(userId, {
      category: 'billing',
      title: 'REPWISE Pro is active',
      body: ent.until ? `Your subscription runs until ${ent.until.slice(0, 10)}.` : 'Your Pro access is active.',
      link: { tab: 'pricing' },
      dedupeKey: `store-active:${userId}:${(ent.until ?? 'open').slice(0, 7)}`,
    }).catch(() => undefined);
  }
  return ent;
}

export type EventOutcome = 'applied' | 'duplicate' | 'ignored' | 'stale' | 'unknown_user';

function candidateUserIds(ev: RevenueCatEvent): string[] {
  const ids = ev.type === 'TRANSFER' ? [...(ev.transferred_to ?? [])] : [ev.app_user_id, ev.original_app_user_id, ...(ev.aliases ?? [])];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && !isAnonymousRcId(id) && id.length <= 80))];
}

/** Applies one webhook event. Safe to call twice with the same event, and with events that arrive out of order. */
export async function applyRevenueCatEvent(ev: RevenueCatEvent, now = new Date()): Promise<EventOutcome> {
  if (!ev?.id || !ev.type || !HANDLED_EVENTS.has(ev.type)) return 'ignored';
  const patch = patchFromEvent(ev, config.revenueCatEntitlementId);
  if (!patch && ev.type !== 'TRANSFER') return 'ignored';

  try {
    await BillingEventModel.create({ _id: ev.id, type: ev.type });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return 'duplicate';
    throw err;
  }
  try {
    if (ev.type === 'TRANSFER') return await applyTransfer(ev, now);
    const users = await UserModel.find({ _id: { $in: candidateUserIds(ev) } }).select('_id').lean<any[]>();
    if (!users.length) return 'unknown_user';
    return await upsertFromPatch(String(users[0]._id), ev, patch!, now);
  } catch (err) {
    await BillingEventModel.deleteOne({ _id: ev.id }).catch(() => undefined); // let the provider's retry run it again
    throw err;
  }
}

async function upsertFromPatch(userId: string, ev: RevenueCatEvent, patch: SubPatch, now: Date): Promise<EventOutcome> {
  const store = storeOf(ev.store)!;
  const id = subId(userId, store, patch.productId);
  const eventMs = ev.event_timestamp_ms && ev.event_timestamp_ms > 0 ? ev.event_timestamp_ms : now.getTime();
  const current: any = await StoreSubscriptionModel.findById(id).lean();
  if (current && (current.lastEventAtMs ?? 0) > eventMs) return 'stale';

  const merged = mergePatch(current, patch);
  // A new purchase or renewal made after a refund is a new, paid transaction: it restores access.
  const renewalLike = ['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'SUBSCRIPTION_EXTENDED'].includes(String(ev.type));
  if (renewalLike && current?.refundedAt && (!patch.purchasedAt || patch.purchasedAt > current.refundedAt)) merged.refundedAt = null;
  // A refund must never be undone by a plain cancellation event that arrives after it.
  const fields = { ...merged, store, userId, lastEventAtMs: eventMs, lastEventType: ev.type };
  await StoreSubscriptionModel.updateOne({ _id: id }, { $set: fields }, { upsert: true });
  await recomputeUserEntitlement(userId, now);
  return 'applied';
}

async function applyTransfer(ev: RevenueCatEvent, now: Date): Promise<EventOutcome> {
  const to = candidateUserIds(ev);
  const toUsers = await UserModel.find({ _id: { $in: to } }).select('_id').lean<any[]>();
  const fromIds = (ev.transferred_from ?? []).filter((id) => !isAnonymousRcId(id));
  if (!toUsers.length) {
    // The new owner is not a REPWISE account: the old owner simply loses the subscription.
    await StoreSubscriptionModel.deleteMany({ userId: { $in: fromIds } });
    for (const id of fromIds) await recomputeUserEntitlement(id, now);
    return 'unknown_user';
  }
  const newOwner = String(toUsers[0]._id);
  for (const from of fromIds) {
    const rows = await StoreSubscriptionModel.find({ userId: from }).lean<any[]>();
    for (const r of rows) {
      const { _id, ...rest } = r;
      await StoreSubscriptionModel.updateOne({ _id: subId(newOwner, r.store, r.productId) }, { $set: { ...rest, userId: newOwner } }, { upsert: true });
      await StoreSubscriptionModel.deleteOne({ _id });
    }
    await recomputeUserEntitlement(from, now);
  }
  await recomputeUserEntitlement(newOwner, now);
  return 'applied';
}

// ---------------------------------------------------------------------------------------------------------------
// Asking RevenueCat for the truth
// ---------------------------------------------------------------------------------------------------------------

type Fetch = typeof fetch;
const when = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v) : undefined);

/**
 * Fetches the person's subscriptions from RevenueCat and stores them. Returns false when no secret key is set
 * (the app can then only report what the webhook already told us).
 */
export async function syncFromRevenueCat(userId: string, fetchImpl: Fetch = fetch, now = new Date()): Promise<boolean> {
  const key = config.revenueCatSecretKey;
  if (!key || !/^[\w-]{1,80}$/.test(userId)) return false;
  const res = await fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error('RevenueCat lookup failed', res.status);
    throw new Error('Could not confirm your subscription right now.');
  }
  const body: any = await res.json().catch(() => ({}));
  const subscriptions = body?.subscriber?.subscriptions ?? {};
  // REPWISE sells one entitlement (Pro), so every App Store and Play subscription on the account is a Pro subscription.
  for (const [productId, s] of Object.entries<any>(subscriptions)) {
    const store = storeOf(s?.store);
    if (!store) continue; // web (Stripe) and promotional purchases are not store subscriptions
    const period = String(s.period_type ?? 'normal').toLowerCase();
    const update: Record<string, unknown> = {
      store,
      userId,
      productId,
      interval: intervalOfProduct(productId) ?? null,
      periodType: period === 'trial' ? 'trial' : period === 'intro' ? 'intro' : 'normal',
      purchasedAt: when(s.purchase_date) ?? null,
      expiresAt: when(s.expires_date) ?? null,
      graceUntil: when(s.grace_period_expires_date) ?? null,
      willRenew: !s.unsubscribe_detected_at && !s.billing_issues_detected_at,
      billingIssueAt: when(s.billing_issues_detected_at) ?? null,
      paused: Boolean(s.auto_resume_date),
      environment: s.is_sandbox ? 'sandbox' : 'production',
      lastEventAtMs: now.getTime(),
      lastEventType: 'SYNC',
      lastSyncedAt: now,
    };
    if (s.refunded_at) update.refundedAt = when(s.refunded_at) ?? now;
    await StoreSubscriptionModel.updateOne({ _id: subId(userId, store, productId) }, { $set: update }, { upsert: true });
  }
  await recomputeUserEntitlement(userId, now);
  return true;
}
