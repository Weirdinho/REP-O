# Notifications: push, weekly email, check-ins

## What exists
| Channel | Who gets it | Rules |
| --- | --- | --- |
| In-app list | Everyone (web and app) | Always created, whatever happens to push or email. This is the fallback. |
| Push (native app) | People who allowed notifications and have the master switch on | Max **1 per local day and 3 per rolling 7 days** for everything except billing and security, which are exempt and never held. Held during quiet hours (default 22:00 to 07:00 local) and sent when they end, unless they went stale (read, or over 24 h old) or a cap now applies. |
| Weekly email | Only people who turned it on | Monday from 08:00 in their own time zone, covering the previous Mon to Sun. Only sent if they logged training that week. Requires a verified email, working email setup and `APP_URL`. Every email has an unsubscribe link and a `List-Unsubscribe` header. |
| Gentle check-ins ("winback" category) | People with a registered phone who have not logged training or opened the app | Stage 1 after 10 days, stage 2 after 30 days, nothing after 60 days, never before they have trained once. One per lapse. Daytime only (10:00 to 20:00 local). Plain, non-urgent wording (tested). Can be switched off like any category. |

Pushed categories: workout reminders, scheduled workouts, milestones, challenge invites/updates/completion, leaderboard, check-ins, billing, security.
In-app only (the person is looking at the app when these happen): workout saved, personal record, badge.

## How it works
- `notify()` creates the in-app notification, then `deliverPush()` decides (pure rules in `src/utils/pushPolicy.ts`) and records a `PushDelivery` row (sent, deferred, skipped with reason, failed). That row is also the history shown in notification settings and the source of the caps.
- One delivery row per notification (unique), and notifications are deduplicated by `dedupeKey`, so retries and multiple servers cannot send twice.
- `src/server/services/scheduler.ts` runs every 5 minutes inside the server: creates the day's reminders for people with a phone (so they arrive without opening the app), check-ins, deferred pushes, delivery receipts and the weekly email. All steps are idempotent. Set `SCHEDULER=off` to disable.
- Invalid tokens: a `DeviceNotRegistered` answer (immediate or in a receipt checked 15 minutes later) disables the token. A phone re-registers when the app opens. Signing out removes the phone from the account; signing in on the same phone moves the token to the new account.
- Deep links: each push carries the notification's link; tapping opens that screen (also when the tap launches the app).
- Permission is never requested at launch: from the switch in notification settings, or once on the summary after a finished workout ("Not now" is remembered).

## API
`POST /api/notifications/devices` {token, platform}, `DELETE /api/notifications/devices` {token}, `GET /api/notifications/push-status`, `GET|PUT /api/notifications/preferences` (adds `pushEnabled`, `quietHours`, `weeklyDigest`), public `GET|POST /api/notifications/unsubscribe?token=` (GET only shows a confirm button, so mail scanners cannot unsubscribe anyone).

## What you must set up for it to work on real phones
1. **EAS project**: run `eas init` in `mobile/` so `app.json` gets `extra.eas.projectId`. Without it the app reports "Push is not set up in this build".
2. **Android**: add Firebase Cloud Messaging credentials to the EAS project (`eas credentials`) and a `google-services.json`.
3. **iOS**: an Apple Developer account; EAS creates the push key when you build.
4. Build a development or production build; Expo Go and simulators cannot receive remote push.
5. **Email**: the existing SMTP/Resend settings plus `APP_URL` (needed for the unsubscribe link).
6. Optional `EXPO_ACCESS_TOKEN`, `SCHEDULER`.

## Limits worth knowing
- The scheduler runs inside the web process. Free hosting that sleeps the service stops reminders while it sleeps; a paid always-on instance, or a cron hitting a wake-up, is needed for reliable timing.
- Reminders are checked every 5 minutes for people with a registered phone, up to 500 people per pass. Beyond that, move the jobs to a separate worker.
- Web has no background push (browser notifications only while the tab is open).

## Weekly training review (Phase 4)

`weekly_review` category: from Monday to Wednesday of a new week, if the person logged at least one workout the week before, they get one in-app notification linking to the weekly review (`{tab:'progress', section:'weekly-review'}`; mobile opens `/training/weekly-review`). It is pushed under the normal caps and quiet hours and can be switched off like any other category.

## How the review and AI Coach context are built

* `GET /api/training/weekly-review?week=current|last|YYYY-MM-DD[&explain=true]` – rule-built from the person's own logs in their own time zone (`src/utils/weeklyReview.ts`). Free for everyone. Pro can add `explain=true` for AI wording; the wording may not contain a number that is not in the review.
* `PUT/GET /api/workouts/:id/feedback` – effort 1–5, up to 3 pain areas from a fixed list, optional 200-character private note. One per workout, owner only, exported and deleted with the account, expires with the workout.
* AI Coach context (`src/utils/coachContext.ts`): programme, per-exercise recent history, progression recommendations, readiness, cardio, feedback summary. Pro adds per-muscle hard sets, per-muscle load and the latest weekly review. Names are sanitised, the total is capped at 4,200 characters, and **notes and free-text profile limitations are never included**.
