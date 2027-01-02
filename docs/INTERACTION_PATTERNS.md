# How REPWISE behaves between taps

Rules shared by every screen: what happens while something loads, fails, is deleted or is left. Use the parts below; do not write a second version of any of them.

| You need | Website | Phone app | Shared logic |
| --- | --- | --- | --- |
| Show the last known answer, then refresh | `useState(() => lastAnswer(url))` + the usual request | the same | `src/utils/answers.ts` |
| A placeholder | `Skeleton*`, `PageSkeleton` | `Skeleton*` in `components/ui.tsx` | |
| Delete something | `removeWithUndo` from `useApp()` | the same | `src/utils/removals.ts` |
| A number people tap quickly (water) | `TappedAmount` | the same | `src/utils/amount.ts` |
| A failed change | `notify(text, 'error', { label: 'Try again', run })` | the same | |
| Something that opens over a page | `ModalSheet`, or `useLayer` for a full-page step | `Sheet` / a screen | `src/utils/navHistory.ts` (website) |
| A screen that Back must not simply leave | `registerBackAsk` | `BackHandler` + `gestureEnabled: false` | |
| Keep clear of the on-screen keyboard | `--kb` (set by `src/utils/keyboard.ts`) | `KeyboardAvoidingView` | |

## Opening and loading

- The app opens with the data of the last visit and refreshes behind it. The website then shows a small floating note, and the phone app a few words in the greeting line, but only when refreshing takes more than a moment ("Updating") or the server does not answer ("From your last visit"). Nothing moves when it appears.
- `lastAnswer(url)` returns what this address answered last. The request is still always made. Any successful change forgets the answers it could have touched (`forgetAfter`).
- What the first screens show is also kept on the device, per account. It is removed at sign-out, when the session has ended, and when another account signs in.
- Forms (goals, settings) never start from a remembered answer: people would edit old values. They show a placeholder.
- The public pages (`/`, `/privacy`, `/terms`) are written to `dist/prerendered` by `npm run build`, and the server sends them to visitors without a session. People who are signed in, shared video links and `/app` get the app itself. If the files are missing the server simply sends the app.
- The public page is as high before the code as after it (the exercises are in both), so a link such as `/#pricing` stays where it opened. Keep it that way: `scripts/ui/plans.mjs` and `resilience.mjs` measure it.
- The code of the next pages is fetched quietly while the device is idle, not when the person saves data. When a file is gone after a deploy, the app reloads only for somebody who opens that page, never because of something fetched ahead (`src/utils/update.ts`).
- Photos have a tiny blurred preview in the code (`src/data/photos.ts`, about 150 bytes each). There is no BlurHash library: it would need its own code before it could draw anything.

## Requests that are sent twice

Every change gets an `Idempotency-Key` from the client (`src/utils/requestSafety.ts`). When no answer comes, or 502/503/504, the client asks again after 0.5 and 1.6 seconds **with the same key**. The server (`src/server/middleware/idempotency.ts`) does the work once and repeats its first answer.

- A second request that arrives while the first is running waits for it. A failed request frees its key. The same key with other contents is refused (422).
- Not covered, on purpose: signing in and account deletion, admin, AI and photo recognition (each has its own protection or must really run again), and payment webhooks (the providers' own event ids are used).
- Workouts and circuits also carry `clientId`, which protects them for as long as they exist, for example when they wait on a phone for days. Rewards are recorded once per workout in the XP ledger, as before.
- Keys are kept for 24 hours (`docs/DATA_RETENTION.md`).

## Said before it is certain, and not

- At once, taken back when it fails: water, favourites, taking something off a list.
- Only when the server has confirmed: a finished workout and its XP, badges, payments, plans, account changes.

## Deleting

The item disappears, a message offers Undo for 7 seconds (three times as long with a screen reader in the phone app; on the website it waits while the pointer or the keyboard focus is on it), and only then is the server told. Before that, any other change and any request whose answer contains the item (`affects`) sends the deletion first, so no page shows something half deleted. Leaving the app sends it straight away. If it fails the item returns to its place and the person is told.

Still asked beforehand, because there is no way back: deleting the account and discarding a workout in progress.

## Back (website)

- Each place has an address (`/app`, `/app/workouts`, `/app/exercises/<id>` ...), so the browser's Back, Android's Back and the edge swipe of an installed iPhone app move inside REPWISE, and a reload stays where it was.
- An open sheet is one step: Back closes it. A sheet closed by hand leaves no step behind.
- Going back restores the scroll position and what was typed in a search. Going somewhere new starts at the top.
- During a workout Back asks; Back again closes the question.

## Back (phone app)

- iOS: the edge swipe, except during onboarding and workouts. Android: the system Back; workouts and cardio sessions ask.
- The plan editor keeps a draft with every change, so leaving it loses nothing.
- **Android's predictive back preview is off** (`predictiveBackGestureEnabled: false`), checked January 2027: with Expo SDK 58 the animation only works with Expo Router's experimental stack, which is alpha, and switching the flag on stops `BackHandler` from being called on Android 13 to 15. That would let Back leave a workout without asking. Turn it on when the stable stack supports it, and test the three screens that use `BackHandler`. Sources: Expo Router "Experimental stack" docs; react/react-native#59292.

## Movement

- Between pages: React's `<ViewTransition>`, started by `glide()` (`tab` sideways, `in` and `out` for going into something and back), about 200 to 240 ms, `transform` and `opacity` only. The bars do not move. A new tap finishes the running movement at once. Browsers without it simply change page.
- With "reduce motion" pages change without movement.
- Continuous corners are only in the phone app (`borderCurve`), where the system draws them. The website had them for a moment through `corner-shape`; Chrome then dropped frames while a sheet was pulled (9 of 25 quick flicks no longer closed it, 0 without), and Safari does not draw them. Measure with `scripts/ui/sheets.mjs` before trying again.

## Search menu and keyboard (website only)

- Ctrl K / Command K, the Search button in the sidebar, or More → Search. It finds pages, actions, plans and exercises, forgives small typing mistakes and offers the question to the AI Coach when nothing matches.
- The list of shortcuts is `src/utils/shortcuts.ts`; the handler, the hints beside buttons and the help sheet (`?`) all read it. Shortcuts of one key can be switched off there (WCAG 2.1.4), and rest while a sheet is open or a field is being typed in.
- The phone app has no command menu: it would hide what its tabs already show.

## Touch

- Controls are at least 44 px high, or reach 44 px with `.hit` / `hitSlop`.
- Messages with a button stand at the bottom, above the tab bar and beside the AI Coach button. Plain messages in the phone app come from the top.
- One-time codes: `autocomplete="one-time-code"` and `inputMode="numeric"`; `textContentType="oneTimeCode"` in the phone app.
- "Safe triangle" usually means keeping a submenu open while the pointer travels to it. REPWISE has no menus that open on hover, so there is nothing to apply it to.

## Checks

`scripts/ui/navigation.mjs` and `scripts/ui/resilience.mjs` (Chromium, and WebKit in CI), `src/server/services/idempotency.integration.test.ts`, and the unit tests beside each file in `src/utils`. The on-screen keyboard is simulated there. The edge swipe, a real keyboard and code autofill can only be tried on a phone.
