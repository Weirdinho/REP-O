/** What the app shows about a person's Pro access. Computed by the backend only; clients never decide it. */
export type EntitlementSource = 'app_store' | 'play_store' | 'web' | 'trial' | 'granted' | 'none';

export type EntitlementStatus =
  | 'none' // never subscribed, or access has ended
  | 'trial' // free trial of a store subscription, or the built-in trial
  | 'intro' // introductory price period
  | 'active' // paid and renewing
  | 'cancelled' // renewal turned off; access continues until `until`
  | 'billing_issue' // the store could not charge; access continues for now
  | 'grace' // past the paid period but inside the store's grace period
  | 'expired'
  | 'refunded';

export interface Entitlement {
  /** True only when the backend says Pro access is on right now. */
  active: boolean;
  status: EntitlementStatus;
  source: EntitlementSource;
  /** ISO date access ends (absent for access with no end date, such as an administrator grant). */
  until?: string;
  willRenew: boolean;
  interval?: 'monthly' | 'yearly';
  /** For store subscriptions: where the person changes or cancels it. Never a REPWISE payment link. */
  manageUrl?: string;
  /** True when a test purchase (TestFlight, Play internal testing, store review). */
  sandbox?: boolean;
}

export interface StoreBillingInfo {
  /** The backend can receive store events, so purchases made in the apps are honoured. */
  enabled: boolean;
  entitlementId: string;
}
