# Security and production-readiness report

> A full audit followed in January 2027: **[SECURITY_AUDIT_2027-01.md](SECURITY_AUDIT_2027-01.md)**. Where the two differ, that one is right. The rows below were brought up to date.

Date: 28 Dec 2026. Scope: the repository code and CI. Not covered: the live Render service, the MongoDB Atlas project settings, store accounts and a penetration test. "Fixed" means changed in code and covered by an automated check where noted. Nothing here was verified against production.

## Reviewed and found sound (no change)
| Area | What the code does |
| --- | --- |
| Passwords | scrypt (N=2^15, r=8, p=3) with a per-user salt, off the main thread, constant-time comparison (`server/utils/password.ts`); 8+ characters with letters and numbers, not a well-known password or the person's name (`utils/password.ts`) |
| Sessions | HMAC-SHA256 signed tokens, 7-day expiry, `tokenVersion` revokes all sessions on password change, signing out revokes the one session; `__Host-` cookie (HttpOnly, Secure, SameSite=Lax) or Bearer for the native app |
| Cross-site writes | `verifyMutationOrigin` rejects browser writes from another origin; webhooks excluded and signature-checked |
| Injection | Controllers coerce input with `text()`/typed helpers before it reaches a query, so operator objects such as `{ "$ne": "" }` do not reach MongoDB; Mongoose casts the rest |
| Image upload | Food photos are taken apart and rebuilt without hidden data (`utils/cleanImage.ts`), limited to 2 MB and to signed-in people, not stored |
| Authorisation | Admin routes sit behind `requireAdmin` (account with the role, passcode, authenticator code; `services/adminAccess.ts`); user routes use `requireUser` and always filter by the signed-in user's id |
| CORS | No CORS middleware is installed, so browsers cannot read API responses cross-origin. The native app uses Bearer tokens, which CORS does not apply to |
| Payments | Pro is granted only after the server verifies the provider's response; the grant is idempotent when the webhook and the browser redirect race |

## Found and fixed in this phase
| # | Finding | Severity | Fix | Check |
| --- | --- | --- | --- | --- |
| 1 | No Content-Security-Policy, clickjacking header, HSTS or Permissions-Policy | Medium | `middleware/securityHeaders.ts`: enforcing CSP (scripts from this origin only, no framing, no plugins), `X-Frame-Options: DENY`, HSTS over HTTPS in production, camera and location limited to this site. `CSP_MODE=report-only` or `off` is an emergency switch. The one inline script was moved out of `index.html` | 3 unit tests; headers checked on a booted production server; a headless browser loaded the landing page, legal pages and the signed-in onboarding with zero policy violations; CI now asserts the headers |
| 2 | Rate limits lived in process memory: reset on restart, not shared across instances | Medium | `middleware/rateLimit.ts` now counts in MongoDB (atomic upsert, TTL index). If the database is unreachable it falls back to memory rather than blocking everyone | Unit test for the fallback; integration test shows counters are shared and expire |
| 3 | No error visibility in production | High | Sentry for the server (`monitoring.ts`), web (`monitoring.ts`, separate chunk) and native (`lib/monitoring.ts`). Off unless a DSN is set. Only unexpected errors (5xx, crashes) are sent. Release and environment are attached | See privacy below |
| 4 | Events could carry private data | High | Shared scrubber (`utils/sentryScrub.ts`): no cookies, auth headers, request bodies, query strings, typed text, health values or emails; only the opaque user id; JWTs, bearer tokens and keys are masked in messages | 4 unit tests with seeded secrets confirm nothing leaks |
| 5 | A crash in any web screen left a blank page | Medium | `ErrorBoundary` shows a reload message and reports the error | Type-checked; not exercised by an automated browser crash test |
| 6 | Only one health endpoint that did not test the database | Low | `/healthz` (liveness, no database) and `/api/health` (pings the database, returns the release id) | Checked on a booted server |
| 7 | Deploys dropped in-flight requests | Low | Graceful shutdown on SIGTERM/SIGINT; unhandled rejections and uncaught exceptions are logged and reported | Not exercised in an automated test |
| 8 | Several per-user list queries had no bound | Low | Added limits (custom foods 500, saved meals 200, day entries 500, friends 300, meal favourites 500) | Existing integration tests pass |
| 9 | CI ran one API check and no dependency audit | Low | CI now runs four API suites on two fresh databases, asserts the security headers, and runs `npm audit --omit=dev` (reported, not blocking) | See CI |

## Outstanding
| Item | Severity | Recommendation |
| --- | --- | --- |
| Secrets pasted into earlier chats may not have been rotated | High if not | Rotate the database password, Resend key and AI key; confirm |
| JWT secret falls back to a random value stored in MongoDB if `JWT_SECRET` is unset | Low | Set `JWT_SECRET` on Render so a database read does not reveal it |
| No two-factor option for members (administrators have one) | Low | Add later if wanted |
| Sentry performance tracing is not automatic on the server (it starts with plain `node server.ts`) | Low | Error reporting works; add tracing only if needed using explicit spans |
| Native Sentry source-map upload and native crash symbolication need the Sentry Expo plugin, organisation and an auth token in the build | Low | Configure at the first store build; until then JavaScript errors are reported with readable names only in development builds |
| No dependency-update automation | Low | Turn on Dependabot alerts on GitHub; CI stops at known high-severity weaknesses |
| Real-device and load testing not done | Medium | See the production checklist in `docs/BACKUP_AND_RECOVERY.md` and the device runs planned for later phases |

## Privacy of monitoring
Events carry: route name, HTTP method, release, environment, device/OS type, a short stack trace and the opaque account id. They never carry: cookies, tokens, passwords, emails, names, meal/food text, workout notes, AI chat text, weights or other body data, request bodies or query strings. `SENTRY_DSN`, `VITE_SENTRY_DSN` and `EXPO_PUBLIC_SENTRY_DSN` are public ingest addresses by design, but are still kept out of the repository. Update the privacy policy to mention error reporting before enabling it.

## Environment variables added
`SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `SENTRY_TRACES_SAMPLE_RATE` (server); `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT`, `VITE_RELEASE` (web, build time); `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_SENTRY_ENVIRONMENT` (native, build time); `CSP_MODE`.
