# Backup and recovery

What is stored: everything lives in one MongoDB database (accounts, workouts, nutrition logs, payments, XP ledger). There are no user-uploaded files on disk; food photos are analysed and discarded. This document is a plan. Nothing in it has been run against your production cluster.

## Backups
1. **Use the managed service's backups.** On MongoDB Atlas, turn on Cloud Backup (continuous or daily snapshots) for the production cluster. Free shared clusters (M0) have no snapshot backups; use an M10 or higher for a paid product, or run the scheduled export below.
2. **Retention:** keep at least 7 daily and 4 weekly snapshots.
3. **Independent export (any plan):** run `mongodump --uri "$MONGODB_URI" --gzip --archive=repwise-$(date +%F).gz` from a trusted machine on a schedule and store the archive encrypted, outside the hosting account. The dump contains personal data, so treat it like the database.
4. **Never** commit dumps or connection strings.

## Recovery
| Situation | Action |
| --- | --- |
| Bad deploy | Redeploy the previous commit on Render. The release id on `/api/health` shows which commit is live. |
| Accidental data change | Restore a snapshot into a **new** cluster, compare, then copy only the affected collections back. Do not restore over production first. |
| Whole cluster lost | Create a cluster, restore the latest snapshot, set `MONGODB_URI` on Render, redeploy. Sessions survive when `JWT_SECRET` is unchanged. |
| Payment records | The `payments` collection plus Stripe and Paystack dashboards are the source of truth; after a restore, compare recent payments with the providers and re-run `/api/subscriptions/verify` for any missing grant. |

## Test the restore
A backup that has never been restored is not a backup. Once a quarter: restore the latest snapshot to a scratch cluster, boot the app against it with `MONGODB_DB` pointing to the scratch database, and run `node scripts/e2e-account.mjs`. Record the date and result here.

## Account deletion and backups
Deleted accounts remain in older snapshots until those expire. State the retention period in the privacy policy, and if a snapshot is restored, re-run the deletion queue (`resumePendingDeletions` runs at boot) so deleted accounts do not come back.

## Production checklist before launch
- [ ] `JWT_SECRET`, `ADMIN_PASSCODE`, `APP_URL`, mail settings set on Render; previously shared secrets rotated
- [ ] Atlas backups on; first restore test done
- [ ] `SENTRY_DSN` set; a deliberate test error appears in Sentry with no personal data
- [ ] Uptime monitor on `/api/health` (alert on 503)
- [ ] One iPhone and one Android phone tested with a development build
