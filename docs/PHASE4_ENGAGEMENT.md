# Phase 4: engagement, notifications and personal settings

## Units
- The database, the API and every calculation stay in kilograms and centimetres. `profile.units` (`kg`/`lb`, `cm`/`in`) only changes what is shown and typed.
- `src/utils/units.ts` holds all conversions. Both clients call `setUnits()` once, when the account is rendered. The server never does; it uses the functions that take a unit.
- Kilograms are stored with two decimals, so every whole pound from 1 to 1,500 comes back as typed (unit test). Totals can differ by 1 lb because session volume is stored as whole kilograms.
- Sentences the server writes in kilograms are converted in the API client (`localizeResponse`), only for endpoints with calculated text. Names, notes, plans and food are never changed. Notifications, shared workouts and coach facts are converted on the server.
- With pounds, suggestions move in 5 lb steps, milestones are multiples of 25 lb, and the plate calculator uses 45, 35, 25, 10, 5 and 2.5 lb plates.

## Consistency score, year calendar, milestones
`GET /api/progress/activity` (all plans). Rules in `src/utils/consistency.ts`.
- Score: days trained (workout or cardio) divided by the weekly target, capped at 100% per week, averaged over up to 8 full weeks. The current week and the partial first week are left out. No score before 3 full weeks.
- The current weekly target is applied to past weeks as well, because earlier targets are not stored.
- The calendar and milestones include sessions entered by hand. They are private and give no XP.

## Notifications
Three new kinds, each with its own switch: weekly goal reminders, training suggestions (Pro, plateaus), schedule suggestions.
- At most one of the three per week, between 10:00 and 19:00 local time, never on Sunday, and nothing for people who have stopped training.
- Quiet hours and the push limits (1 a day, 3 a week) still apply.

## Preferences and security
- `profile.workoutPrefs`: start rest automatically, default rest. Rest saved on one exercise wins over the default, which wins over the plan.
- Theme: match device, dark or light, kept on the device.
- `GET /api/account/security`, `POST /api/account/password`, `POST /api/account/sign-out-others`. The last two raise `tokenVersion`, which ends every session, and return a new one for the current device. Push tokens of other phones are removed.

## Not included
Apple Health and Health Connect are not connected, and the app does not claim they are. Step tracking was removed earlier at the owner's request.
