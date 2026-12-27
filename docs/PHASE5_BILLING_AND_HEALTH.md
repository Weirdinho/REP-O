# Phase 5 research notes: mobile subscriptions and health data

Status: **research and design only. No billing or health-data code has been written or tested.** Nothing here is validated against a real store account, device or sandbox purchase. Policies change; re-read the primary sources before each release.

## 1. Store billing rules (checked 27 Dec 2026)

Sources were secondary summaries of the primary pages, and the Apple primary page could not be opened from this environment. Treat every item as "to confirm".

**Apple (iOS)**
* Digital subscriptions sold in an iOS app generally must use Apple in-app purchase (guideline 3.1.1). A reader-style or multiplatform exception (3.1.3) lets an account bought elsewhere be used in the app, but if the same item is not also offered as in-app purchase, many reviews still push back. Confirm with the current 3.1.3(b) text.
* US storefront: guideline 3.1.1(a) reportedly allows buttons and links to your own web checkout without an entitlement. A fee on those link-outs is being litigated (reported Supreme Court argument 11 Jan 2027), so a price built on "zero commission" may change.
* EU: external links need Apple's External Purchase entitlement, an in-app disclosure, monthly transaction reporting and a commission (terms effective 1 Oct 2026).
* Review needs a demo account with active Pro access.

**Google Play (Android)**
* Play Billing is the default for digital subscriptions. For the United States only, an opt-in programme allows alternative billing (and external offers). Reporting of each transaction to Google within 24 hours and service fees apply from 1 Oct 2026; fees reported as 10% on the first $1M a year and on auto-renewing subscriptions. Outside the US, Play Billing (or the user-choice billing programmes for specific regions) still applies.

## 2. Recommendation

1. Keep the existing web checkout (Stripe, Paystack) for the website.
2. For the native apps use **RevenueCat** (or direct StoreKit 2 and Play Billing if you prefer no vendor) so one entitlement ("pro") covers both stores. RevenueCat's Expo guide states: Expo SDK 58 or later, a **development build** (not Expo Go), `react-native-purchases` plus `react-native-purchases-ui`, and a project with store products, an entitlement and an offering.
3. **The REPWISE backend stays the source of truth.** The app asks the backend for plan status; a server-to-server webhook (RevenueCat or the stores) sets `planTier`, `proUntil` and `billingInterval`. The client never grants itself Pro.
4. Account linking: pass the REPWISE user id as the store customer id, so a purchase on a phone unlocks the same account on the web.
5. Required before shipping: store products and subscription groups, a webhook secret in an env var (never in the repo), restore-purchases button, a clear "manage subscription" link, privacy-policy update, and a sandbox purchase on a real device for each store.

## 3. What this needs from you

* Apple Developer and Google Play Console accounts with agreements and tax set up; subscription products created.
* A RevenueCat project (the vendor's pricing applies; check their current terms) or the decision to go direct.
* An EAS development build on a physical iPhone and Android phone for testing.

## 4. Health data

* **Apple HealthKit** and **Android Health Connect** both need native modules (so a development build), store entitlements/permission declarations, in-app permission prompts, and store privacy disclosures (Health Connect requires a published privacy policy and a permissions declaration in Play Console).
* Suggested minimum, read-only: steps, active energy and body weight, each opt-in, each shown to the person before use. Never fabricate or back-fill values; show "no data" when a source is empty.
* Not started: it cannot be tested without physical devices and store consoles.

## 5. Not built in Phase 5

Advanced recovery that uses sleep/heart-rate data (depends on the health integrations above), recurring native billing, HealthKit, Health Connect, and community expansion beyond the existing challenges and friends.
