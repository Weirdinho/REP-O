/**
 * Limits on guessing, by account as well as by address. An attacker with many addresses gets around a limit per address; a limit per account alone would let
 * anybody lock somebody else out. So: failures count against the account from wherever they come, and only people arriving from somewhere this account
 * has not been used before are held back by that.
 */
import type { Request } from 'express';
import { keyedHash } from '../auth.ts';
import { counter, network } from '../middleware/rateLimit.ts';
import { UserModel } from '../models/index.ts';
import { HttpError } from '../utils/http.ts';
import { logSecurity } from '../utils/log.ts';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const failures = {
  account: [counter('login-account', 20, 15 * MINUTE), counter('login-account-day', 100, DAY)],
  network: [counter('login-network', 60, 10 * MINUTE), counter('login-network-day', 400, DAY)],
};
const codes = [counter('reset-codes', 5, 60 * MINUTE), counter('reset-codes-day', 10, DAY)];
type Counter = ReturnType<typeof counter>;

const tooMany = (seconds: number, extra: Record<string, unknown> = {}) => {
  const min = Math.ceil(seconds / 60);
  return new HttpError(429, `Too many attempts. Try again in ${min < 90 ? `${min} minute${min === 1 ? '' : 's'}` : `${Math.ceil(min / 60)} hours`}.`, extra);
};
async function hitAll(list: Counter[], what: string): Promise<number> {
  const r = await Promise.all(list.map((c) => c.hit(what)));
  return Math.max(0, ...r.filter((x) => x.over).map((x) => x.seconds));
}
const undoAll = (list: Counter[], what: string) => Promise.all(list.map((c) => c.undo(what)));

const networkTag = (req: Request) => keyedHash('known-network', network(req)).slice(0, 32);
export const isKnownNetwork = (req: Request, known?: string[] | null): boolean => Boolean(known?.includes(networkTag(req)));
/** Kept as a keyed hash, the last five. It is never shown to anybody and says nothing about where a person was. */
export async function rememberNetwork(req: Request, userId: unknown, known?: string[] | null): Promise<void> {
  if (isKnownNetwork(req, known)) return;
  const tag = networkTag(req);
  await UserModel.updateOne({ _id: userId as string, knownNetworks: { $ne: tag } }, { $push: { knownNetworks: { $each: [tag], $slice: -5 } } }, { timestamps: false });
}

/** Counts the attempt before the password is looked at, so many at once cannot slip through. Call `passed` when it was right. */
export async function beginSignIn(req: Request, email: string, known?: string[] | null): Promise<{ passed: () => Promise<void> }> {
  const from = network(req), fromHere = await hitAll(failures.network, from);
  if (fromHere) { logSecurity('sign-in-blocked', req, { by: 'network' }); throw tooMany(fromHere); }
  const onAccount = await hitAll(failures.account, email);
  if (onAccount && !isKnownNetwork(req, known)) { logSecurity('sign-in-blocked', req, { by: 'account' }); throw tooMany(onAccount, { field: 'password' }); }
  return { passed: async () => void (await Promise.all([undoAll(failures.network, from), undoAll(failures.account, email)])) };
}
export const clearAccountFailures = (email: string) => Promise.all(failures.account.map((c) => c.clear(email)));

/** A wrong reset code counts like a wrong password for the address it came from. */
export async function beginReset(req: Request): Promise<{ passed: () => Promise<void> }> {
  const from = network(req), seconds = await hitAll(failures.network, from);
  if (seconds) { logSecurity('reset-blocked', req, { by: 'network' }); throw tooMany(seconds); }
  return { passed: async () => void (await undoAll(failures.network, from)) };
}
/** Every code allows five guesses, so the number of codes is what limits guessing. The same for addresses without an account. */
export async function beginResetCode(req: Request, email: string, known?: string[] | null): Promise<void> {
  const seconds = await hitAll(codes, email);
  if (seconds && !isKnownNetwork(req, known)) { logSecurity('reset-blocked', req, { by: 'account' }); throw tooMany(seconds); }
}
