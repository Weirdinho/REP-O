/**
 * Server-side configuration. Nothing in this file is ever bundled into the frontend.
 */
function env(name: string): string {
  const value = process.env[name]?.trim() ?? '';
  // Ignore the placeholder values shipped in .env.example
  return /^MY_[A-Z_]+$/.test(value) ? '' : value;
}

// `npm start` does not set NODE_ENV, so the lifecycle name is treated as a production signal too.
export const isProduction = env('NODE_ENV') === 'production' || process.env.npm_lifecycle_event === 'start';

/** True only for explicit local development. Gates conveniences such as on-screen reset codes. */
export const isDevelopment =
  !isProduction && (env('NODE_ENV') === 'development' || process.env.npm_lifecycle_event === 'dev');

export function getMongoUri(): string {
  for (const name of ['MONGODB_URI', 'MONGODB_URL', 'MONGO_URI', 'DATABASE_URL']) {
    const value = env(name);
    if (/^mongodb(\+srv)?:\/\//.test(value)) return value;
  }
  return '';
}

/** Telemetry settings. Keys are public-by-design client identifiers; they are only served to apps through /api/public/config. */
export const telemetryConfig = {
  get posthogKey() {
    return env('POSTHOG_KEY');
  },
  get posthogHost() {
    return env('POSTHOG_HOST') || 'https://us.i.posthog.com';
  },
  /** Backend errors. */
  get sentryDsn() {
    return env('SENTRY_DSN');
  },
  /** Browser errors (a separate Sentry project is recommended). Empty = web error reporting is off. */
  get sentryWebDsn() {
    return env('SENTRY_WEB_DSN');
  },
  get sentryMobileDsn() {
    return env('SENTRY_MOBILE_DSN');
  },
  /** development / staging / production: keeps test traffic out of production dashboards. */
  get environment() {
    return env('APP_ENV') || (isProduction ? 'production' : 'development');
  },
  /** Release identifier so errors map to a deploy. Render sets RENDER_GIT_COMMIT automatically. */
  get release() {
    return (env('RELEASE') || env('RENDER_GIT_COMMIT') || env('SOURCE_VERSION') || '').slice(0, 40);
  },
};

export const config = {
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
