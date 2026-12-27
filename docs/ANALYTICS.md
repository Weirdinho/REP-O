# Analytics (PostHog)

One tracking layer serves the website, the native app and the server: `src/utils/telemetry/`.
Components never call PostHog. Web uses `track()` from `utils/telemetry/web.ts`, native uses `lib/telemetry.ts`,
and most events are produced centrally from API calls in `utils/telemetry/apiEvents.ts`.

**Everything is off until `POSTHOG_KEY` is set**, and client events are sent only after the person agrees
(banner on the website, sheet in the app, toggle in Profile). No autocapture, no session replay, no cookies, no person profiles,
no IP geolocation (`$geoip_disable`). We send with `fetch` to PostHog's `/batch/` endpoint, so there is no PostHog SDK to keep in step on three platforms.

## Configuration (names only)
| Variable | Purpose |
| --- | --- |
| `POSTHOG_KEY` | Project API key (`phc_...`). Use a different PostHog project for production and for staging/dev. |
| `POSTHOG_HOST` | `https://us.i.posthog.com` (default) or `https://eu.i.posthog.com`. |
| `APP_ENV` | `development`, `staging` or `production`. Sent as the `environment` property; filter dashboards on it. |

The key is delivered to the clients by `GET /api/public/config` (`telemetry` block). It is a write-only public identifier by PostHog's design.

## Naming convention
`<object>_<past-tense verb>` in snake_case: `workout_completed`, not `WorkoutComplete` or "Workout Completed". Properties are snake_case.
One event per meaningful step, never per click. An event may only carry the properties declared in `events.ts`; `sanitizeProps` drops everything else
(strings must be short and plain, so sentences and emails cannot get through). A unit test fails if a property name looks like health data or free text.

## Event catalogue
The authoritative list is `src/utils/telemetry/events.ts` (with descriptions). Summary:

| Event | Sent from | Properties |
| --- | --- | --- |
| `session_started` | client, at most once per 12 h | `plan_tier` |
| `registration_completed` | client (email sign-up) | `method` |
| `onboarding_completed` | client | `goal`, `experience`, `days_per_week` |
| `workout_plan_created` | client | `kind`, `exercise_count` |
| `workout_started` | client | `kind`, `exercise_count` |
| `workout_completed` | client (after the server saved it) | `kind`, `duration_min`, `total_sets`, `exercise_count`, `new_pr_count` |
| `workout_abandoned` | client (discard) | `kind`, `elapsed_min`, `sets_logged` |
| `exercise_viewed` | client | `exercise_id`, `muscle_group` |
| `ai_coach_message_sent` | client (no message content) | `plan_tier` |
| `nutrition_entry_created` | client (no food details) | `meal`, `via` |
| `progress_viewed` | client | `section` |
| `subscription_page_viewed` | client | `plan_tier` |
| `subscription_checkout_started` | client | `interval`, `currency` |
| `subscription_payment_completed` | **server** | `interval`, `currency`, `provider` |
| `subscription_cancelled` | **server** | `interval` |
| `subscription_expired` | **server** | `interval` |
| `notification_permission_responded` | defined for Phase 3 (not sent yet) | `result`, `surface` |
| `$exception` | client, uncaught window errors and unhandled promise rejections (max 10 per page load; consent-gated; PostHog Error tracking) | `$exception_type` (error class only), `$exception_message` (fixed text), `exception_source`. No stack, message or URL. |

Server events are sent only for people whose account has `analyticsConsent = true` (stored by `POST /api/account/consent` whenever the person changes the toggle).

Known limits: Google sign-up does not emit `registration_completed` (it returns through a redirect); web "workout_abandoned" covers the strength workout screen, not circuits; people who never opened the app after consent cannot be counted.

## Metric definitions (compute in PostHog; nothing is measured until real users opt in)
- **DAU / WAU / MAU**: unique people with `session_started` per day/week/month.
- **Retention D1 / D7 / D30**: of people whose first `session_started` was day 0, the share with a `session_started` exactly N days later (PostHog Retention insight).
- **Onboarding completion**: `onboarding_completed` ÷ `registration_completed` (same cohort).
- **First-workout activation**: share of registrants with a `workout_started` (or `workout_plan_created`) within 7 days; "first" means each person's earliest occurrence.
- **Workout completion rate**: `workout_completed` ÷ `workout_started`.
- **Workouts per active user**: `workout_completed` per weekly `session_started` user.
- **AI Coach adoption**: people with `ai_coach_message_sent` ÷ active people.
- **Free-to-Pro conversion**: funnel `subscription_page_viewed` → `subscription_checkout_started` → `subscription_payment_completed`.
- **Churn**: `subscription_cancelled` and `subscription_expired` ÷ paying people at the start of the period.

Analytics only covers people who agreed, so every rate describes that group, not all users.
