# REPWISE

A fitness platform: public website, authenticated web app, and a native iOS/Android app (Expo) that all use the same Express + MongoDB backend.

- **Train**: 237-exercise library with animated Front/Side stick-figure demos and muscle highlighting, workout plans (including supersets), active-workout tracking (rest timer, set types, previous performance, PRs), history and a training calendar.
- **Understand**: weekly/monthly summaries, consistency vs your weekly target, body-weight and goal tracking, and (Pro) muscle-group balance, per-exercise strength progression and a monthly report. Everything is computed from the member's own logs.
- **Coach**: an AI coach (Gemini) that knows the member's profile, equipment, recent training, consistency and body-weight goal, and recommends exercises from the real library.
- **Eat**: calorie/macro/water tracking with Nigerian and international foods, goals from Mifflin-St Jeor and trends (free); barcode scanning, saved meals, copy day and pantry matching (Pro).
- **Learn**: supplement and performance-drug education with references.

## Free vs Pro (enforced on the server)

| | Free | Pro |
|---|---|---|
| Workout logging, rest timer, PRs, history, calendar | Unlimited | Unlimited |
| Exercise library, filters, alternatives, animated demos | Full | Full |
| Saved workout plans | 3 | Unlimited |
| Analytics: weekly/monthly summary, consistency, body weight and goal | Yes | Yes |
| Analytics: muscle balance, exercise progression, monthly report | - | Yes |
| AI coach | General coaching grounded in training data | + nutrition-aware coaching |
| Basic food, calorie, macro and water tracking (goals, search, custom foods, log, summary, water) | Yes | Yes |
| Circuit workouts (builder, rounds, rests, active mode, templates = saved plans) | Yes (counts toward the saved-plan limit) | Unlimited |
| Cardio: 12 activities, timer/GPS/manual logging, history, summary, goals | Yes | Yes |
| Cardio analytics (trends, pace/speed progression) | - | Yes |
| Barcode scanning flow (saves scans), scan history/frequent | - | Yes |
| Saved meals / templates, copy yesterday or day | - | Yes |
| Meal ideas: browse, search, favourites, preferences, fitted to remaining calories/macros, logging a meal | Yes (3 ideas at a time) | Yes (up to 8 at a time) |
| Meal ideas matched to your pantry | - | Yes |
| Notification centre, preferences, deep links | Yes | Yes |
| Badges, official challenges, joining by code, leaderboard (opt-in) | Yes | Yes |
| Creating custom/private challenges | - | Yes |
| Next-session weight/rep recommendations | Yes | Yes |
| Stalled-lift, deload, substitution advice, AI explanation, weekly hard sets | - | Yes |
| Readiness check-in + guidance | Yes | Yes |
| Per-muscle recovery breakdown + history | - | Yes |
| Training volume body map: week/month overview per muscle | Yes | Yes |
| Body map custom date ranges and per-muscle detail (trend, top exercises, sessions, frequency) | - | Yes |

**Adaptive training.** Next-session targets use double progression and are computed by pure, tested code (`src/utils/progressionEngine.ts`): build reps inside the rep range (default 8-12; heavy compound barbell lifts 5-8) at one weight, and add one equipment step (barbell/machine/cable 2.5 kg, dumbbell 2 kg; bodyweight = reps only) only when every working set reached the top of the range at RPE 9 or lower (or RIR 1+, or no RPE logged). Missing the bottom of the range once repeats the weight, twice in a row reduces about 7.5%, a gap of 14+ days restarts at about 95% (90% after 28 days), and the weight is never raised just because time passed. A lift is "stalled" after 3 sessions with no new best; a deload is only suggested when the log shows high effort (RPE 9+) on those sessions, or 6+ weeks of continuous loading with a falling estimated 1RM, and the reason lists the numbers. Weekly hard sets count logged sets (RPE 7+ or RIR 3 or less; sets with no RPE/RIR are counted and flagged) at 1 per primary and 0.5 per secondary muscle group; this is a set count, not a measure of muscle activation. Readiness (`src/utils/recoveryEngine.ts`) only uses logged training plus an optional self-reported check-in (soreness 0-3 per muscle group, fatigue 1-5, sleep hours); it is guidance, not a measurement of recovery or medical advice. The optional Pro AI explanation only rephrases the engine's output (numbers cannot change) and falls back to the deterministic reasons. API: `docs/feature-api.md` section 7.

**Training volume body map.** `src/utils/muscleVolume.ts` (pure, unit-tested) turns logged workouts into per-muscle volume over the last 7 or 30 days (Pro: any range up to 366 days). Every completed set counts once (warm-up sets, unfinished sets and timed sets with no reps or weight are left out; normal, drop, failure and rest-pause sets all count, with or without RPE) and adds 1 effective set to each primary muscle, 0.5 to each secondary and 0.2 to each stabiliser (`DEFAULT_CONTRIBUTION_WEIGHTS`, shown in the response). Colour intensity is each muscle relative to the user's own busiest muscle in the period; nothing is compared with an "ideal", and it is a count of logged sets, not measured muscle activation. Exercises without curated fine-muscle data fall back to a coarser derived mapping and are flagged. Always computed live from the member's sessions (no cache). API: `docs/feature-api.md` section 8.

