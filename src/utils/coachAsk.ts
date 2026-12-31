/** Hands a question from another screen to the AI Coach. It is only filled in, never sent, so the person can edit it first. */
const KEY = 'repwise:coach-ask';
export const setCoachAsk = (q: string): void => { try { sessionStorage.setItem(KEY, q); } catch { /* the coach simply opens empty */ } };
/** Reading does not clear it: React may render a screen more than once before showing it. Clear it once the screen is up. */
export const peekCoachAsk = (): string => { try { return sessionStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const clearCoachAsk = (): void => { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } };

/** The screen the coach was opened from, so its opening questions can start with what the person was looking at. */
let from: string | undefined;
export const setCoachFrom = (screen: string | undefined): void => { from = screen; };
export const coachFrom = (): string | undefined => from;
