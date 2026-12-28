# Native subscriptions (App Store and Google Play)

## How it works
- **RevenueCat** sits between the stores and REPWISE. The app buys through the store (`react-native-purchases`); RevenueCat validates the receipt and sends events to `POST /api/webhooks/revenuecat`.
- **The server decides who is Pro.** `src/utils/entitlement.ts` merges three sources (website payment, store subscription, admin grant / built-in trial). The latest end date wins; an admin grant with no end date is never shortened; web-only accounts are never touched. The result is written to `planTier / proUntil / subscriptionStatus` and returned as `entitlement` by `GET /api/subscriptions/me`.
- **The app never grants Pro.** After a purchase or restore it calls `POST /api/subscriptions/native/sync`, which ignores anything the client sends and asks RevenueCat (REST, server key) or just re-reads what webhooks recorded.
- **Policy:** on iOS/Android the app sells only through the store. It does not link to Stripe/Paystack. Website checkout is unchanged; a web subscriber sees "Billed on the REPWISE website" in the app. Store subscriptions cannot be cancelled through REPWISE (HTTP 409 with the store's manage link).

## Lifecycle handled
Purchase, free trial, intro price, renewal, turning renewal off (access continues to period end), expiry, billing failure (store grace period), refund (access ends immediately), refund reversed, product change, subscription transfer between accounts, pause, duplicate and out-of-order events, unknown/anonymous purchasers (accepted, grant nothing).

## Setup you need to do (nothing below has been done or tested by Claude)
1. RevenueCat: create a project, add the iOS and Android apps, create entitlement `pro`, products `repwise_pro_monthly` and `repwise_pro_annual` (any ids; the app reads the offering's *monthly* and *annual* packages), attach them to the **current** offering.
2. App Store Connect / Play Console: create one subscription group with the two products; add a free-trial or intro offer there if wanted (the paywall shows whatever the store reports; nothing is hard-coded). Complete agreements, tax and banking.
3. RevenueCat webhook: URL `https://<your-host>/api/webhooks/revenuecat`, Authorization header value = the value of `REVENUECAT_WEBHOOK_SECRET` on Render.
4. Render env: `REVENUECAT_WEBHOOK_SECRET`, `REVENUECAT_SECRET_API_KEY`, optionally `REVENUECAT_ENTITLEMENT_ID`.
5. EAS: `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (public SDK keys). Purchases need a development or production build, not Expo Go.
6. Test with sandbox testers (TestFlight / Play internal testing). Events from sandbox purchases are flagged `sandbox` and shown as "test purchase".
7. Update the privacy policy/terms for store billing and set store-listing subscription disclosures.

## Not verified
Real RevenueCat account, store products, webhook delivery, sandbox purchases and restore on a physical iOS/Android device. Server logic is covered by unit tests, DB-backed tests and an HTTP end-to-end script (`scripts/e2e-billing.mjs`) using simulated webhook payloads shaped per RevenueCat's documentation. The `X-RevenueCat-Webhook-Signature` header is not implemented (only the shared Authorization secret).
