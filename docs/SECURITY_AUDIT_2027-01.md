# Security audit, January 2027

Date: 2 January 2027. Everything in this repository was read: the server (routes, controllers, models, services), the website, the phone app, the AI calls, payments, the build, CI and the whole Git history. Each weakness was first **shown to work** against a throwaway server with made-up accounts, then fixed, then attacked again.

**Not covered, because it cannot be reached from the repository:** the live site, the settings on Render, MongoDB Atlas, Stripe, Paystack, Google and RevenueCat, real payments, and real phones. What to do there is under [To do by hand](#to-do-by-hand).

How to repeat the attacks: see the top of `scripts/e2e-attacks.mjs` (139 checks) and `scripts/e2e-ai-safety.mjs` (18 checks). Both run in CI on every push. On the code from before this audit the first one fails 15 of its first 19 checks.

## Findings

Severity: **High** = an outsider can get into accounts or the admin area, or stop the service, with little effort. **Medium** = real harm under some conditions. **Low** = helps an attacker, or is a missing second line of defence. Nothing critical was found: no way to read another person's data, no unprotected admin route, no leaked secret, no way to get Pro without a verified payment.

### High

| # | What and where | How it could be used, and the harm | What changed | How it was verified |
| --- | --- | --- | --- | --- |
| H1 | **Passwords could be guessed from many addresses.** The limit counted address plus email (`routes/auth.ts`) | 60 passwords on one account from 60 addresses: none refused. Any account with a weak password could be opened | Failures also count per account: 20 in 15 minutes and 100 a day, from anywhere (`services/signInGuard.ts`). People who come from a network this account was used from before are not held back, so nobody can lock somebody else out | Attacks "Guessing passwords": stopped after 20; the owner still gets in |
| H2 | **One address could try any number of accounts.** Same place | 120 accounts tried with one leaked-password list: none refused | 60 failures in 10 minutes and 400 a day per network. Only failures count, so a shared mobile network is not affected by people signing in normally | Same suite |
| H3 | **Password-reset codes had no limit per account.** Each new code gave five new guesses (`authController.ts`) | With many addresses: unlimited codes, unlimited guesses at a six-digit code, and a flood of emails | 5 codes an hour and 10 a day per account; five guesses per code in all; wrong codes count against the network | "Resetting a password"; integration tests |
| H4 | **All visitors shared one limit on Render.** Express saw one of Render's own addresses (`server.ts`, `trust proxy`) | One person could use up the sign-up, sign-in and AI limits of everybody. It also made every limit by address meaningless | On Render the visitor's address is taken from `CF-Connecting-IP`, which Cloudflare sets and visitors cannot; elsewhere that header is ignored (`utils/network.ts`). Limits for signed-in people now count the person | "Who is asking" and `network.test.ts`. **On the live site this still has to be confirmed by you**, see below |
| H5 | **The admin area opened with one shared passcode.** No account, no second step; the role was chosen by the visitor; "Lock" did not end the session (`auth.ts`, `adminController.ts`) | Whoever learns or guesses the passcode has everybody's email address, can hand out Pro and change prices, and keeps a working session for 12 hours | Three things are needed: a REPWISE account with the role, the passcode, and a code from an authenticator app. The role is read from the database on every request; taking it away, changing the password or locking ends the session at once. 8 tries in 15 minutes, 40 a day per account (`services/adminAccess.ts`) | "The admin area" (35 checks), `totp.test.ts` with the official RFC examples, browser test `scripts/ui/admin.mjs` |
| H6 | **Most admin actions left no trace,** and the name on XP changes was typed in by hand | Misuse could not be noticed or traced | Every sign-in and every change is written, with the account, old and new values, to a log that cannot be edited (Admin log in the portal) | Same suites; `adminXp.integration.test.ts` |
| H7 | **One account could fill the database.** Copying a day onto itself doubled it; workouts of 2,000 sets were accepted; nothing limited changes (`nutritionController.ts`, `workoutController.ts`) | 12 requests turned 1 diary entry into 4,096. 30 requests stored 7.7 MB. On a small Atlas plan that stops the service for everyone within minutes | 120 diary entries a day, 600 sets a workout, 60 workouts a day, 500 plans; a day cannot be copied onto itself; 600 requests and 200 changes a minute per person; long answers kept for repeats expire after 10 minutes | "Filling the server up" |

### Medium

| # | What and where | How it could be used, and the harm | What changed | How it was verified |
| --- | --- | --- | --- | --- |
| M1 | **A session went on after signing out.** Only the cookie was removed | A copied token (shared computer, backup, malware) worked for up to seven days | Signing out ends the session on the server; live connections close too. A password reset also removes the phones that receive notifications | "Sessions" |
| M2 | **The sign-in form told who has an account,** by its words and by its speed (2 ms against 29 ms); so did the time "forgot password" took | Lists of email addresses could be checked; useful for targeted fraud | One answer and the same work for both; the reset email is sent after the answer | "Guessing passwords", `password.test.ts` measures the time |
| M3 | **Sign-ins stopped the server.** Passwords were checked on the main thread | 40 sign-ins at once: everybody else waited a second. More would have taken the site down | Checked outside the main thread, two at a time, with a limited queue | The same attack: other answers stay under 250 ms |
| M4 | **Password storage was weaker than recommended,** and "password1" was accepted | A stolen database could be cracked faster; the most common guesses worked | scrypt with 32 MB and N=2^15, r=8, p=3 (one of the settings OWASP lists). Old hashes still work and are replaced at the next sign-in. Well-known passwords and the person's own name are refused | `password.test.ts` (server and shared) |
| M5 | **Refunds and chargebacks left Pro on** (`services/payments.ts`) | Pay, use, take the money back, keep a year of Pro | Full refunds, disputes and reversals take back exactly the time that payment gave; a dispute that is won gives it back. Each event is confirmed with the provider first | `reversals.integration.test.ts` (8 tests with stand-ins for Stripe and Paystack). **Not tried with a real refund** |
| M6 | **The free trial could be repeated** by deleting the account | Pro for ever, for free | One trial per mailbox (`services/trials.ts`): dots and "+tags" do not make a new one. Only a keyed code of the address is kept | "Getting Pro without paying" |
| M7 | **Any number of live connections per person** | One account could use up the server's connections | Six per person; each has to show a valid session again every hour | "Filling the server up" |
| M8 | **2 MB were read from anybody** before asking who it is | Cheap way to keep the server busy | 256 kB; photos and the admin studio may send more, after signing in | Same |
| M9 | **The session cookie was sent along from other websites** (`SameSite=None`) | The only protection against forged requests was the origin check | `__Host-` cookie, `SameSite=Lax` (admin: `Strict`). Nobody is signed out: old cookies are read until they run out | "Sessions", `googleHandoff.integration.test.ts` |
| M10 | **Google sign-in in the phone app could be intercepted** by another app that claims `repwise://` | That app could open the account | The code is only worth something with a secret that never leaves our app (as in PKCE). Builds from before this still work | `googleHandoff.integration.test.ts`. **Not tried on a phone** |
| M11 | **A server without `NODE_ENV` ran in development mode** | Anybody could choose the admin passcode, and the development server was public | Everything that is not explicitly development is production (`config.ts`) | Started both ways |
| M12 | **The AI got people's full names,** though the privacy policy says it does not; and there was no total limit on its cost (`gemini.ts`) | A broken promise; a large bill through many accounts | The name is no longer sent. `AI_REQUESTS_PER_DAY` (5,000 unless set) is the most all people together can use | `e2e-ai-safety.mjs` |
| M13 | **Photos went to Google with their hidden data** (place, phone), and only the first bytes were checked | The place a meal was eaten at left the server; a file that only begins like a photo was accepted | Photos are taken apart and only the picture is put back together (`utils/cleanImage.ts`) | 63 generated pictures came out identical to the last pixel; 2,000 damaged ones caused no error; `cleanImage.test.ts`, `e2e-ai-safety.mjs` |
| M14 | **Google sign-in matched by email as well as by Google account** | If an address moved to another Google account, that one could open the old account | The Google account decides; a different one is refused | `googleHandoff.integration.test.ts` |
| M15 | **There was no backup that had ever been restored,** and a restored one would have brought deleted accounts back | Data loss; broken deletion promises | `scripts/backup.ts`: encrypted copies, a check, and a restore that only writes into an empty database and deletes again who was deleted since | `backup.integration.test.ts` restores and compares every document on each CI run; a restored copy was started and passed the account suite. **No copy of your real database exists yet** |

### Low

| # | What | What changed | How it was verified |
| --- | --- | --- | --- |
| L1 | Shared-workout and unsubscribe pages had no content policy; personal answers could be cached | `default-src 'none'` and `no-store` on everything under `/api` | "What the server gives away", `securityHeaders.test.ts` |
| L2 | Error messages named server settings (`ADMIN_PASSCODE`, `SMTP_PASS`) | Short messages for people, details in the log | Same |
| L3 | Errors could not be matched to a log line; logs took raw text, so lines could be faked | Every answer has `X-Request-Id`; one-line entries, with addresses, tokens and keys masked. `[security] {…}` lines for sign-in, reset, admin and payment events | Same; CI searches the log for emails, tokens and passwords |
| L4 | Email addresses stood in the rate-limit table | Hashes | "Guessing passwords" |
| L5 | Six-digit codes were stored as plain SHA-256, which is reversed in a second | Keyed with the server's secret | "Resetting a password" |
| L6 | Creating an exercise (admin) passed on every field that was sent | A fixed list of fields | Type check, admin suites |
| L7 | Query operators and `__proto__` were stopped only where each value is used | Refused at the door as well; addresses are no longer turned into objects | "Input that is not what it seems", `e2e-security.mjs` |
| L8 | Known weaknesses in packages: 3 moderate in the server's tools, 11 in the phone app's tools | Server and website: none left. Phone app: 10 left, see below | `npm audit`; CI now stops at "high" |
| L9 | Four stray screenshots in Git; nothing looked for secrets before a push | Removed; `scripts/check-secrets.mjs` runs in CI over Git and the built website | Tried with made-up secrets |
| L10 | Android could back up the app's private data to other devices | `allowBackup: false` | In the next build |
| L11 | Invite codes and friend handles could be tried without limit | 20 and 60 an hour | Type check; existing suites |
| L12 | A wrong password when deleting the account signed the phone app out | Answered as a wrong entry, not as an ended session | `e2e-account.mjs` |

## Checked and found sound

- **Other people's data:** every query is limited to the signed-in person. Ids of others lead to "not found" on all routes that take one.
- **Access:** the 173 protected routes answer 401 without a session; a member's session opens no admin route. A test fails when somebody adds a route without a guard.
- **Tokens:** changed, expired, unsigned and `alg: none` tokens are refused.
- **Pro:** comes only from the provider's own confirmation or a signed event. Nothing the browser or phone says about it is believed; events delivered twice count once.
- **Secrets:** none in any commit of the history, none in the built website, no source maps. `.env` was never committed.
- **Scripts in text:** React escapes everything; there is no `dangerouslySetInnerHTML`; links in AI answers can only be web addresses.
- **AI:** the model has no function that reads or changes anything. It gets this person's data only, and no food diary on the free plan.
- **Requests the server makes:** only to fixed addresses.
- **The phone app:** keeps the session in the system's secure storage.

## To do by hand

In this order. Nothing here was changed for you, and no secret was looked at.

1. **Replace the secrets that were pasted into chats earlier:** the database password, the Resend key and the Google AI key. Make new ones, put them into Render, then delete the old ones. (High)
2. **On Render, set** `JWT_SECRET` (new, 48 random bytes), `ADMIN_PASSCODE` (new, 16 characters or more), `APP_URL`, `ADMIN_EMAILS` (your address) and `NODE_ENV=production`. A new `JWT_SECRET` signs everybody out once. Do this before step 3. (High)
3. **Open `/admin` while signed in to your own account,** enter the passcode and set up the authenticator. Until somebody has done this, the first signed-in person who knows the passcode becomes the administrator. Keep the recovery codes; what to do without them is in `docs/BACKUP_AND_RECOVERY.md`. (High)
4. **In the admin area open Settings, "Security check".** It lists what this server still lacks, and shows the address it sees for you. If that is not your own public address, tell me: H4 would then not be solved on your host. (High)
5. **MongoDB Atlas:** a database user with `readWrite` on the REPWISE database only; network access limited to Render's outbound addresses instead of `0.0.0.0/0`; two-step sign-in for the Atlas account; backups on, if the plan has them. (High)
6. **Make the first backup** (`docs/BACKUP_AND_RECOVERY.md`) and restore it once into an empty database. (High)
7. **Stripe:** let the webhook also send `charge.refunded`, `charge.dispute.created` and `charge.dispute.closed`. Paystack sends its events without being asked. Then refund one small test payment and check that Pro ends. (Medium)
8. **GitHub:** turn on secret scanning with push protection, Dependabot alerts and branch protection (`docs/BRANCH_PROTECTION.md`); two-step sign-in on GitHub, Render, Stripe, Paystack and Google. (Medium)
9. **Build the phone app again.** M10 and L10 are only in a new build. (Medium)

## What remains

| Risk | Why it is still there | Severity |
| --- | --- | --- |
| Signing up tells whether an address has an account | Hiding it means that an account only exists after an email was confirmed, which changes the way people start. Limited to 20 an hour per network | Low |
| Members have no second step | Only administrators have one. Google sign-in brings Google's | Low |
| A very large attack with many addresses can still slow the site down | Needs protection in front of the server. Render includes basic protection | Medium |
| The phone app's tools have 10 known weaknesses (2 high: `css-select`/`domutils` in `react-native-svg`, in a part we do not use; the others in Expo's and Sentry's build tools) | No compatible update exists. None of it handles input from strangers | Low |
| Photos are not scanned for viruses | They are never stored, opened or passed to other people, and only the picture itself is sent on | Low |
| Backups are not automatic | They need a place to run that you choose | High until done |
| Nobody outside has tested this | An automated suite finds what its author thought of. Have a professional penetration test before a large launch | Medium |

## Is it ready?

| Area | State |
| --- | --- |
| Accounts, sessions, other people's data | Ready |
| Admin area | Ready once steps 2 and 3 are done |
| Payments | The code is ready; not proven with real money, refunds included |
| Server settings, database, secrets | **Not ready** until steps 1, 2, 4 and 5 are done |
| Backups | **Not ready** until step 6 is done |
| Phone app | Needs a new build and a try on real phones |
