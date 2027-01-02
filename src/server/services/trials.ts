/** One free trial per mailbox, also after the account was deleted. */
import { keyedHash } from '../auth.ts';
import { TrialClaimModel } from '../models/index.ts';

/** The mailbox behind an address: no "+tag", and for Gmail no dots, because those all arrive in the same place. */
export function mailbox(email: string): string {
  const at = email.lastIndexOf('@'), domain = email.slice(at + 1).toLowerCase().replace(/^googlemail\.com$/, 'gmail.com');
  let name = email.slice(0, at).toLowerCase().split('+')[0];
  if (domain === 'gmail.com') name = name.replace(/\./g, '');
  return `${name}@${domain}`;
}
const key = (email: string) => keyedHash('trial', mailbox(email));

/** True when this mailbox had none before. Taken in one step, so two sign-ups at once cannot both get it. */
export async function claimTrial(email: string): Promise<boolean> {
  try { await TrialClaimModel.create({ _id: key(email) }); return true; } catch (err) { if ((err as { code?: number }).code === 11000) return false; throw err; }
}
export const giveBackTrial = (email: string) => TrialClaimModel.deleteOne({ _id: key(email) });
/** For accounts that had their trial before this list existed. */
export const noteTrial = (email: string) => TrialClaimModel.updateOne({ _id: key(email) }, { $setOnInsert: { at: new Date() } }, { upsert: true });
