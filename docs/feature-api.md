# Feature API contract (circuits, cardio, meals, notifications, community)

All endpoints are under `/api`, JSON, cookie or `Authorization: Bearer` auth, and mutations need the
`X-Requested-With: REPWISE-App` header (the existing web `apiRequest` and mobile client already send it).
Errors: `{ error: string, ... }` with a 4xx/5xx status. Pro-only endpoints answer 403
`{ upgradeRequired: true, code: 'PRO_REQUIRED', feature }`. Shared types: `src/types/{repwise,cardio,meals,engagement,nutrition}.ts`.

## 1. Circuits (extends existing plans and workouts; FREE)
- `POST/PUT /plans` accept `kind: 'strength'|'circuit'` and, for circuits, `circuit: { rounds 1-20, restBetweenExercisesSec 0-300, restBetweenRoundsSec 0-600, intensity }`.
  Each planned exercise may carry `durationSec` (1-3600, timed station) or `distanceM` (1-50000) instead of reps (`reps` string stays required, use "30s" or "200m" for display).
  A circuit plan has 2-12 exercises. Circuit plans count toward the free limit of 5 saved plans (same as strength plans); they are the reusable circuit templates.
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

## 3. Barcode scanning
Removed in December 2026, see `FOOD_PHOTOS.md`.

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
- XP, badges, friend challenges and leaderboards use the same rule, `isQualifyingWorkout` in `src/utils/engagement.ts`: at least 5 minutes **and** at least 3 completed sets (warm-ups not counted). There is no second rule anywhere. The server applies it to the duration and sets it stored; the apps only explain it.
- A workout below the minimum is saved in full and answers 201 with `rewards.missed`: one sentence for each minimum it did not meet, no XP, no badges. The finish screen shows them, and both apps ask before such a workout is finished.
- `POST /workouts` -> also `rewards: RewardSummary | null` (`src/types/engagement.ts`): XP with its parts, total, level before and after, new badges, the reason when there was no XP, and the closest badge. The same `clientId` sent again answers 200 `duplicate: true` with the same rewards. `GET /workouts/:id/rewards` -> `{ rewards }` (null for workouts from before this existed).
- How it stays complete (`src/server/services/rewards.ts`): a workout is stored with `rewardsPending`, which is removed in the same write that stores its `rewards`. If anything fails in between, the reply says `status: 'pending'` and the workout is settled by the next retry, by opening Home or Badges, or by the scheduler (every 5 minutes). Every award has a key that is unique per person, so settling again never pays twice.
- `GET /badges` -> `{ badges: BadgeStatus[], unlockedCount }` ; `GET /badges/mine` -> unlocked only. (Badge unlocks are evaluated automatically after workouts, cardio and challenge completion.)
- `GET /leaderboard?period=week|month&scope=community|friends` -> `LeaderboardResponse`
- `GET/PUT /leaderboard/profile` `{ profile: LeaderboardProfile }` (opt in/out, display name, handle, avatar visibility). Not opted in = invisible everywhere.
- `GET /leaderboard/friends` -> `{ friends: FriendRow[] }`; `POST /leaderboard/friends { handle }`; `DELETE /leaderboard/friends/:handle` (follow by exact handle; only opted-in people can be followed).
- `GET /challenges/:id/leaderboard` is the participants list above.

Scoring (shown in the UI via `scoring[]`): 10 points per active day (a day with a qualifying workout or verified cardio session; max once per day), +20 bonus for each week in the period with 4+ active days, +15 per challenge completed in the period. Lifted weight, calories and distance are deliberately NOT scored.

## 7. Adaptive training: set detail, previous performance, recommendations, readiness
Types: `src/types/repwise.ts` (`LoggedSet`), engines `src/utils/progressionEngine.ts` and `src/utils/recoveryEngine.ts` (pure, deterministic, unit-tested). Everything is computed from the member's own logs; nothing here measures muscle activation, physiology or health.

