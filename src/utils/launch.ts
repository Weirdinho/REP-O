/** How REPWISE was opened, and the launch splash (markup and styles are in index.html so it can paint before any script). */

const media = (q: string): boolean => {
  try {
    return window.matchMedia(q).matches;
  } catch {
    return false;
  }
};

/** Opened from its Home Screen (or desktop) icon. */
export const isInstalled = (): boolean =>
  typeof window !== 'undefined' && (media('(display-mode: standalone)') || (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

const isPhone = (): boolean => typeof window !== 'undefined' && media('(hover: none) and (pointer: coarse)');

/** True when this is the app rather than the public website: installed, or the /app address. */
export const isAppEntry = (): boolean =>
  typeof window !== 'undefined' && (isInstalled() || window.location.pathname === '/app' || window.location.pathname.startsWith('/app/'));

/** The mobile app: installed, or /app on a phone or tablet. It launches splash -> sign-in or Today, with no landing page in between. */
export const isMobileApp = (): boolean => isInstalled() || (isAppEntry() && isPhone());

/** The first screen for someone who is signed out. */
export const signedOutView = (): 'auth' | 'appwelcome' | 'welcome' => (isMobileApp() ? 'auth' : isAppEntry() ? 'appwelcome' : 'welcome');

/** Takes away the ready-made copy of a public page (scripts/prerender.mjs) once the live one stands behind it, or at once when it is not wanted. */
function dropPrerendered(): void {
  document.documentElement.classList.remove('prerendered');
  document.getElementById('prerendered')?.remove();
}

/** Installed apps get the splash from CSS straight away; this adds it for /app opened in a phone browser. */
export function showSplash(): void {
  if (isMobileApp()) document.documentElement.classList.add('app-launch');
  // The installed app never shows a public page, whatever address it was opened with.
  if (isInstalled()) dropPrerendered();
}

/** Called once the destination is on screen. Fades like the native splash. */
export function dismissSplash(): void {
  dropPrerendered();
  const el = document.getElementById('app-splash');
  if (!el || el.classList.contains('done')) return;
  el.classList.add('done');
  window.setTimeout(() => el.remove(), 300);
}
