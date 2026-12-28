# Logged-out app experience

**Public website vs app.** The marketing website keeps its existing addresses (`/`, `/terms`, `/privacy`, ...). The app's own front door is `/app`; an installed home-screen app (standalone display mode) also opens it, and signing out returns there. Signed-in users who open `/app` go straight into the app. Protected data is still guarded by the API (401 without a session), not by the screen shown.

**Web.** `src/pages/AppWelcome.tsx` (single-screen welcome, no website navigation) leads to `src/pages/AuthScreens.tsx` (sign in, create account with a 2-step progress bar, forgot/reset password). Same auth endpoints and session handling as before; sign-up asks only for name, email and one password (with show/hide). Logout clears the signed-in screens immediately and ends the server session in the background, so the dashboard is never visible while the request runs.

**Native.** `mobile/src/app/(auth)/welcome.tsx` is one immersive screen using the bundled hero photo; the auth screens are always dark and share `authShell.tsx`. Sign-out hides signed-in screens at once (`signingOut` in `AppContext`). The long pricing/product tour was removed from the native welcome screen (the public website and in-app subscription screen still cover it); the Pro trial remains one tap away.

**Not verified:** native screens on real devices/simulators (only type-checked and bundled), the email step of password reset (needs mail configured), and no licensed gym photography was added to the web version (it uses the animated figure).

## Authentication logic is unchanged
No server auth file was touched. The screens call the same endpoints (`/api/auth/signup`, `/login`, `/forgot-password`, `/reset-password`, `/logout`, `/me`) and the same context functions. Client-side differences, all presentation: emails and names are trimmed before sending; sign-up has one password field (with show/hide) and sends it as both `password` and `confirmPassword`, which the server's own match check accepts; reset sends `confirmNewPassword` the same way. Browser checks: `scripts/ui/`.
