/**
 * Server-side configuration. Nothing in this file is ever bundled into the frontend.
 */
function env(name: string): string {
  const value = process.env[name]?.trim() ?? '';
  // Ignore the placeholder values shipped in .env.example
  return /^MY_[A-Z_]+$/.test(value) ? '' : value;
}

const mode = env('NODE_ENV'), script = process.env.npm_lifecycle_event;
/** True only for explicit local development. Gates conveniences such as on-screen reset codes. */
export const isDevelopment = mode === 'development' || (mode !== 'production' && script === 'dev');
const isTest = mode === 'test' || (!mode && (script === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)));
/** Everything else is production: a server somebody forgot to label must be the strict one, not the one with development shortcuts. */
export const isProduction = !isDevelopment && !isTest;

export function getMongoUri(): string {
  for (const name of ['MONGODB_URI', 'MONGODB_URL', 'MONGO_URI', 'DATABASE_URL']) {
    const value = env(name);
    if (/^mongodb(\+srv)?:\/\//.test(value)) return value;
  }
  return '';
}

export const config = {
  /** Optional: only if the Expo project enabled enhanced push security. */
  get expoAccessToken() {
    return env('EXPO_ACCESS_TOKEN');
  },
  get port() {
    return Number(process.env.PORT) || 3000;
  },
  get mongoDbName() {
    return env('MONGODB_DB');
  },
  get appUrl() {
    return env('APP_URL').replace(/\/+$/, '');
  },
  get jwtSecret() {
    return env('JWT_SECRET');
  },
  get adminPasscode() {
    return env('ADMIN_PASSCODE');
  },
  get allowAdminClaim() {
    return !isProduction || env('ALLOW_ADMIN_CLAIM') === 'true';
  },
  /** Emails (comma separated in ADMIN_EMAILS) whose accounts are shown the Admin Studio entry point. */
  get adminEmails(): string[] {
    return env('ADMIN_EMAILS')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  get stripeSecretKey() {
    return env('STRIPE_SECRET_KEY');
  },
  get stripeWebhookSecret() {
    return env('STRIPE_WEBHOOK_SECRET');
  },
  get paystackSecretKey() {
    return env('PAYSTACK_SECRET_KEY');
  },
  /** Shared secret RevenueCat sends in the Authorization header of every webhook. Without it, store events are refused. */
  get revenueCatWebhookSecret() {
    return env('REVENUECAT_WEBHOOK_SECRET');
  },
  /** Secret (server-side) REST key, used to ask RevenueCat for the truth about a person. Optional but recommended. */
  get revenueCatSecretKey() {
    return env('REVENUECAT_SECRET_API_KEY');
  },
  /** Name of the RevenueCat entitlement that means Pro. */
  get revenueCatEntitlementId() {
    return env('REVENUECAT_ENTITLEMENT_ID') || 'pro';
  },
  get resendApiKey() {
    return env('RESEND_API_KEY');
  },
  get emailFrom() {
    return env('EMAIL_FROM') || this.smtpUser;
  },
  get smtpHost() {
    return env('SMTP_HOST');
  },
  get smtpPort() {
    return Number(env('SMTP_PORT')) || 465;
  },
  get smtpUser() {
    return env('SMTP_USER');
  },
  get smtpPass() {
    return env('SMTP_PASS');
  },
  get googleClientId() {
    return env('GOOGLE_CLIENT_ID');
  },
  get googleClientSecret() {
    return env('GOOGLE_CLIENT_SECRET');
  },
};