### 7.1 Set detail on `/workouts` (FREE, backward compatible)
`POST /workouts` sets accept, all optional: `rir` (0-10), `tempo` (4 parts, each 0-9 or X, e.g. `"3-1-1-0"`; stored upper-case), `actualRestSec` (0-1800, rounded), and `type: 'restpause'` next to `normal|warmup|drop|failure` (`supersetGroup` unchanged). Out-of-range or malformed values answer 400 (`RIR must be between 0 and 10.`, `Tempo must look like 3-1-1-0 ...`). `GET /workouts` returns them when present; older sessions simply lack the fields. TS note: `SetType` (UI chips) is unchanged; the API-level union including restpause is `LoggedSetType`.
- `GET /workouts/previous?exerciseIds=a,b` (max 40) -> `{ previous: { [exerciseId]: null | { exerciseId, sessionId, date, sets: [{setNumber,weightKg,reps,rpe?,rir?,type}] (warm-ups left out), workingSets, topSet: {weightKg,reps}, totalReps, volumeKg, bestE1RM } } }` (last strength session containing the exercise).

### 7.2 Recommendations
- `GET /training/recommendations[?explain=true]` (auth) covers every exercise in the active plan (the plan of the latest workout, else the newest strength plan) plus exercises logged in the last 42 days. Rows are saved (one per user + exercise + basis workout) so they can be answered.
  Common fields per item: `recommendationId` (null when `insufficient_data`), `status` (`pending|accepted|modified|dismissed|superseded|none`), `userNextWeightKg?`, `feedback?`, `exerciseId`, `exerciseName`, `muscleGroup`, `action`, `nextWeightKg` (null for bodyweight / no data), `targetReps`, `targetRepRange {min,max}`, `targetSets`, `confidence low|medium|high`, `reasons[]` (numbers from the log), `evidence[{date,topSetWeight,reps,rpe,sets}]` (oldest first, max 6), `sessionsAnalysed`, `progressionDetected`, `equipmentKind`, `incrementKg`, `basisDate`, `basisSessionId`. `insufficient_data` (fewer than 2 sessions with working sets) carries no numbers.
  **FREE**: `{ plan:'free', date, activePlan, recommendations, method, proLocked: ['stalled_lifts','deload_advice','substitutions','weekly_hard_sets','ai_explanation'] }`. Actions: `increase_weight|increase_reps|hold|repeat|reduce|insufficient_data` (a deload is shown as a plain `reduce`); no `stalled` flag.
  **PRO**: adds `stalled` per item, `substitutions` on stalled items (existing alternatives logic, equipment-aware), `stalledLifts[{exerciseId,exerciseName,sessionsAnalysed,reasons,substitutions}]`, `deloadAdvice[{exerciseId,exerciseName,nextWeightKg,targetSets,reasons}]` (action `deload`), `weeklyHardSets { windowDays:7, from, to, totalHardSets, byMuscle:[{muscle,hardSets,primarySets,secondarySets,unknownIntensitySets}], unknownIntensityShare, flagged, method }` (`method` is the plain-language explanation of how it is counted: show it), `explanation: string|null`, `explanationSource: 'ai'|'deterministic'`, `proLocked: []`.
  `explain=true` (Pro): Gemini only rewords the engine output (no weights/reps can change; a reply containing any number not in the input is discarded), cached per user + day + content, counted in the same hourly AI limits as `/ai/*` (429 after), and silently falls back to `explanation: null, explanationSource: 'deterministic'` when Gemini is unconfigured or fails. Gemini is told not to diagnose or give medical advice.
