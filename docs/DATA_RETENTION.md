# Data ownership: export, deletion and retention

Status: initial implementation. The retention periods and legal wording below are working defaults and **must be confirmed by a lawyer** before public launch.

## Export

Push notifications: device tokens (`pushDevices`) are credentials and are never exported; they are deleted on sign-out of that phone, when the push service reports them invalid, and with the account. The push history (`pushDeliveries`) expires after 90 days.

`GET /api/account/export?format=json` returns everything the signed-in person owns (account, profile, workouts, plans, measurements, nutrition, cardio, AI conversations, notifications, badges, community profile, payments summary). `format=csv&dataset=workouts|nutrition|measurements|cardio` returns spreadsheet-friendly files. Rules:

- Every query is scoped by the authenticated user id. Friends are exported as a count only, never as other people's identities.
- Password hashes, token versions and one-time codes are never exported.
- CSV cells that start with `= + - @` are prefixed with an apostrophe so spreadsheets do not run them as formulas.
- Rate limit: 10 exports per hour per person.

## Deletion

`POST /api/account/delete` with `{ "confirm": "DELETE", "password": "..." }` (password accounts) or `{ "confirm": "DELETE", "code": "..." }` (accounts without a password, e.g. Google sign-in; request a code with `POST /api/account/delete/code`, valid 15 minutes, 5 attempts).

Order of operations (`src/server/services/account.ts`):

1. A `AccountDeletion` record is written with status `processing`.
2. The user record is deleted first. Session tokens are checked against the database on every request, so every cookie and bearer token on every device stops working immediately.
3. Challenge participation is removed and challenge counts are decremented; the person is removed from other people's friend lists and invitations; custom challenges nobody else joined are deleted.
4. Every collection listed in `USER_DATA` is purged.
5. Payments are anonymised (see below).
6. A second sweep removes anything written by a request that was already in flight.
7. The record becomes `completed`, the user id is removed from it and only a one-way hash, timestamps and per-collection counts remain; it expires after 180 days.

If the server stops part-way, `resumePendingDeletions()` finishes the job on the next start.

`USER_DATA` is the single list of user-owned collections. `src/server/services/account.test.ts` fails if a new Mongoose model is added without being classified there, so future features cannot silently leave personal data behind.

## What is retained

| Data | Kept | Why | Period |
| --- | --- | --- | --- |
| Payment records (provider reference, amount, currency, plan, status, dates) | Yes, with the user id replaced by an opaque value and the name replaced by "Deleted account" | Accounting and payment disputes | `PAYMENT_RETENTION_YEARS` after deletion (default 7). Stored in `retainUntil`. Nothing deletes these automatically yet; a clean-up job should be added once the period is confirmed. |
| Deletion log | One-way hash, timestamps, counts | Evidence that deletion happened | 180 days (TTL index) |
| Request keys (`idempotencykeys`) | A one-way hash of the key and the answer that was given | So that a request sent twice counts once | 24 hours (TTL index); deleted with the account |
| Last answers on the person's own device | What the first screens show: account, plans, recent workouts, today's food and water, progress | So the app opens without waiting for the server | Until sign-out, the end of the session, or another account signs in |
| Trial code (`trialclaims`) | A keyed hash of the mailbox that had the free trial. It cannot be turned back into the address | One free trial per mailbox, also after the account is deleted | 3 years (TTL index) |
| Administrator log (`adminaudits`) | The id of the account something was done to, what changed, and the name and address of the administrator | So that misuse can be traced | Kept; decide on a period |
| Ended sessions (`revokedsessions`) | A hash of the session token | So that a copy of it does not work after signing out | Until the session would have ended, at most 7 days |
| Known networks (on the account) | Keyed hashes of the last five networks an account was used from | The owner can sign in while somebody else is guessing the password | With the account |
| Security log (the server's own log) | Time, kind of event, network address, account id. No email, no content | To notice and stop attacks | As long as Render keeps logs; check the plan |
| Own backups | See BACKUP_AND_RECOVERY.md | Disaster recovery | About five weeks with the built-in rule |
| Database provider backups | Outside REPWISE's control | Disaster recovery | Per provider settings; confirm in the MongoDB Atlas project |

## Open items for the operator

- Confirm the payment retention period and the wording in `src/data/legal.ts`.
- Set `SUPPORT_EMAIL` so the policy pages show a contact address.
- Decide whether to add a cooling-off period before deletion; today deletion is immediate.
- Confirm Atlas backup retention and add it to the policy if it is longer than a few weeks.
- Authors of Stripe/Paystack subscriptions: deleting an account does not cancel anything at the provider. Current Pro passes are single periods and do not renew, so there is nothing to cancel; revisit when recurring billing is added.
