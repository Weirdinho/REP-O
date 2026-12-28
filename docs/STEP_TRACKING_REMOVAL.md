# Step tracking removal

Step tracking (HealthKit / Health Connect sync, step goals, step challenges, step badges, step XP) has been removed from REPWISE on web, native and the backend.

## What was removed
- Native: `lib/steps`, `components/steps`, the Steps screen, the Home steps card, the Mobility "Steps and health data" block, the step cache clear on sign-out, the dependencies `@kingstinct/react-native-healthkit`, `react-native-health-connect`, `react-native-nitro-modules`, `expo-build-properties`, their `app.json` plugins and the Health Connect permission.
- Web: the steps block of the Mobility card, the privacy-policy paragraph about step data.
- Backend: `/api/steps/*`, step consent/goal/sync/summary services, the `StepDay` model, `stepsConsentAt`/`stepGoal` on `UserProgress`, step metrics/category/XP source in the schemas and engine, step challenge templates, step badges, step XP awards, step recommendations, step leaderboard contributions, the account-export/deletion entries for step days.
- Kept: mobility routines and sessions, all other challenges, badges, XP and levels, workouts, cardio, nutrition. The cardio `externalId` field stays as a reserved field for a future import feature.

## Existing data
Nothing is deleted automatically. Leftover documents are harmless: they are never displayed (challenges with an unknown metric are filtered out; unknown badge ids are skipped when XP is rebuilt). To remove them, run a dry run first:

    MONGODB_URI=... MONGODB_DB=... node scripts/remove-step-data.mjs
    MONGODB_URI=... MONGODB_DB=... node scripts/remove-step-data.mjs --apply

It removes the `stepdays` collection, the two step fields on `userprogresses`, step challenges and their participants, and earned step badges. XP already earned from steps is kept unless you add `--remove-xp` (that lowers affected users' XP). Take a database backup first.

## Mobile
Rebuild the dev client after pulling, since native modules were removed: `cd mobile && npm install && npx expo start -c`.