- Actions: `increase_weight` (top of range on all working sets at RPE 9 or lower / RIR 1+ / no RPE; reset to bottom reps), `increase_reps` (inside range: target +1 rep at the same weight; bodyweight: more reps), `hold` (stalled, top of range at RPE 10, or planned sets not all completed), `repeat` (bottom of range missed once, or 3+ missed sessions), `reduce` (bottom missed twice in a row: about 7.5% less; or 14+ days gap: about 95%, 28+ days: 90%), `deload` (Pro only; needs RPE 9+ on 3 stalled sessions, or 6+ weeks of continuous loading with e1RM 3%+ under its peak).
- `POST /training/recommendations/:id/respond` `{ action: 'accept'|'modify'|'dismiss', nextWeightKg? (required for modify, 0-1000), feedback?: { rating?: 'too_easy'|'about_right'|'too_hard', note?: <=200 chars } }` -> `{ recommendation }`. 404 for someone else's or unknown id, 400 invalid, 409 when a newer workout superseded it. Saving a workout marks pending recommendations for its exercises `superseded` (no notification is created).
- `GET /training/recommendations/history?limit=20 (1-50)&before=<nextBefore>` (FREE) -> `{ items: [item], nextBefore: string|null }`, newest first.

### 7.3 Recovery / readiness
- `POST /recovery/checkin` (FREE) `{ date? (YYYY-MM-DD, not future, last 30 days), soreness: { [muscleGroup]: 0|1|2|3 } (Chest, Back, Shoulders, Biceps, Triceps, Forearms, Abs & Core, Quadriceps, Hamstrings, Glutes, Calves; 0 none, 1 mild, 2 moderate, 3 severe), fatigue: 1-5 (required), sleepHours?: 0-24 }` -> 201 `{ checkIn, readiness }`. Upserts per user + date; no free-text notes are accepted or stored.
- `GET /recovery/readiness?date=&plannedMuscles=Chest,Back` (FREE) -> `{ date, plan, status: 'ready'|'caution'|'rest_suggested'|'insufficient_data', guidance: 'train_as_planned'|'reduce_volume'|'train_other_muscle_group'|'lighter_session'|'rest_day', reasons[], basis:{hasCheckIn,hasHistory,plannedMuscles}, disclaimer, proLocked }`. Planned muscles default to the muscle groups of the member's plans scheduled for that weekday. `insufficient_data` only when there is neither a check-in nor logged hard sets in the last 14 days. Severe soreness (3) in a planned muscle (or with nothing planned) = rest, with generic text to consider a health professional if pain is sharp or persistent; no diagnosis. PRO also gets `perMuscle: [{muscle, daysSince|null, recentHardSets, sorenessReported|null, load:'low'|'moderate'|'high'}]` (11 groups) and `suggestedMuscles[]`.
- `GET /recovery/history` (PRO) -> `{ from, to, days: [{date, soreness, fatigue, sleepHours?, maxSoreness}], averages:{fatigue,sleepHours}, note }` for the last 30 days. FREE gets 403 `PRO_REQUIRED`.
- Load is a heuristic on logged sets (7 days): high at 12+ credited hard sets (or 8+ at average RPE 9+), moderate at 5+, else low. No wearable, heart-rate or sleep-device data is used.

## 8. Training volume body map (overview FREE; custom ranges and per-muscle detail PRO)
Engine: `src/utils/muscleVolume.ts` (`computeMuscleVolume`, pure and deterministic, unit-tested). Controller: `src/server/controllers/muscleMapController.ts`, routes `src/server/routes/muscleMap.ts` (mounted at `/api/progress/muscle-map`). Muscle ids are `FineMuscleId` (`src/data/anatomy/muscles.ts`, 36 ids). Everything is computed live from the member's own sessions on every request (one projected lean query for the range, scoped by `userId`; no cache, responses send `Cache-Control: private, no-store`), so completing or editing a workout changes the next response.

