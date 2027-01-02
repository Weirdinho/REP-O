# Where things live

REPWISE has eight places. They are the same, in the same order, on the website, in the installed web app and in the phone app. Before adding a screen, a card or a menu entry, find the place below that already owns the subject and improve that.

| Place | What it holds |
| --- | --- |
| Home | What to do today, this week, coach insight, recovery, food, water, coming up, next targets, level. Recent workouts, recent records and form drills are off until someone turns them on in Customise Home; layouts people saved are not changed. |
| Workouts | **Plans**: saved plans first, then the builder (built for you, your own, circuit) and multi-week programmes. **Cardio & mobility**: start or log a session, this week, stretching, history. |
| Progress | **Overview**: totals for a week, month, 3 months or year; consistency; one calendar (month or year); body weight and measurements; workout history; milestones. **Strength**: next session targets, lifts, records. **Body map**: sets per muscle. **Recovery**: train or rest. **Review**: last week. |
| Nutrition | Diary, plan, meal ideas, trends, goals, and the supplements guide. |
| Exercises | **Library** and **Videos**. An exercise page also lists the person's own logged sets for it. |
| AI Coach | One conversation. Other screens open it with a question filled in. |
| Community | Challenges, badges, leaderboard (with the leaderboard profile). |
| Profile & settings | Profile, subscription, units, theme, notifications, security, data. |

On a phone the first four are tabs and the other four are under More. On the website `src/components/AppShell.tsx` holds the menu and `src/components/AreaTabs.tsx` the pages that share a place; in the phone app, `mobile/src/app/(tabs)/_layout.tsx`, `profile.tsx` (More) and `progress.tsx`. Old links (`explore`, `cardio`, `learn`, `/explore`, `/cardio`, `/progress`) still work.

On the website the search menu (Ctrl K, or More → Search) leads to all of these. It adds no place of its own.

## Rules
- **Each fact is shown in one place.** Charts for a muscle go to Body map, for a lift to Strength, for a period to Overview or Review. A card on Home is a shortcut, not a second version.
- **One Pro note per page, at the end, in words.** `ProNote` (web: `src/components/plans/ProNote.tsx`, phone: `mobile/src/components/plans/ProNote.tsx`). No greyed-out charts.
- **Long lists start short** with a "Show all" button.
- **Everything earned since the last visit is one sheet** (`src/utils/celebrations.ts`), not one popup each.
- **What a session earned is on its finish screen** (`RewardPanel`, one per app): XP, level, new badges, or the reason there was none. The sheet does not repeat it; XP that arrives later is on Home (level) and in Community (badges).
- **One figure shows every exercise** ([FIGURES.md](FIGURES.md)): moving at the tempo of the exercise on its page and while training, as a still next to its name in lists. Which muscles work is listed once per screen.
- **Names:** "plan" for a saved workout, "programme" for several weeks, "record" for a personal best.

## What moved (January 2027)
| Was | Now |
| --- | --- |
| Progress, Overview: This week and This month cards, Sessions, Training volume, training mix | One summary card with a period switch |
| Consistency score and Sessions per week | One Consistency card |
| Your year and Workout calendar | One Calendar card, month or year |
| Body weight goal, Current weight, Body weight history, Waist/chest | One Body weight card |
| Session volume chart | Top of Workout history |
| Training recommendations, personal records, exercise progression (Pro) | Progress, Strength |
| Weekly hard sets, muscle distribution (Pro) | Progress, Body map |
| Monthly report (Pro) | Progress, Review |
| Multi-week programme (was in the weekly review) | Workouts, next to the plans |
| Cardio, Explore, Supplements in the menu | Inside Workouts, Exercises and Nutrition |
| Badges and Leaderboard profile in Settings | Community |
| Progress under More, Exercises as a tab (phone app) | Progress is a tab; Exercises opens from Workouts and More |

No data, badge, challenge, AI feature or calculation was removed, and no API changed. `scripts/ui/simplify.mjs` checks all of this in a browser for a Free and a Pro member.
