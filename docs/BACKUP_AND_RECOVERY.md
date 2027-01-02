# Backup and recovery

What is stored: everything lives in one MongoDB database (accounts, workouts, nutrition logs, payments, XP ledger). There are no user-uploaded files on disk; food photos are analysed and discarded. Nothing in this document has been run against your production cluster.

## Backups
Two kinds, and it is best to have both.

1. **The provider's own.** On MongoDB Atlas turn on Cloud Backup for the production cluster: at least 7 daily and 4 weekly snapshots. Free shared clusters (M0) have none; then the second kind is all there is.
2. **Your own encrypted copy,** which also survives the loss of the Atlas account. On a computer you trust, with the repository and its `.env`:

   ```
   node scripts/backup.ts key                        # once. Put the key into your password manager and into .env as BACKUP_KEY
   node scripts/backup.ts make C:\Users\you\repwise-backups
   ```

   It reads the whole database, writes one encrypted file, reads that back to check it, and removes copies past their time (the newest of each of the last 7 days and 4 weeks stay). **Without the key no copy can be opened, by you either.** Keep the folder in a cloud drive or on a second disk, never in this repository (Git ignores `*.rwb`).

   To make it happen by itself, run that line every night: Windows Task Scheduler, `cron`, or a Cron Job on Render that writes to storage of your own. Do not use GitHub Actions: this repository is public, and so are its files.

What is in it: everything except counters for limits and answers kept for a few minutes. It is not a picture of one instant: what is saved while it runs may or may not be in it.

## Recovery
| Situation | Action |
| --- | --- |
| Bad deploy | Redeploy the previous commit on Render. The release id on `/api/health` shows which commit is live. |
| Accidental data change | Restore into a **new** database (below), compare, then copy only what is affected back. Never over production. |
| Whole cluster lost | Create a cluster, restore the latest copy (below), set `MONGODB_URI` on Render, redeploy. Sessions survive when `JWT_SECRET` is unchanged. |
| The only administrator lost the authenticator **and** the recovery codes | In Atlas delete the document with that account's id from the collection `adminaccesses`. The next time the passcode is entered a new second step is set up. With a second administrator this is a button under Users |
| Payment records | The `payments` collection plus Stripe and Paystack dashboards are the source of truth; after a restore, compare recent payments with the providers and re-run `/api/subscriptions/verify` for any missing grant. |

### Bringing a copy back
Put the new, empty database into `.env` as `RESTORE_MONGODB_URI`, with its name at the end (`…mongodb.net/repwise_restored`). Then:

```
node scripts/backup.ts check <file>
node scripts/backup.ts restore <file> --deletions-from-live
```

It refuses a database that has anything in it, and a file that was changed by a single bit. `--deletions-from-live` reads from the current database who deleted their account since; those are deleted again when the server starts on the restored one. Leave it out when the old database is gone, and say so to people who ask: accounts deleted after the copy was made are then back.

## Test the restore
A backup that has never been restored is not a backup. On every push, CI makes one, restores it and compares every document (`backup.integration.test.ts`). That proves the tool, not your copy. Once a quarter: restore your latest copy into an empty database, start the app on it, sign in, look at a few people's history. Write the date and the result here.

| Date | Copy from | Result |
| --- | --- | --- |
| | | not done yet |

## Account deletion and backups
Deleted accounts remain in older copies until those are removed, at most about five weeks with the rule above. The privacy policy says that copies persist for a limited time.

## Production checklist before launch
- [ ] `JWT_SECRET`, `ADMIN_PASSCODE`, `APP_URL`, mail settings set on Render; previously shared secrets rotated
- [ ] Atlas backups on, first own copy made, first restore test done
- [ ] Administrator set up with an authenticator; "Security check" in the admin settings is all green
- [ ] `SENTRY_DSN` set; a deliberate test error appears in Sentry with no personal data
- [ ] Uptime monitor on `/api/health` (alert on 503)
- [ ] One iPhone and one Android phone tested with a development build
