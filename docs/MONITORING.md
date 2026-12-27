# Error monitoring (Sentry)

Off until a DSN is set. Three separate Sentry projects are recommended so noise and access stay separate.

| Variable | Where it is used |
| --- | --- |
| `SENTRY_DSN` | API server (`src/server/monitoring.ts`). |
| `SENTRY_WEB_DSN` | Website, delivered through `/api/public/config`. |
| `SENTRY_MOBILE_DSN` | Native app, delivered through `/api/public/config`. |
| `APP_ENV` | Sentry environment (`development`, `staging`, `production`). |
| `RELEASE` / `RENDER_GIT_COMMIT` | Release id so an error maps to a deploy. |

A DSN identifies where to send reports; it cannot read anything. The web/mobile DSNs are therefore served to clients, but nothing else is.

## What is reported
- **Server**: unexpected 5xx errors, and handled faults through `reportIssue(area, err)`: `payment` (provider failures), `email` (verification, reset, deletion code), `notification`, `ai`, `server`. Expected user errors (4xx, wrong password, validation) are never reported. Identical issues are reported at most once a minute per process.
- **Website and app**: unhandled errors and crashes, only if the person agreed. Network failures and aborted requests are ignored.
- Workout save failures: the sync queue already retries and shows the person a status; permanent failures surface as server 5xx or `workout_sync` issues.

## Scrubbing
Every event passes `scrubSentryEvent` (`src/utils/telemetry/scrub.ts`) before it leaves: request bodies, headers, cookies and query strings are removed; keys such as password, token, authorization, cookie, code, email, card, weight, notes and message are redacted; bearer tokens, JWTs, email addresses and card-number-shaped digits are removed from text; the user is reduced to an opaque account id. Unit-tested in `telemetry.test.ts`.

## Mobile builds
`@sentry/react-native` is installed and its Expo plugin is in `app.json`. Readable native stack traces need source maps / debug symbols uploaded at build time,
which requires a Sentry auth token (`SENTRY_AUTH_TOKEN`, an EAS secret) plus `SENTRY_ORG` and `SENTRY_PROJECT`. That is not configured here. Without it crashes still arrive, with minified frames.
