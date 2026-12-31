# Phase 2: intelligence and analytics

Everything below is calculated from the person's own logs. AI only words or discusses it.

## What already existed and was kept
Front and back anatomical map (33 muscles, heatmap, tap for detail), double-progression targets, plateau rule, readiness, weekly review, streaming coach, draggable coach button.

## Added
| Area | What | Where |
| --- | --- | --- |
| Weekly sets by muscle | Average over up to 4 weeks, level, too little / very high / sudden jump, 12-week trend, load, exercises to add | `src/utils/muscleInsights.ts` |
| Muscle detail | Exercises that train the muscle, group level, recovery estimate, performance on its main exercises, 3 / 6 / 12 month ranges | muscle map on web and native |
| Strength | Change per lift over 12 weeks, next milestone, forecast only when the trend is clear and under 26 weeks | `src/utils/strengthTrends.ts` |
| Plateau options | Reset weight, deload, rep-range block, extra set, swap, log effort; each with its reason | `src/utils/strengthTrends.ts` |
| Schedule | Planned days against real days; changing the plan needs a tap | `src/utils/scheduleFit.ts` |
| Coach | Opening questions from the logs and the screen it was opened from; context now has lifts, plateau options, volume and schedule; suggested workouts can be saved as a plan | `coachSuggestions.ts`, `coachContext.ts`, `coachPlan.ts` |
| Coach button | Push it past the edge (or press Escape) to tuck it away; tap the tab to bring it back | `fabPosition.ts` |

## API
- `GET /api/training/insights` (signed in). Shaped by plan on the server; `proLocked` lists what was left out.
- `GET /api/ai/suggestions?screen=` (signed in, no AI call).

| | Free | Pro |
| --- | --- | --- |
| Weekly sets and level per muscle | yes | yes |
| Flags, trend, load, exercise ideas | no | yes |
| Lifts | 3, change only | all, with history and milestone |
| Plateaus and options | no | yes |
| Schedule check | yes | yes |

No schema changes and no new packages.

## Rules worth knowing
- No muscle is judged before 3 weeks of logs and 4 training days in the last 4 weeks.
- Levels: under 5, 5 to 9, 10+ (Schoenfeld, Ogborn & Krieger 2016); above 20 is the high group in Baz-Valle et al. 2022. They are study averages and the app says so. The weekly review now uses the same edges (it used 6 and 25).
- Small groups (calves, forearms, arms, abs) are only flagged as low when the person chose them as a focus.
- Recovery is an estimate from recent sets, never a measurement.
- Coach workouts can only be saved with exercises that exist in the library; others are named and left out.

## Checks
`npm test`, `scripts/e2e-phase2.mjs` (in CI), `scripts/ui/phase2.mjs` (needs `MONGO`, a throwaway database). With `MOCK` set, the e2e script also checks what the coach is told, using a stand-in for Gemini.
