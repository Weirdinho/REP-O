import mongoose from 'mongoose';
import { idField } from './shared.ts';

const paymentSchema = new mongoose.Schema(
  {
    _id: idField('pay'),
    userId: { type: String, ref: 'User', required: true, index: true },
    userName: { type: String, required: true },
    provider: { type: String, enum: ['stripe', 'paystack'], required: true },
    /** Provider transaction / checkout-session id. */
    reference: { type: String, unique: true, sparse: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['USD', 'NGN'], required: true },
    interval: { type: String, enum: ['monthly', 'yearly'], required: true },
    status: { type: String, enum: ['succeeded', 'pending', 'refunded'], default: 'pending' },
    planLabel: { type: String, required: true },
    /** Stripe payment intent, which refunds and disputes refer to. */
    providerRef: { type: String, index: true, sparse: true },
    /** How much access this payment added, and how much was taken back when it was refunded or disputed. */
    accessMs: { type: Number },
    takenMs: { type: Number },
    reversedAt: { type: Date },
    reversedFor: { type: String, enum: ['refund', 'dispute'] },
    /** Set when the account is deleted: the record stays for accounting but no longer identifies a person. */
    anonymisedAt: { type: Date },
    /** Earliest date the retained financial record may be removed (see docs/DATA_RETENTION.md). */
    retainUntil: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

export const PaymentModel = mongoose.model('Payment', paymentSchema);

/**
 * One App Store or Google Play subscription belonging to one person, kept in step with RevenueCat events.
 * The REPWISE backend, not the phone, decides what these rows mean (see utils/entitlement.ts).
 * `_id` is `${userId}:${store}:${productId}` so a repeated event updates the same row.
 */
const storeSubscriptionSchema = new mongoose.Schema(
  {
    _id: { type: String },
    userId: { type: String, ref: 'User', required: true, index: true },
    store: { type: String, enum: ['app_store', 'play_store'], required: true },
    productId: { type: String, required: true },
    interval: { type: String, enum: ['monthly', 'yearly'] },
    periodType: { type: String, enum: ['trial', 'intro', 'normal'], default: 'normal' },
    purchasedAt: Date,
    /** End of the period already paid for (or of the trial). Access runs to here, whatever else happens. */
    expiresAt: Date,
    /** Extra days the store keeps access on while it retries a failed charge. */
    graceUntil: Date,
    willRenew: { type: Boolean, default: true },
    billingIssueAt: Date,
    refundedAt: Date,
    paused: { type: Boolean, default: false },
    environment: { type: String, enum: ['production', 'sandbox'], default: 'production' },
    /** Time of the newest event applied; older events that arrive late are ignored. */
    lastEventAtMs: { type: Number, default: 0 },
    lastEventType: String,
    lastSyncedAt: Date,
  },
  { timestamps: true, versionKey: false },
);
storeSubscriptionSchema.index({ userId: 1, store: 1, productId: 1 });

export const StoreSubscriptionModel = mongoose.model('StoreSubscription', storeSubscriptionSchema);

/** Event ids already processed, so a webhook the provider sends twice changes nothing the second time. Expires after 60 days. */
const billingEventSchema = new mongoose.Schema(
  {
    _id: { type: String },
    type: String,
    receivedAt: { type: Date, default: Date.now, expires: 60 * 24 * 3600 },
  },
  { versionKey: false },
);
export const BillingEventModel = mongoose.model('BillingEvent', billingEventSchema);
