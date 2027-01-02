# REPWISE setup

Requires Node 22.18 or newer and a MongoDB database (Atlas or self-hosted).

```bash
npm install
cp .env.example .env      # then fill in MONGODB_URI (and ADMIN_PASSCODE)
npm run dev               # local development, http://localhost:3000
npm run build && npm start   # production
```

On first start the app creates its collections and indexes and seeds the exercise
library, program templates, Explore videos, studio examples and default pricing.
It never creates users, payments or engagement numbers.

## Required in production

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Database connection (server only) |
| `ADMIN_PASSCODE` | One of the three things needed for `/admin`: your REPWISE account, this passcode, and an authenticator app you set up the first time |
| `APP_URL` | Public URL, used in emailed links and payment redirects |

## Optional features

Each stays switched off, and says so, until configured. See `.env.example`.

| Feature | Variables |
| --- | --- |
| AI planner, coach and content studio | `GEMINI_API_KEY` |
| Password reset and email verification | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (Gmail app password works) or `RESEND_API_KEY`, `EMAIL_FROM` |
| Stripe checkout (USD) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, webhook `/api/webhooks/stripe` (events `checkout.session.completed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`) |
| Paystack checkout (NGN) | `PAYSTACK_SECRET_KEY`, webhook `/api/webhooks/paystack` |
| Google Sign-In | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, redirect `/api/auth/google/callback` |

Payments buy one month or one year of Pro. They do not renew automatically.

## Accounts from the old SQLite database

```bash
npm run migrate:sqlite -- .data/repwise.db
```

Copies real accounts with their plans, workouts, measurements and coach threads.
Old demo users are skipped, and migrated accounts start on the free plan.

## Backend layout

```
server.ts              starts the app: database, seed data, API routes, frontend
src/server/
  models/              one Mongoose schema per collection
  routes/              URL paths and which guards apply to each
  controllers/         what each request does
  middleware/          sign-in guards, rate limits, error handling
  services/            payments, email, Google sign-in
  utils/               input validation and request helpers
```

A request goes: route → middleware → controller → model.
