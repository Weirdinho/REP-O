# Sets, repetitions and weights

Everything a person types while planning or doing a workout goes through the same few pieces, on the website and in the phone app.

| Piece | Where |
| --- | --- |
| What a number box accepts, and what − and + do | `src/utils/numberEntry.ts` (shared) |
| Sets of a plan: counts, per-set numbers, labels, starting weights, the unsaved draft | `src/utils/setPlan.ts` (shared) |
| `NumField`, `NumStepper`, `SetCount`, `SetRows` | `src/components/workout/NumField.tsx`, `SetInputs.tsx`; `mobile/src/components/workout/SetInputs.tsx` |
| Making and editing a strength plan | `src/components/planner/PlanEditor.tsx`; `mobile/src/app/plan/edit.tsx` with `mobile/src/components/planEditor.tsx` |

## Rules
- **Empty is `undefined`.** It is saved as empty and comes back as empty. Nothing turns it into 1, 10 or 0.
- **0 is a number.** 0 kg means "no weight" and is different from a weight nobody entered. 0 repetitions is refused with a message, not changed.
- **Never write `value || fallback` or clamp while someone types.** A keystroke that cannot belong to the number is ignored; everything else is kept as typed. Limits are explained when saving.
- **A box shows its own text until the value changes from outside.** That is why erasing "100" no longer ends at "1": the boxes used to save 10, then 1, then ignore the empty box and put the 1 back.
- **Starting numbers come from somewhere real:** the plan, last time, the low end of the plan's range, or the empty bar for a barbell. Otherwise the box is empty and ticking the set asks for the number.

## Data
`PlannedExercise.setTargets` is an optional list with one `{ reps?, weightKg? }` per set. `sets`, `reps` and `suggestedWeightKg` are always derived from it, so programmes, suggestions, the coach and older app versions read the same plan. Plans without it (made by the generator, the coach, or before January 2027) work as before and get it only when someone changes their sets. If an older app changes `sets` or `reps` and sends the old targets back, its change wins. Nothing was migrated and no logged workout was touched.

Checks: `src/utils/setPlan.test.ts`, `scripts/e2e-sets.mjs` (API), `scripts/ui/manual.mjs` (browser, three screen sizes, kg and lb).
