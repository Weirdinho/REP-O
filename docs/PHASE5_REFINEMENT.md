# Phase 5: performance, offline use, accessibility and security

Measured on one development machine with a test account holding two years of training (418 workouts, 3,000 food entries). Times are for the server alone and exclude the network.

## Speed
| Request | Before | After |
| --- | --- | --- |
| Training insights | 194 ms | 49 ms |
| Coach suggestions | 192 ms | 42 ms |
| Today screen | 170 ms | 74 ms |
| Badges | 141 ms | 76 ms |
| Level summary | 100 ms | 57 ms |
| Exercise library | 53 ms, 176 KB each visit | 14 ms, 149 KB once, then an empty "not changed" answer in browsers |
| Body measurements at start | 314 KB (with unused workouts) | about 31 KB |

- Checking a time zone name built a new date formatter for every date. Valid names are now remembered (`utils/tz.ts`). This was over half of the insights time.
- The exercise library is kept in memory for a minute and compressed once (`repository.ts`, `exerciseController.ts`). With several server instances an administrator's change can take up to a minute to appear on the others.
- Start-up requests run at the same time instead of one after another, on the web and in the native app.
- Built files are kept by browsers for a year; their names change with their content. Fonts come from this site instead of Google (SIL Open Font License, `src/assets/fonts`), so no visitor address goes to Google and the text looks right offline.
- The unused packages `motion` and `autoprefixer` were removed.

## Offline
- After each successful load both apps keep a copy of the account, plans, the newest 120 workouts, records, measurements and the exercise library on the device (`utils/offlineSnapshot.ts`; IndexedDB on the web, app storage on phones). It is not encrypted beyond what the device does.
- Without a connection, or while the server is down, a signed-in person opens the app with that copy and can train. Finished workouts wait in the existing queue. The app returns to live data by itself.
- The copy is removed at sign-out, when the session has ended, and ignored after 60 days. Pro that ran out meanwhile opens as Free.
- The native app used to sign people out when the server answered with an error such as 502 during a deploy. It now keeps the sign-in.
- Today, nutrition, community and the coach still need a connection and say so.
- A tab that was open during a deploy reloads once when it asks for a file that no longer exists.

## Accessibility
`scripts/ui/a11y.mjs` runs axe-core (WCAG 2.2 A and AA rules) on 33 screens, on a phone in the dark theme and a computer in the light theme. It found 56 problems on the first run and none now. Automated rules find only part of all problems; nobody has tested with VoiceOver or TalkBack yet.

## Security
- `routes/index.ts` is the single list of API routers. `routeAccess.test.ts` fails when a route needs no sign-in and is not on the public list.
- `scripts/e2e-security.mjs` calls every protected route without a session, sends 13 kinds of malformed input to every member route, and tries to read and change another person's records. It found one server error (an impossible date in the weekly review), which is fixed. Impossible dates such as 31 February are now refused everywhere.
- The content policy no longer allows any outside host for scripts, styles or fonts.
- Dependency updates closed one high (`ws`) and one moderate (`mongoose`) finding. Three moderate ones remain in Sentry's build tools, which are not reachable from requests.

## Automated checks
CI has a new job that opens the built site in Chromium: accessibility, offline use, units and preferences, and sign-out. Failed runs keep their screenshots.
