# Adaptive calorie target

**Everything here is an estimate, not medical advice.** The thresholds are conservative heuristics and have not been clinically validated.

## How it works
- Baseline: Mifflin-St Jeor BMR x activity = TDEE; target is 0.8x (lose), 1.0x (maintain) or 1.1x (gain), never below 1500 kcal (male) / 1200 kcal (female).
- Refinement (`src/utils/adaptiveCalories.ts`, pure and unit-tested): over the last 21 days it compares the formula with what your logs imply (average logged intake minus the weight-trend slope x 7700 kcal/kg). The observed value is clamped to +/-20% of the formula and given at most 50% weight.
- Weight uses a smoothed trend plus a regression slope with its uncertainty, so single weigh-ins do not move anything.
- A suggestion needs at least 4 weigh-ins over 10+ days and 14+ logged days of the last 21. Days under 800 kcal are treated as incomplete logging, not as intake.
- Steps are at most 100 kcal, differences under 50 kcal are ignored, and there is a 7-day pause after any change (also after a manual edit).
- Safeguards: no suggestions under 18, none for manual targets, none when weight moves unrealistically fast (more than 2%/week), no pushes toward faster loss/gain than 1%/0.5% of body weight per week, never below the floor.

## What the person controls
Nothing changes automatically. `GET /api/nutrition/adaptive` returns the analysis and explanation; `POST /adaptive/apply {newTarget}` recomputes server-side and refuses (409) if the number differs from the current suggestion; `/snooze` hides it for 7 days; `/undo` reverts the last accepted change. Manual targets stay manual. The server is authoritative; the apps only render.

## Not verified
Real-device behaviour of the native screen, and the formula's suitability for any individual.
