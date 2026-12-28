# Logged-out app experience

**Public website vs app.** The marketing website keeps its existing addresses (`/`, `/terms`, `/privacy`, ...). The app's own front door is `/app`; an installed home-screen app (standalone display mode) also opens it, and signing out returns there. Signed-in users who open `/app` go straight into the app. Protected data is still guarded by the API (401 without a session), not by the screen shown.

**Screens.** Welcome, Sign in, Create account and Forgot/Reset share one design on web and native: a REPWISE gym photo fading into the form, 60px fields with lifting labels, and a barbell that loads a plate for each password requirement met (`passwordChecks` in `src/utils/password.ts`, tested to agree with the server rule `passwordProblem`).

- Web: `src/pages/AppWelcome.tsx`, `src/pages/AuthScreens.tsx`, `src/components/auth/`. Photos: `src/assets/auth/`.
- Native: `mobile/src/app/(auth)/`, `mobile/src/components/authShell.tsx`, `mobile/src/components/auth/`. Platform push animation when opening a form, cross-fade when swapping forms, next/go keyboard chaining, haptics, safe areas. The keyboard uses "padding" on Android because the window is edge to edge and does not resize.

**Authentication logic is unchanged.** No server file was touched. The screens call the same endpoints and context functions. All original sign-up fields are present: full name, email, password, confirm password. Emails and names are trimmed before sending; server errors that name a field are shown next to it.

**Bugs fixed along the way**
- Native: after sign-up the app could stop on an empty screen, because `/auth` (where the navigator lands when the available screens change) always redirected to the locked home. `HomeRedirect` now picks a screen that is valid for the person's state.
- Web and native: sign-out clears the screen immediately and finishes on the server in the background, so a quick new sign-in now waits for it. Otherwise the late sign-out could end the new session.

**Checks.** `scripts/ui/` (web). The native screens were exercised by rendering them with react-native-web in a throwaway copy; they have not been run on an iOS or Android device or simulator, so real keyboard behaviour, haptics, password managers and transitions still need a device pass. Reset emails need a configured mail service.
