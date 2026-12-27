# Feature API contract (circuits, cardio, barcode, meals, notifications, community)

All endpoints are under `/api`, JSON, cookie or `Authorization: Bearer` auth, and mutations need the
`X-Requested-With: REPWISE-App` header (the existing web `apiRequest` and mobile client already send it).
Errors: `{ error: string, ... }` with a 4xx/5xx status. Pro-only endpoints answer 403
`{ upgradeRequired: true, code: 'PRO_REQUIRED', feature }`. Shared types: `src/types/{repwise,cardio,meals,engagement,nutrition}.ts`.

## 1. Circuits (extends existing plans and workouts; FREE)
- `POST/PUT /plans` accept `kind: 'strength'|'circuit'` and, for circuits, `circuit: { rounds 1-20, restBetweenExercisesSec 0-300, restBetweenRoundsSec 0-600, intensity }`.
  Each planned exercise may carry `durationSec` (1-3600, timed station) or `distanceM` (1-50000) instead of reps (`reps` string stays required, use "30s" or "200m" for display).
  A circuit plan has 2-12 exercises. Circuit plans count toward the free limit of 3 saved plans (same as strength plans); they are the reusable circuit templates.
  "Programmes": a circuit plan is scheduled on days like any plan (`scheduledDays`).
- `POST /workouts` accepts `kind: 'circuit'` and `circuit: { plannedRounds, completedRounds, intensity }`. Each logged exercise has one set per round (`setNumber` = round, `round` set); sets may include `durationSec`, `distanceM`.
  Timed-only sets (reps 0) count as completed sets but add no volume.
- `GET /progress/insights` additionally returns `workoutMix`: `{ strength, circuit, superset, cardio }` session counts for the last 30 days (superset = strength sessions that used supersets).

## 2. Cardio
- `POST /cardio` (FREE) `{ activity, startedAt?(ISO, default now), durationSec 60..86400, distanceKm?, inclinePercent?, elevationGainM?, calories?, notes?, method: 'manual'|'timer'|'gps'|'device', pausedSec?, timezone? , externalId? }` -> `{ session, newBadges, summary }`.
  Server derives pace/speed, `date`, `verified` (method !== 'manual'), sources, and when calories are omitted it ESTIMATES them (MET x profile weight x hours, `caloriesSource:'estimated'`; entered ones are `'entered'`). Rejects distances that imply an impossible speed for the activity.
  GPS sessions send only the final distance and elevation gain (no route is stored).
- `GET /cardio?limit=30&before=<ISO>` (FREE) -> `{ sessions: CardioSession[], nextBefore }`
- `DELETE /cardio/:id` (FREE)
- `GET /cardio/summary` (FREE) -> `CardioSummary` (week/month vs previous, 12 week series, goal progress)
- `GET/PUT /cardio/goals` (FREE) `{ goals: CardioGoals }`
- `GET /cardio/analytics` (PRO, feature "Advanced cardio analytics") -> `CardioAnalytics`

## 3. Barcode scanning (lookup FREE; saving, history and logging are PRO with the rest of food logging)
- `GET /food/barcode/:code` (auth, rate limited) -> `BarcodeLookupResponse`. Accepts EAN-13, EAN-8, UPC-A, UPC-E (checksum validated; UPC-E is expanded to UPC-A); 400 for invalid codes; 503 when Open Food Facts cannot be reached (client should offer manual entry). Responses are cached on the server.
- `POST /nutrition/scans` (PRO) body = `BarcodeProduct`-like `{ barcode, name, brand?, servingLabel, servingGrams, per100g, extras?, source }` (manual entry uses source 'manual') -> `{ record: ScannedProductRecord }`; creates/updates the saved product and a matching custom food, increments scanCount.
- `GET /nutrition/scans?sort=recent|frequent` (PRO) -> `{ scans: ScannedProductRecord[] }`
- `DELETE /nutrition/scans/:barcode` (PRO)
- To log: `POST /nutrition/log { date, meal, foodId: record.food.id, quantity, servingLabel?, servingGrams? }` (existing endpoint).

