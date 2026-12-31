# Logged-out app experience

**Public website vs app.** The marketing website keeps its addresses (`/`, `/terms`, `/privacy`, ...). `/app` is the app. Protected data is guarded by the API (401 without a session), not by the screen shown.

**How the mobile app starts.** Splash -> session check -> Today, onboarding or sign-in. There is no landing page in the mobile app.

| Opened as | Signed out | Signed in |
| --- | --- | --- |
| Native app | splash -> sign-in | splash -> Today (or onboarding) |
| Installed web app (`display-mode: standalone`), or `/app` on a phone | splash -> sign-in | splash -> Today (or onboarding) |
| `/app` in a desktop browser | `AppWelcome` | Today |
| `/` in any browser tab | public website | Today |

- Native: `mobile/src/app/_layout.tsx` keeps `AnimatedSplash` up until `isLaunchDestination` (`mobile/src/lib/launch.ts`) says the navigator is on the right screen; screens do not slide in underneath it. `(auth)/login` is the root of the signed-out stack. The former `(auth)/welcome` route is deleted; an old link to it ends on sign-in.
- Web: the splash markup and styles are in `index.html`, so it paints before any script. `src/utils/launch.ts` decides what counts as the mobile app; `Arrived` in `App.tsx` removes the splash once the destination is rendered. The manifest starts at `/app`.
- `public/sw.js` opens the stored page (and so the splash) if the server takes over 1.5 s or answers with an error, but only when every file that page needs is stored.
- An expired session leads to sign-in with a short explanation. If the server cannot be reached, a signed-in person gets their saved data or a "Try again" screen, never the sign-in form.
- `scripts/ui/launch.mjs` records every painted frame of each launch and fails if any other screen appears.

**Screens.** Welcome (desktop browser only), Sign in, Create account and Forgot/Reset share one design on web and native: a REPWISE gym photo fading into the form, 60px fields with lifting labels, and a barbell that loads a plate for each password requirement met (`passwordChecks` in `src/utils/password.ts`, tested to agree with the server rule `passwordProblem`).

- Web: `src/pages/AppWelcome.tsx`, `src/pages/AuthScreens.tsx`, `src/components/auth/`. Photos: `src/assets/auth/`.
- Native: `mobile/src/app/(auth)/`, `mobile/src/components/authShell.tsx`, `mobile/src/components/auth/`. Platform push animation when opening a form, cross-fade when swapping forms, next/go keyboard chaining, haptics, safe areas. The keyboard uses "padding" on Android because the window is edge to edge and does not resize.

**Authentication logic is unchanged.** No server file was touched. The screens call the same endpoints and context functions. All original sign-up fields are present: full name, email, password, confirm password. Emails and names are trimmed before sending; server errors that name a field are shown next to it.

**Bugs fixed along the way**
- Native: after sign-up the app could stop on an empty screen, because `/auth` (where the navigator lands when the available screens change) always redirected to the locked home. `HomeRedirect` now picks a screen that is valid for the person's state.
- Web and native: sign-out clears the screen immediately and finishes on the server in the background, so a quick new sign-in now waits for it. Otherwise the late sign-out could end the new session.

**Checks.** `scripts/ui/` (web). The native screens were exercised by rendering them with react-native-web in a throwaway copy; they have not been run on an iOS or Android device or simulator, so real keyboard behaviour, haptics, password managers and transitions still need a device pass. Reset emails need a configured mail service.
