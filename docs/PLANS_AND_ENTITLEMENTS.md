# Free and Pro

**One list.** `src/data/planFeatures.ts` holds every feature, what Free and Pro get, and why each difference is worth having. The subscription page, the explanation behind each locked feature, the public pricing section and the phone app all render it. Do not write plan claims anywhere else.

**Limits.** The server enforces `planLimits` (`src/server/services/entitlements.ts`: the defaults from the list, plus `RECOGNITION_DAILY_FREE` and `RECOGNITION_DAILY_PRO`) and sends the same object in `GET /api/public/config`, so a comparison cannot show a number the server does not apply. Prices come from the `pricing_config` setting.

**Gates.** `requirePro('feature_id')` on a route, or `throw proRequired('feature_id')` in a controller. Both answer 403 with `{ code: 'PRO_REQUIRED', upgradeRequired: true, feature, gate: 'feature_id' }`. Plan status is read from the account on every request, never from the client. Responses that are only smaller on Free list what is missing in `proLocked`.

**In the apps.** Web: `openPro('feature_id')` opens `ProSheet` over the current screen. Phone: `openPro` (`mobile/src/lib/pro.ts`) opens `/pro` as a modal; `gateOf(error)` reads the feature from a refused request. Call them from a tap only, never on load.

**Adding or changing a gate.** Add the row, use its id in the gate, and add a check to `scripts/e2e-entitlements.mjs`. `src/data/planFeatures.test.ts` fails if a server gate has no row, a row has no server check, or a difference has no reason.

**Checks.** `scripts/e2e-entitlements.mjs` signs in as a Free and a Pro member with the same history and verifies every difference against a running server. `scripts/ui/plans.mjs` checks the pages in a browser. Both run in CI.

**Worth knowing**
- The AI Coach has the same hourly limit on both plans. The daily limit that differs is for meal and label photos.
- Website payments are one payment for a month or a year and do not renew. App Store and Google Play subscriptions renew.
- No exercise is locked. Every lift, including all deadlift variations, can be viewed, planned, generated, logged and followed on Free. There is no per-exercise Pro flag any more; older databases are unlocked once at start-up (`exercises-free-for-everyone` in `seed.ts`).
- When Pro ends, nothing is deleted: saved plans above the limit stay usable and editable, new ones cannot be added.
- **Saved plans: Free keeps 5 (3 until January 2027), Pro has no limit.** Strength plans, circuits and the starter plan all count; editing does not. The number is `savedPlans` in `planFeatures.ts` and nowhere else. Plans are added only through `src/server/services/savedPlans.ts`, which handles one save per person at a time and counts again afterwards, so parallel requests cannot pass the limit. The words people read ("2/5 plans saved") are in `src/utils/planUsage.ts`. Pro is offered only when a save is refused. Checks: `savedPlans.integration.test.ts`, `scripts/e2e-plan-limit.mjs`, `scripts/ui/plan-limit.mjs`.
