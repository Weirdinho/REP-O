/**
 * What this server can see about its own protection. Shown to full administrators (Settings) and, for anything that needs attention, written to the log
 * when the server starts. Says whether a value is set and strong enough, never what it is.
 */
import type { Request } from 'express';
import mongoose from 'mongoose';
import { jwtSecretSource } from '../auth.ts';
import { config, getMongoUri, isProduction } from '../config.ts';
import { AdminAccessModel } from '../models/index.ts';
import { getSetting } from '../repository.ts';
import { countAdministrators } from './adminAccess.ts';
import { clientIp, clientIpSource } from '../utils/network.ts';
import { isEmailConfigured } from './email.ts';

export interface SecurityItem { id: string; label: string; ok: boolean; note: string }

/** Roles of the database user that are wider than the app needs, or null when the server did not say. */
async function databaseRoles(): Promise<string[] | null> {
  try {
    const r: any = await mongoose.connection.db!.admin().command({ connectionStatus: 1 });
    return (r.authInfo?.authenticatedUserRoles ?? []).map((x: any) => `${x.role}@${x.db}`);
  } catch { return null; }
}
const TOO_WIDE = /^(root|atlasAdmin|dbOwner|userAdmin|clusterAdmin|dbAdminAnyDatabase|readWriteAnyDatabase|userAdminAnyDatabase|__system)@/;

export async function securityItems(): Promise<SecurityItem[]> {
  const uri = getMongoUri(), roles = await databaseRoles(), passcode = config.adminPasscode, live = (k: string) => !/^(sk|rk)_test_/.test(k);
  const claimed = Boolean(await getSetting<string>('admin_passcode_hash'));
  const [admins, second] = await Promise.all([countAdministrators(), AdminAccessModel.countDocuments({ confirmedAt: { $exists: true } })]);
  const item = (id: string, label: string, ok: boolean, good: string, bad: string): SecurityItem => ({ id, label, ok, note: ok ? good : bad });
  const wide = roles?.filter((r) => TOO_WIDE.test(r)) ?? [];
  return [
    item('mode', 'Production mode', isProduction, 'On.', 'This server runs in development mode. Set NODE_ENV to production.'),
    item('jwt', 'Session signing key', jwtSecretSource() === 'environment' && config.jwtSecret.length >= 32, 'Set in the environment.', config.jwtSecret ? 'JWT_SECRET is short. Use at least 32 random characters.' : 'JWT_SECRET is not set, so the key is kept in the database: anybody who can read the database could sign in as anyone. Set it in the environment (everybody signs in again once).'),
    item('passcode', 'Administrator passcode', passcode ? passcode.length >= 12 : claimed && !isProduction, 'Set.', passcode ? 'ADMIN_PASSCODE is short. Use at least 12 characters.' : 'ADMIN_PASSCODE is not set in the environment.'),
    item('admins', 'Administrators', admins > 0 && second >= Math.min(admins, 1), `${admins} with the role, ${second} with a second step set up.`, admins ? 'No administrator has a second step yet.' : 'Nobody has the administrator role yet. The first person to sign in with the passcode gets it.'),
    item('claim', 'Choosing the passcode in the browser', !config.allowAdminClaim || !isProduction, 'Off.', 'ALLOW_ADMIN_CLAIM is on. Remove it once ADMIN_PASSCODE is set.'),
    item('url', 'Public address', config.appUrl.startsWith('https://') || !isProduction, 'Set, with HTTPS.', config.appUrl ? 'APP_URL does not start with https://.' : 'APP_URL is not set, so links in emails and payment returns are built from the address in the request.'),
    item('email', 'Email', isEmailConfigured(), 'Can be sent.', 'Not set up: nobody can reset a password or confirm an address.'),
    item('db-auth', 'Database sign-in', /\/\/[^/@]+@/.test(uri), 'The connection uses a user name and password.', 'The database is used without a user name and password.'),
    item('db-tls', 'Database encryption', /^mongodb\+srv:/.test(uri) || /[?&](tls|ssl)=true/.test(uri), 'The connection is encrypted.', 'The connection to the database is not encrypted.'),
    item('db-role', 'Database permissions', roles !== null && roles.length > 0 && !wide.length, 'Only what the app needs.', roles === null ? 'The database did not say.' : wide.length ? `Wider than needed (${wide.map((r) => r.split('@')[0]).join(', ')}). Use a user with readWrite on this database only.` : 'The database does not check permissions.'),
    ...(config.stripeSecretKey ? [item('stripe', 'Stripe', Boolean(config.stripeWebhookSecret) && (live(config.stripeSecretKey) || !isProduction), 'Live key and webhook secret are set.', config.stripeWebhookSecret ? 'A test key is used in production.' : 'STRIPE_WEBHOOK_SECRET is missing: events from Stripe are refused.')] : []),
    ...(config.paystackSecretKey ? [item('paystack', 'Paystack', live(config.paystackSecretKey) || !isProduction, 'Live key is set.', 'A test key is used in production.')] : []),
    ...(config.revenueCatWebhookSecret ? [item('revenuecat', 'App store purchases', config.revenueCatWebhookSecret.length >= 20, 'Webhook secret is set.', 'REVENUECAT_WEBHOOK_SECRET is short. Use at least 20 random characters.')] : []),
    item('csp', 'Content security policy', !process.env.CSP_MODE?.trim() || !isProduction, 'Enforced.', 'CSP_MODE loosens the policy. Remove it when it is no longer needed.'),
  ];
}

/** The address this server sees for you. If it is not yours, limits treat different people as one. */
export const addressSeen = (req: Request) => ({ ip: clientIp(req), source: clientIpSource(req) });

export async function warnAtStart(): Promise<void> {
  if (!isProduction) return;
  for (const i of (await securityItems()).filter((x) => !x.ok)) console.warn(`[security-check] ${i.label}: ${i.note}`);
}
