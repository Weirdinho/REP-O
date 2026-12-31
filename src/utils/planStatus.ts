import type { Entitlement } from '../types/billing.ts';

export interface PlanStatus { label: string; tone: 'accent' | 'muted' | 'danger'; line: string | null }

/** The current subscription in words, the same on web and phone. `until` is the already formatted end date. */
export function planStatus(e: Entitlement | null, until: string | null): PlanStatus {
  if (!e || !e.active) {
    if (e?.status === 'refunded') return { label: 'Refunded', tone: 'muted', line: 'Your purchase was refunded, so Pro access ended.' };
    if (e?.status === 'expired') return { label: 'Expired', tone: 'muted', line: until ? `Your Pro access ended on ${until}.` : 'Your Pro access has ended.' };
    return { label: 'Free', tone: 'muted', line: null };
  }
  switch (e.status) {
    case 'trial': return { label: 'Free trial', tone: 'accent', line: until ? `Trial ends ${until}${e.willRenew ? ' and then renews' : ''}.` : null };
    case 'cancelled': return { label: 'Ends soon', tone: 'danger', line: until ? `Renewal is off. You keep Pro until ${until}.` : null };
    case 'billing_issue': return { label: 'Payment problem', tone: 'danger', line: 'The store could not charge your payment method. Update it in your store account to keep Pro.' };
    case 'grace': return { label: 'Payment problem', tone: 'danger', line: 'Your payment did not go through. Pro stays on briefly while the store retries.' };
    default: return { label: 'Active', tone: 'accent', line: until ? `${e.willRenew ? 'Renews' : 'Access until'} ${until}.` : 'Pro is on for your account.' };
  }
}

export const BILLED_THROUGH: Record<string, string> = { app_store: 'Apple App Store', play_store: 'Google Play', web: 'REPWISE website', trial: 'Built-in trial', granted: 'Granted by REPWISE', none: '' };

/** Naira for people in Nigeria, dollars elsewhere. Only a starting point: the plans page has a switch. */
export function homeCurrency(): 'USD' | 'NGN' {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Lagos' ? 'NGN' : 'USD';
  } catch {
    return 'USD';
  }
}
