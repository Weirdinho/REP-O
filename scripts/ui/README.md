Headless-browser checks for the logged-out experience (need `playwright` installed; run with `NODE_PATH=$(npm root -g) node scripts/ui/<file>`).

- `welcome.mjs`, `logout.mjs`: against a production-style server on port 3055 (`vite build` first).
- `auth-flows.mjs`: against a server started with `NODE_ENV=development` on port 3056 (so password-reset codes are shown on screen when no mail is configured). Covers existing-account sign-in, sign-up to onboarding, duplicate email, and the full password reset.
- `rewards.mjs`: what finishing a workout brings, for Free and Pro; compares the screen, the server's reply and the database (needs `MONGO`, a throwaway database, and `axe-core`).
- `navigation.mjs`: Back, addresses, sheets, unfinished workouts, the search menu and keyboard shortcuts.
- `resilience.mjs`: slow and lost answers, failed changes, Undo, double taps, the public page before its code, the simulated on-screen keyboard. Needs `npm run build`.
