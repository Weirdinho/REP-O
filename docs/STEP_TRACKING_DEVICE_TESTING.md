# Step tracking: real-device test plan

Status: the code, permissions config, server rules and tests are done. **Nothing in this file has been run on a physical iPhone or Android phone yet.** Do not mark the feature verified until every box below is ticked on a real device.

## What was built
- iOS: `@kingstinct/react-native-healthkit` 16.2.0. Read-only, `HKQuantityTypeIdentifierStepCount` only. Daily totals come from `queryStatisticsCollectionForQuantity` (HealthKit's own aggregation, which resolves overlapping sources).
- Android: `react-native-health-connect` 5.2.0 (6.x needs React Native 0.89+). Permission `android.permission.health.READ_STEPS`. Daily totals come from `aggregateGroupByPeriod` (Health Connect's own aggregation, which resolves overlapping sources).
- Android `minSdkVersion` is raised to 26 (Android 8.0) via `expo-build-properties`, because Health Connect requires it.
- One interface, `src/lib/steps/types.ts`, for both platforms. Sync engine: `src/lib/steps/sync.ts`. Shared date/merge/summary logic (unit tested): `src/utils/stepSync.ts`.
- Server: `/api/steps` (status), `/summary`, `PUT /goal`, `POST /consent`, `POST /sync`. XP, badges and challenges read only verified platform days from the day of connecting.

## Build the development clients (Expo Go cannot load these modules)
```
cd mobile
npm ci
eas login
eas build --profile development --platform ios        # needs a paid Apple Developer account; EAS enables the HealthKit capability on the App ID
eas build --profile development --platform android
```
`eas.json` development profile points at `http://localhost:3000`. For a real phone set `EXPO_PUBLIC_API_URL` to a reachable HTTPS backend (for example the Render URL, or a tunnel to a local server) before building. Install the build, then `npx expo start --dev-client`.

Android test device: Android 14+ has Health Connect built in. Android 9 to 13 need the "Health Connect by Android" app from Google Play. An Android 14 emulator image with Google Play also works for the Android steps below. Put test steps in with the Health Connect app's "Add data" or another step source.

## Checklist (tick on a real device)
### iOS (iPhone with Apple Health)
- [ ] Steps card on Home shows "Connect Apple Health". Tapping opens Steps, the explanation is readable, and nothing is requested before the button is pressed.
- [ ] Connect: the system sheet lists **only Steps** (read). No write toggles, no other categories.
- [ ] Today's number matches Apple Health's Steps for today (Health app, Browse, Activity, Steps).
- [ ] With an iPhone and Apple Watch both counting, the total equals the Health app's total, not the sum of both. Compare the last 7 days.
- [ ] History: the weekly chart and 30-day average match Health for the last 30 days.
- [ ] Deny access in the prompt, then reconnect: Settings, Health, Data Access, REPWISE, allow Steps. The Steps screen shows the "No steps found yet" hint when denied, and real data after allowing. (Apple does not reveal read denial, so the app cannot show a separate "denied" state. Confirm this behaviour is acceptable.)
- [ ] Revoke access in Settings after connecting: the next refresh shows zeros or no new data, nothing crashes.
- [ ] Optional hardening to evaluate: add 5,000 steps manually in Health and see whether they count. Decide whether to filter `HKWasUserEntered` samples (not done yet; a `notEqualTo` metadata predicate may exclude samples that lack the key, so test before enabling).

### Android (Health Connect)
- [ ] On a device without Health Connect (Android 9 to 13 with it uninstalled) the screen says it is not available and nothing crashes.
- [ ] With Health Connect installed but outdated, the "Update Health Connect" state appears.
- [ ] Connect: the Health Connect permission sheet lists only **Steps** (read). Tapping the privacy-policy link in that sheet opens REPWISE (rationale activity).
- [ ] Today and 7-day numbers match the Health Connect app's Steps.
- [ ] With two apps writing steps (for example Google Fit and a watch app), the total equals Health Connect's own total, not the sum.
- [ ] Denying the permission: Steps shows "Step access was not allowed", and server consent is rolled back (GET /api/steps shows `consent: false`).
- [ ] Revoking later in Health Connect: the card shows "Step access is turned off" with Reconnect.
- [ ] History beyond 30 days: Health Connect only exposes 30 days before the grant unless the history permission is requested. Confirm first sync shows 30 days. (The history permission is not requested; that is a deliberate choice to avoid extra permissions.)

### Both platforms
- [ ] Empty health data: connect on a phone with no step history. Ring shows 0, no crash, no invented numbers, "No steps found yet" hint.
- [ ] Time zones: change the phone's time zone, reopen REPWISE. Today's date rolls to the new local day, the last 30 days are re-read, and no day shows an impossible total.
- [ ] Daylight-saving day (set the phone date to a DST change day, or a zone that changes): both 23h and 25h days total correctly.
- [ ] Offline: enable airplane mode, open Steps. Cached numbers show instantly, the offline banner appears, today's value still refreshes from the platform. Turn the network back on and refresh: the data uploads (check `GET /api/steps`, `lastSyncedAt`).
- [ ] Duplicates and XP: reach 5,000+ steps. XP +10 appears once. Pull to refresh five times, force-close and reopen: no further XP. In the admin XP ledger the account has exactly one `steps` row for that date.
- [ ] Historical sync does not pay: connect on a phone with weeks of old steps. XP and badges do not jump for earlier days (only the connect day onward can earn).
- [ ] Step challenges: appear only after data exists. Join "5,000 steps" and "50,000 steps this week" and watch progress move with real walking.
- [ ] Disconnect: Turn off step syncing. Confirm the server data is gone (`GET /api/steps` shows `daysStored: 0`), the cache is cleared, and the Home card returns to the invitation.
- [ ] Sign out then sign in as another account: the second account never sees the first account's steps.

## Known limits and decisions
- The server cannot prove a number really came from a health platform; it checks consent, source label, date window and a 100,000/day cap. Steps are **not** used in friend challenges or leaderboards for this reason; they power personal challenges, badges and a small daily XP.
- Platform data can include steps another app or the person typed into Health or Health Connect. Mitigations are the per-day cap, once-per-day XP at a fixed 5,000 bar and no competitive use.
- Android store release needs the Google Play "Health apps" / Health Connect permissions declaration and a privacy policy URL. iOS release needs a privacy policy and HealthKit usage described in App Store review notes.
- Native compilation (Gradle, Xcode) was not possible in the authoring environment: only JavaScript bundling, TypeScript, and `expo prebuild` config generation were checked. If the Android build fails against React Native 0.88, the fallback is `react-native-health-connect` 5.x patch level or a `patch-package` fix; report the Gradle error.
