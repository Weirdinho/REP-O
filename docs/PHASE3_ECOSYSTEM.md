# Phase 3: exercise library, recovery, nutrition and Nigerian foods

## Exercise library
The library already had 252 complete exercises (the brief asked for 100 to 150), so no records were added. A test now checks that every one is complete and that no name or alias repeats.
- Movement pattern for every exercise, worked out in `src/utils/movementPattern.ts` and never stored. Shown on the exercise and usable as a filter.
- "My equipment" filter, best match first, shorthand (`db rdl`, `ohp`) and hyphens ignored in search.

## Recovery (`GET /api/recovery/overview`)
Rest advice, signs of building fatigue, muscle recovery, 12 weeks of trends and a day list. Logic: `src/utils/recoveryOverview.ts`.
- Every number is labelled as logged, entered or estimated.
- Muscle recovery assumes about 1 day after a few hard sets, 2 after a normal session, 3 after a big or very hard one (common advice: 48 to 72 hours). Studies disagree on how strict this is, so it is worded as a guide.
- Free: advice, signs, 7 days. Pro: muscle recovery, history, trends. Enforced on the server.
- Sleep is typed in by the person. Apple Health and Health Connect are **not** connected: the owner has not approved bringing them back after the earlier build failures.
- A check-in can now be edited on another device, because the server returns the saved answers.

## Nigerian foods (`src/data/foods.ts`)
New: masa, miyan kuka, ewedu, fura, plain pap, unripe plantain, grilled mackerel, fatty beef, boiled chicken with skin.
Values corrected to the table they cite: tuwo masara, boiled yam, boiled plantain, boiled beans, catfish, tilapia. Diary entries keep the numbers they were saved with.

| Source | Used for |
| --- | --- |
| FAO/INFOODS West African table 2019 (codes 01_097, 01_100, 01_111, 02_035, 02_057, 02_064, 03_028, 07_012, 07_031, 09_025, 09_043, 09_108) | the "West African Food Composition Table" rows. Read through a page that reproduces the table; FAO's own file could not be opened from the build environment, so spot-check these against it |
| Olayemi & Rahman 2013, Agricultural Sciences 4(5B) | miyan kuka, ewedu |
| Rice masa control sample, CJAST manuscript 84707 | masa |

- `prepNote` says what a number assumes. `oilVaries` marks dishes where the cook's oil matters: less or more oil is about one tablespoon (13.5 g) per 300 g plate, and "less" never removes more than half of the listed fat.
- Mixed dishes such as jollof and egusi remain recipe estimates and are labelled so.

## Meal plan (`/api/nutrition/plan`)
Plan recipes or saved meals, see each day against the goals, mark a meal as eaten (added to the diary once, even with two taps), and list what to cook or buy.
- Free: 3 days. Pro: 14 days, fill a day, saved meals, cook-or-buy list.
- Filling a day respects diet, allergies, dislikes and budget, and does not repeat a main food.
- New collection `mealplans`, included in data export and account deletion. New optional field `oil` on diary entries. No migration needed.

## Checks
`npm test`, `scripts/e2e-phase3.mjs` (in CI), `scripts/ui/phase3.mjs`.
