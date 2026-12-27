import type { PricingConfig } from '../types/repwise';

/**
 * Single fallback price list shared by the server seed, the web app and the mobile app.
 * The authoritative prices live in the database (`pricing_config`, edited in the admin portal)
 * and are served by /api/public/config; clients only show this until that response arrives.
 */
export const DEFAULT_PRICING: PricingConfig = {
  usdMonthly: 14,
  usdYearly: 108,
  ngnMonthly: 9500,
  ngnYearly: 78000,
  trialDays: 7,
};