### 8.1 Overview
- `GET /progress/muscle-map?period=week|month|custom&from=YYYY-MM-DD&to=YYYY-MM-DD` (auth; `period` defaults to `week`). `week` = last 7 days incl. today, `month` = last 30 days incl. today. Day and week boundaries use the `X-Timezone` header (valid IANA name), else the timezone saved in notification preferences, else UTC. `custom` is PRO and needs `from` and `to` (valid dates, `from <= to`, at most 366 days, else 400); FREE gets 403 `PRO_REQUIRED`. Unknown `period` = 400.
- Response: `{ plan, range:{from,to,period,timezone}, method, weights:{primary,secondary,stabiliser}, muscles:{[fineMuscleId]:{effectiveSets, directSets, secondarySets, stabiliserSets, exerciseCount, sessionCount, relativeIntensity, lastTrainedAt|null, topExercise: string|null}} (all 36 ids, zero-filled), byMuscleGroup:{[Chest|Back|Shoulders|Biceps|Triceps|Forearms|Abs & Core|Quadriceps|Hamstrings|Glutes|Calves]:{effectiveSets,directSets,indirectSets}}, coverage:[fineMuscleId] (no counted set in range), derivedExercises:[{id,name}], totals:{sessions,completedSets}, proLocked:[...] }`.
- `topExercise` (name only) is the free taste; FREE `proLocked` = `custom_range, muscle_detail, weekly_trend, top_exercises, recent_sessions, frequency`, PRO `[]`.
- `derivedExercises`: counted exercises that use the coarse fallback mapping (no curated fine-muscle data, or no longer in the library so the muscle group saved in the session is used). The UI should call these "less specific".

### 8.2 Counting rules (also sent as `method`)
- Only sets with `completed: true` in sessions whose `completedAt` falls on a local day inside `[from, to]` (inclusive).
- Warm-up sets are excluded. Normal, drop, failure and rest-pause sets each count as one set; RPE/RIR is not required (the weekly hard sets feature in section 7 filters by effort; this one deliberately does not).
- A set must be a resistance set: `reps > 0` or `weightKg > 0`. Duration/distance-only sets (e.g. a timed plank logged with no reps or weight) are not counted. Circuit sessions follow the same rules per set (rounds are not special-cased).
- Each counted set adds `weights.primary` (default 1) to every primary muscle, `weights.secondary` (0.5) to every secondary and `weights.stabiliser` (0.2) to every stabiliser of the exercise (`DEFAULT_CONTRIBUTION_WEIGHTS`; the engine accepts overrides clamped to 0..1, the API uses defaults). `directSets` = sets where the muscle is primary; `secondarySets` / `stabiliserSets` count sets in those roles.
- `relativeIntensity` = effectiveSets / the largest effectiveSets of any muscle in the period (0 when there is no data). It is relative to the member's own busiest muscle, never to an ideal or recommended volume. This is a count of logged sets, not measured muscle activation.
- `byMuscleGroup`: per set, each coarse group takes the weight of its strongest role among its fine muscles (so a chest press adds 1 to Chest, not 3).

### 8.3 Muscle detail (PRO)
- `GET /progress/muscle-map/:muscle?period=&from=&to=` -> `{ plan:'pro', range:{from,to,period,timezone,weeks}, method, weights, muscle:{id,label,group,blurb,note?}, analytics:{ effectiveSets, directSets, indirectSets, secondarySets, stabiliserSets, exerciseCount, sessionCount, trainingDays, frequencyPerWeek, lastTrainedAt, relativeIntensity, contributions:{primary|secondary|stabiliser:{sets,effectiveSets}}, weeklyTrend:[{weekStart (Monday, local), effectiveSets}] (zero-filled, covers the range), topExercises:[{id,name,effectiveSets,sets,role}] (max 5), recentSessions:[{sessionId,date,completedAt,title,exercises:[{id,name,sets,effectiveSets,role}]}] (newest first, max 10), usesDerivedData:[exerciseId] }, totals }`. `frequencyPerWeek` = distinct training days for the muscle / (days in range / 7). `weeklyTrend` only counts sets inside the range, so the first and last week can be partial.
- FREE gets 403 `PRO_REQUIRED` (feature "Muscle detail analytics"); unknown muscle id = 404.

### 8.4 Exercise anatomy
`GET /exercises` items now carry `anatomy: { primary, secondary, stabilisers, basis: 'curated'|'derived' }` (fine muscle ids from `resolveExerciseMuscles`; derived = coarser, less specific). The existing coarse `muscles`, `muscleGroup` and `secondaryMuscles` fields are unchanged. There is no `/exercises/:id` route. A per-exercise `note` is not included yet.