Entitlements are checked in the API (`requirePro` in `src/server/middleware/auth.ts`; `req.authUser.planTier` is downgraded when a Pro period expires). The clients only mirror those decisions.

## Quick start

Requirements: Node >= 22.18, a MongoDB database (Atlas free tier is fine).

```bash
npm install
cp .env.example .env      # fill in at least MONGODB_URI, JWT_SECRET, ADMIN_PASSCODE
npm run dev               # API + web app on http://localhost:3000
```

`.env` is git-ignored: never commit it or paste real values anywhere public. Every variable is documented inside `.env.example`, grouped as REQUIRED / RECOMMENDED / OPTIONAL. In short:

| Variable | Needed for |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Database (required) |
| `JWT_SECRET`, `ADMIN_PASSCODE`, `ADMIN_EMAILS` | Sessions and the admin studio (required in production) |
| `APP_URL` | Absolute links in emails and payment redirects |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | AI coach and AI plans (optional; the app works without it and says so) |
| `SMTP_*` or `RESEND_API_KEY`, `EMAIL_FROM` | Verification and password-reset emails (optional) |
| `PAYSTACK_SECRET_KEY` | NGN payments (optional) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | USD payments and webhook verification (optional) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in (optional) |
| `PORT` | Change if 3000 is busy |

More detail: `SETUP.md` (production, Render, legacy data) and `mobile/README.md` (building the apps).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start API + Vite web app |
| `npm run build` / `npm start` | Production web build / start the server |
| `npm run lint` | Typecheck (`tsc --noEmit`) |
| `npm test` | Unit tests (maths, insights, filters, alternatives, exercise-library integrity, legal text, account-data registry). Set `TEST_MONGODB_URI` (database name must contain `test`) to also run the export/deletion integration tests |
| `BASE=http://127.0.0.1:3055 node scripts/e2e-account.mjs` | Export and deletion checks against a running server on a throwaway database |
| `NODE_PATH=$(npm root -g) npx tsx scripts/render-library.ts <module> <outDir> [id]` | Render exercise poses to PNG for visual QA (needs Playwright) |

## How it fits together

```
server.ts                 Express app, security headers, compression, routes
src/server/               controllers, routes, Mongoose models, middleware, seed + migrations
src/data/                 base exercises, library/ (authored by region), rig/ (3D pose rig), foods, education
src/utils/                shared pure logic (insights, nutrition maths, filters, alternatives, anatomy)
src/pages, src/components web app and marketing site (React 19 + Vite + Tailwind 4)
mobile/                   Expo app; imports shared code from ../src via the @shared alias
```

- **Exercise library**: each exercise is a structured record (muscles, equipment, category, instructions, safety, variations, Front/Side poses). Poses come from a small 3D rig (`src/data/rig/rig.ts`): one skeleton is projected to both views so they always agree. Add exercises under `src/data/library/<region>.ts`; `src/data/library/library.test.ts` checks ids, names, related links, completeness and that every pose stays on the stage.
- **Seeding and migrations**: `src/server/seed.ts` runs each seed block once per database (`seeded:<name>` keys in the `settings` collection). Library additions are matched by exercise name, so administrator-created exercises, user workouts and saved routines are never overwritten.
- **Analytics**: `src/utils/insights.ts` is pure and unit-tested; `/api/progress/insights` returns the basic block to everyone and the advanced block only for Pro.

### Main API routes (all under `/api`)

`auth/*` sign-up, sign-in, Google, verification, reset - `exercises` - `plans` - `workouts` (sets support `type` normal/warmup/drop/failure/restpause, `rpe`, `rir`, `tempo`, `actualRestSec`; exercises support `supersetGroup`; `workouts/previous`) - `training/recommendations*` and `recovery/*` (adaptive training) - `progress`, `progress/insights`, `progress/exercise/:id` (Pro), `progress/measurement` - `ai/*` coach and plan generation (rate limited) - `nutrition/*` (free: goals, foods, custom foods, log, summary, water; Pro: `log/copy`, `meals*`, `scans*`) - `food/barcode/:code` (lookup, cached) - `meals/*` (recommendations, catalogue, favourites, preferences, log) - `cardio/*` (sessions, summary, goals, analytics [Pro]) - `notifications/*` (list, unread-count, read, preferences, `stream` SSE) - `challenges/*`, `badges`, `leaderboard/*` - `subscriptions/*` and payment webhooks - `admin/*` (passcode + role) - `public/config` (pricing and real catalogue sizes).

### Privacy, export and deletion

