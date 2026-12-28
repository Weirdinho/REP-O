# Today screen: how the recommendation is made

`GET /api/today` builds one decision from the person's own data (`src/utils/todayEngine.ts`, pure and tested; data loading in `src/server/services/today.ts`). Web Home and the app's Home tab show it as the top card.

Inputs: profile (finished? days per week), saved plans and their scheduled days, the last 14 days of sessions in the person's time zone, the existing readiness assessment (recent muscle load and the self-reported check-in), and the active multi-week programme.

Rules, in order: set up (no profile or no plan) -> done (already trained today) -> a plan scheduled today (readiness can make it lighter, swap it for a plan that works rested muscles, or advise rest) -> nothing scheduled: rest, or one clearly optional session only if the weekly target is not met and yesterday was a rest day.

Guarantees (each covered by a test): only existing plans are ever suggested, never a generated workout; a missed session is mentioned but never doubled up; no catch-up pressure; three days in a row triggers rest; a plan cannot be "missed" before it was created; weights and sets are not touched (they come from the progression engine and programme rules); the same inputs always give the same answer; at most three short reasons.

Also returned: weekly progress, last 3 workouts, today's calories and protein against the saved goal (null when there is no goal, never estimated), level progress and next rewards. The existing nutrition, readiness and level cards remain on Home.

Not done: scheduling edits from the card (change the days in the planner), and a "quick access" tile row beyond the existing shortcuts. The thresholds (three days in a row, yesterday-only rest rule) are simple heuristics, not clinically validated.
