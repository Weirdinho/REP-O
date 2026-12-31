# Core experience (Phase 1 of the product upgrade)

**Today / Home.** `GET /api/today` (services/today.ts) decides what to do and now also returns the week (minutes per day from logged workouts, cardio and mobility), streak, weeks on target, upcoming plans, records from the last 30 days, one coach insight, water and the person's layout. Pure logic: `utils/todayEngine.ts`, `utils/todayFacts.ts`. A first log is a baseline, not a record. The coach insight only repeats the progression engine; a stall is only revealed on Pro, as elsewhere. No steps: step tracking was removed on request.

**Customising Home.** `PUT /api/today/layout {order, hidden}` stores `User.dashboard`; `utils/dashboard.ts` lists the widgets and cleans saved layouts, so adding a widget later needs no migration.

**Logging.** New set type `backoff` (counts for volume and records, not as a progression baseline). Per-exercise `note` (300 characters), shown next time through `GET /api/workouts/previous`. The current set is highlighted with quick -/+ weight and reps.

**Rest.** Starts when a set is ticked (after the last exercise of a superset round). Can be paused alone, changed by 15 s, or skipped. Length per exercise is remembered with `PUT /api/exercises/:id/rest {restSec: 10-900 | null}`. When it ends: web plays a chime, vibrates, and notifies if the tab is hidden and allowed; native vibrates, or sends a local notification when the app is not open. Android can deliver that a little late because the exact-alarm permission is not requested.

**Finish screen.** `GET /api/workouts/:id/summary` (`utils/workoutSummary.ts`): each exercise against last time, muscles trained (primary 1, secondary 0.5, stabiliser 0.2), the previous run of the same workout, and consistency. The apps run the same function locally for a workout still waiting to sync.

**Compatibility.** Every database field is optional and every response change is additive; drafts saved by earlier versions still open. No migration.

**Checks.** `src/utils/phase1.test.ts`, `scripts/e2e-phase1.mjs` (in CI), `scripts/ui/phase1.mjs` (browser). Native was exercised by rendering it with react-native-web, not on a device.