`GET /api/account/export` (JSON, or CSV per dataset), `GET /api/account/delete/info`, `POST /api/account/delete/code`, `POST /api/account/delete`, public `GET /api/account/contact`. Policy pages live at `/privacy` and `/terms` (text in `src/data/legal.ts`, shared with the native app; **needs legal review**). How deletion and retention work: `docs/DATA_RETENTION.md`. Environment: `SUPPORT_EMAIL`, `PAYMENT_RETENTION_YEARS`.

## Database changes in this release (all backward compatible)

- New collection `accountdeletions` (deletion bookkeeping; completed records hold no user id and expire after 180 days). `Payment` gained optional `anonymisedAt` and `retainUntil`. `ActionToken.type` accepts `delete`.
- `Exercise`: new optional `category`, `aliases`, `muscles`, `sidePoses`; 214 exercises added by migration `exercise-library-v1`.
- `WorkoutSession` sets: optional `type`, `rpe`; exercises: optional `supersetGroup`. `WorkoutPlan` exercises: optional `supersetGroup`.
- `User.profile.targetWeightKg` (optional).
- New collection `waterlogs` (`userId`+`date` unique index).
- New collections: `cardiosessions`, `cardiogoals`, `productcaches` (shared cache of lookups), `scannedproducts` (per user), `mealpreferences`, `mealfavorites`, `mealshowns` (rotation memory), `notifications`, `notificationprefs`, `challenges`, `challengeparticipants`, `userbadges`, `leaderboardprofiles`, `friends` (see `src/server/models` for indexes; dedupe via unique keys such as `userId+externalId` and notification `dedupeKey`).
- `WorkoutPlan`/`WorkoutSession`: optional `kind` (`strength` default or `circuit`) and `circuit` config; logged sets may carry `round`, `durationSec`, `distanceM`. Existing documents keep working unchanged.
- Nutrition collections from the earlier release (`foodentries`, `customfoods`, `savedmeals`, `nutritiongoals`).

## Payments and app-store billing

Paystack (NGN) and Stripe (USD) create one-period Pro passes that the server verifies (webhook + verify endpoint) before changing `planTier`. **Store rules**: Apple and Google require in-app purchase for digital subscriptions sold inside an iOS/Android app (reader-style exceptions are narrow). The mobile app currently sends users to web checkout; before publishing to the stores either adopt Apple/Google billing (for example via RevenueCat, which has a free tier then a revenue share) or confirm that the screens that sell Pro comply with each store's current policy. This is a business/policy decision that is not implemented here.

## Third-party services and costs

| Service | Purpose | Cost / limits |
|---|---|---|
| MongoDB Atlas | Database | Free shared tier (M0) is enough to start |
| Google Gemini API | AI coach and plans | Free tier with rate limits; paid beyond it. Per-user hourly limits are applied in `src/server/routes/ai.ts` |
| Resend or any SMTP | Transactional email | Resend has a small free tier; Gmail/other SMTP also works |
| Paystack / Stripe | Payments | Per-transaction fees, no monthly fee |
| Open Food Facts | Barcode product data | Free, no key. Data is ODbL: attribute it (done in the product sheet), cache lookups (done), set `OPENFOODFACTS_URL` only to override the host. Coverage of African products is patchy: the app asks for manual entry when data is missing |
| Expo EAS | Building the mobile apps | Free tier with queue limits; Apple Developer Program is $99/year, Google Play $25 once |

Food data: a curated catalogue (212 foods, 91 Nigerian), custom foods, and Open Food Facts for barcodes. Meal ideas come from a built-in catalogue of 68 meals (46 Nigerian/West African) whose macros are computed from the food catalogue and shown as estimates.

### Notifications, permissions and limitations

- Notifications are in-app: the web receives them live over Server-Sent Events, the mobile app refreshes every 60 s while open. There is **no** remote or background push yet (would need `expo-notifications` plus APNs/FCM credentials). Reminders are generated lazily when the app is opened.
- Camera (barcode scan) and location (cardio GPS, foreground only, only distance/elevation are stored, no route) permissions are requested only when the person taps the feature, with a manual alternative.
- Cardio calories are MET-based estimates; manual cardio entries are labelled unverified and do not count toward challenges or leaderboards. No heart-rate or step data is collected, so there are no step challenges.
- Leaderboards rank consistency points only (qualifying workouts, active days, streak), never weight lifted or calories, and are opt-in.
- Meal catalogue allergen/diet tags are derived from ingredients: always check labels.

## Security notes

JWT sessions (httpOnly cookie or Bearer token), CSRF header requirement for mutations, per-route rate limits, server-side entitlement checks, user-scoped queries on every collection, admin routes behind role + passcode, no secrets in the client bundle. If a secret was ever pasted into chat or committed, rotate it.

## Analytics and monitoring
Optional and off by default. See [docs/ANALYTICS.md](docs/ANALYTICS.md) (PostHog events, consent, metric definitions) and [docs/MONITORING.md](docs/MONITORING.md) (Sentry, scrubbing, environment variables).