## 4. Meal recommendations (browse and goal-based ideas FREE; personalisation to the remaining allowance, pantry, replace and logging PRO)
- `GET /meals/recommendations?mealType=breakfast|lunch|dinner|snack&date=YYYY-MM-DD&exclude=id,id&limit=3` (auth) -> `MealRecommendationResponse`.
  Free accounts get goal-based ideas (`personalised:false`, no remaining/pantry matching); Pro accounts get ranking against remaining calories/macros, pantry, favourites and recent history. Repeats are avoided using the shown-history. `exclude` is how the client asks for a replacement.
- `GET /meals?mealType=&q=&diet=&maxCost=` (auth, FREE) -> `{ meals: Meal[] }` browse the catalogue (filtered by saved allergens and diets).
- `GET /meals/:id` (auth) -> `{ meal }`
- `GET/PUT /meals/preferences` (auth, FREE) `{ preferences: MealPreferences }` (diets, allergens, dislikes, pantry, maxCostTier). Pantry matching is Pro-only at ranking time; saving it is allowed for all.
- `GET /meals/favorites` -> `{ meals: Meal[] }`; `PUT /meals/:id/favorite` `{ favorite: boolean }` (FREE)
- `POST /meals/:id/log` (PRO) `{ date, meal: MealType, servings }` logs every ingredient of the recipe as food entries (scaled) -> same shape as `POST /nutrition/log` (`{ entries, ...dayLog }`).
- Estimates: every prepared dish is labelled `isEstimate`; the UI must say "estimate". Allergen tags are best effort: show "check ingredients and labels".

## 5. Notifications (FREE, all categories)
- `GET /notifications?limit=20&before=<ISO>&unread=1` -> `NotificationList`. Also lazily creates due reminders/billing notices (idempotent).
- `GET /notifications/unread-count` -> `{ unreadCount }`
- `POST /notifications/:id/read`; `POST /notifications/read-all`; `DELETE /notifications/:id`
- `GET/PUT /notifications/preferences` `{ preferences: NotificationPreferences }` (locked categories billing/security cannot be disabled; PUT also accepts `timezone`).
- `GET /notifications/stream` Server-Sent Events (web, cookie auth): events `notification` (payload AppNotification) and `unread` (payload `{unreadCount}`); heartbeat comment every 25s. Mobile (Bearer) polls `unread-count` / the list instead.
- Notifications are created server-side on: workout/cardio completion, PRs, milestones, badge unlock, challenge events, leaderboard top-3/top-10 entry, trial ending/payment/plan change, password change. Each has a `dedupeKey`, so duplicates never appear.

## 6. Challenges, badges, leaderboards (FREE; creating custom challenges is PRO)
- `GET /challenges?status=active|upcoming|ended|mine` -> `{ challenges: Challenge[] }` (public ones plus ones I joined or created; official ones are created automatically for the current week/month).
- `GET /challenges/:id` -> `{ challenge, participants: ChallengeParticipantRow[] (top 25) }`
- `POST /challenges/:id/join` (optional `{ inviteCode }` for private) / `POST /challenges/:id/leave`
- `POST /challenges/join-by-code { code }`
- `POST /challenges` (PRO, "Custom challenges") `{ name, description, metric, target, muscleGroup?, startDate, endDate, visibility }` -> `{ challenge }` (private ones get an `inviteCode`).
- Progress is computed on the server from qualifying workouts (>= 5 min and >= 3 completed working sets) and verified cardio only.
- `GET /badges` -> `{ badges: BadgeStatus[], unlockedCount }` ; `GET /badges/mine` -> unlocked only. (Badge unlocks are evaluated automatically after workouts, cardio and challenge completion.)
- `GET /leaderboard?period=week|month&scope=community|friends` -> `LeaderboardResponse`
- `GET/PUT /leaderboard/profile` `{ profile: LeaderboardProfile }` (opt in/out, display name, handle, avatar visibility). Not opted in = invisible everywhere.
- `GET /leaderboard/friends` -> `{ friends: FriendRow[] }`; `POST /leaderboard/friends { handle }`; `DELETE /leaderboard/friends/:handle` (follow by exact handle; only opted-in people can be followed).
- `GET /challenges/:id/leaderboard` is the participants list above.

Scoring (shown in the UI via `scoring[]`): 10 points per active day (a day with a qualifying workout or verified cardio session; max once per day), +20 bonus for each week in the period with 4+ active days, +15 per challenge completed in the period. Lifted weight, calories and distance are deliberately NOT scored.
