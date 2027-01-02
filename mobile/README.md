# REPWISE mobile app (iOS + Android)

A native React Native app (Expo SDK 58, Expo Router) that uses the **same backend, MongoDB database and
accounts** as the website. It is not a WebView: every screen is native and talks to the REST API in `../src/server`.

```
REP-O/
  src/            website (React + Vite) and the Express/Mongoose API (src/server)
  mobile/         this app
    src/app/      screens (Expo Router): (auth), onboarding, (tabs), workout, plan, exercise, video, admin …
    src/components/  UI kit, native 3D exercise figure, SVG charts
    src/state/    AppContext (same data model as the website's context)
    src/lib/      API client, secure token storage, config
```

Types, fitness maths (`interpolatePose`, PR detection, streaks, plan builder) and password rules are shared with the website
through the `@shared` alias (`../src`).

## Run it

1. Start (or deploy) the API. Locally: `npm run dev` in the repo root (port 3000).
2. `cd mobile && npm install` (uses `legacy-peer-deps` from `.npmrc`).
3. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL`:
   - Android emulator: `http://10.0.2.2:3000`
   - iOS simulator: `http://localhost:3000`
   - Physical phone: `http://<your computer's LAN IP>:3000`, or your deployed URL (e.g. `https://rep-o.onrender.com`)
4. `npm run start`, then press `a` (Android) or `i` (iOS), or scan the QR code with a development build.

Expo Go works for everything except Google sign-in redirects on some devices; use a development build
(`eas build --profile development`) for the full feature set.

## Build and ship

```
npm i -g eas-cli        # or: npx eas-cli@latest
eas login
eas build:configure     # first time: links the project to your Expo account
eas build --platform android --profile production   # .aab for Google Play
eas build --platform ios --profile production       # needs an Apple Developer account ($99/yr)
eas submit --platform android|ios
```

`eas.json` sets `EXPO_PUBLIC_API_URL` for preview/production builds. Change it to your real server URL.
The bundle id / package name `com.repwise.app` in `app.json` is a placeholder: change it to an identifier you own
**before** your first store build (it cannot be changed afterwards). iOS apps can only be compiled in the cloud (EAS) or on a Mac.

Checks: `npm run typecheck` and `npm run bundle:check` (bundles both platforms with Metro).

## How it connects

- **Auth**: email/password returns `{ user, token }`; the token is kept in the device keychain/keystore (`expo-secure-store`)
  and sent as `Authorization: Bearer`. A 401 signs the person out cleanly.
- **Google sign-in**: opens `/api/auth/google?app=1` in the system browser; the server redirects to
  `repwise://auth?uid=…&code=…` and the app exchanges the one-time code at `/api/auth/google/exchange`.
  Add nothing new in Google Cloud: the redirect URI stays `<server>/api/auth/google/callback`.
- **Payments**: `/api/subscriptions/checkout` with `client: 'app'` returns a hosted Paystack/Stripe page; the provider returns to
  `<server>/api/app-return`, which redirects to `repwise://checkout?…` and the app verifies the payment.
- **Admin Studio**: Profile → Admin Studio (only for accounts where `canAccessAdmin` is true), then the admin passcode and a code from an authenticator app (set up the first time).
- **Data**: exercises, plans, sessions, PRs, measurements, content and AI chats all come from the API, so the website and app stay in sync.

## Not verified in this repository's CI environment

The code type-checks and bundles for both platforms, but it has not been run on a simulator or physical device, and
payments, Google sign-in and AI were not exercised against live providers. Test those on a development build first.
