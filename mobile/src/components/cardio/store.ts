/** Persistence for an in-progress cardio session (survives the app being killed) plus a tiny "data changed" counter. */
import { loadPref, savePref } from '@/lib/storage';
import { ACTIVE_KEY, parseStoredActive, type ActiveCardio } from '@shared/utils/cardioClient';

const PREF_KEY = ACTIVE_KEY.replace(/[^a-z0-9_]/gi, '_');

export async function loadActiveSession(): Promise<ActiveCardio | null> {
  return parseStoredActive(await loadPref(PREF_KEY), Date.now());
}
export function saveActiveSession(s: ActiveCardio): Promise<void> {
  return savePref(PREF_KEY, JSON.stringify(s));
}
export function clearActiveSession(): Promise<void> {
  return savePref(PREF_KEY, null);
}

/** Bumped after a save or delete so the cardio home screen knows to reload when it regains focus. */
let version = 0;
export const cardioVersion = () => version;
export const bumpCardioVersion = () => {
  version += 1;
};
