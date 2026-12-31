# Workout generator

One rules engine (`src/utils/workoutGen`) is used by the server, the web app, the phone app, the starter plan after onboarding and the AI planner. The server is the authority: it builds workouts, offers replacements and re-checks a generated plan when it is saved.

| Step | File |
| --- | --- |
| What each exercise needs, its difficulty tier (1-5), movement pattern, joint stress, impact, easier/harder versions | `metadata.ts` |
| Request + profile → validated parameters; reading the free-text limitations | `params.ts` |
| Logged workouts → recovery, progression, easier/harder version | `history.ts` |
| Level rules, goal schemes, intervals, time model, what a session is made of | `programming.ts` |
| Eligibility → slot filling → sets/reps/rest → fit to time → order → reasons → check, retry | `generate.ts` |
| Independent quality check | `validate.ts` |
| Editing, replacing, saving, offline use | `draft.ts` |

API: `POST /api/plans/generate`, `POST /api/plans/swap-options`, `POST /api/plans/batch` (saves a split together or not at all). `POST /api/ai/workout-plan` asks the model which *already eligible* exercises it prefers; the engine still applies every rule.

## Rules worth knowing
- **Equipment** is read per exercise. Unknown equipment counts as gym-only. Machines are never assumed at home. A chair, wall, sofa, stair or door frame is only used when the exercise allows it, the person has not switched it off, and the exercise says so.
- **Level** sets a ceiling (library level and tier) and a floor for the main movements. Beginner tier 1-2, Intermediate up to 3, Advanced 3-5. When only an easier version exists it gets a slow tempo.
- **Goal** changes the structure. Endurance is a timed circuit; power work comes first for athletic performance; conditioning blocks appear for fat loss and general fitness.
- **Time** counts warm-up, set duration (tempo, both sides), rest, moving between exercises, warm-up sets for heavy lifts and cooldown. If a level's useful volume is reached early, the session is shorter and says so.
- **Weights** are only suggested from the person's own logs. Otherwise the text explains how to pick one.
- **Progression**: loaded lifts use `progressionEngine.ts`. Body-weight movements go up a version after two sessions at the top of the range without maximal effort, and back down after two below it.
- **Limitations**: understood words remove high-stress movements for that joint. Text that is not understood is shown back to the person. This is not medical screening.

## Evidence
- ACSM 2026 position stand on resistance training: about 80% 1RM for 2-3 sets per exercise for strength, around 10 weekly sets per muscle for size, fast lifting for power; bands, body weight and home routines work; training to failure is not required. <https://acsm.org/resistance-training-guidelines-update-2026/>
- Singer et al. 2024, rest between sets: a small benefit for muscle size above 60 s, no appreciable difference beyond 90 s. <https://doi.org/10.3389/fspor.2024.1429789>

The tiers, joint-stress lists, volume ceilings per level and time model are REPWISE's own programming judgements, not figures from these sources. A qualified coach should review them.

## Tests
`src/utils/workoutGen.test.ts` (including every place × equipment × level × goal × type × time combination), `scripts/e2e-generator.mjs`, `scripts/ui/generator.mjs`.
