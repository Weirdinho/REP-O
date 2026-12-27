/** Consent choice shared by web and native. Pure helpers; each platform persists the value its own way. */
export type ConsentChoice = 'granted' | 'denied' | null;

export const CONSENT_KEY = 'repwise_consent_v1';

export function parseConsent(raw: string | null | undefined): ConsentChoice {
  return raw === 'granted' || raw === 'denied' ? raw : null;
}

/** Random anonymous id for a device before sign-in. */
export function newAnonymousId(random: () => number = Math.random, now: () => number = Date.now): string {
  const part = () => Math.floor(random() * 0xffffffff).toString(16).padStart(8, '0');
  return `anon-${now().toString(36)}-${part()}${part()}`;
}
