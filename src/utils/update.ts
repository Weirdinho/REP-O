/**
 * A tab that was open during a deploy asks for files that are gone. Reloading once gets the new version; saved drafts survive a reload.
 * Only for somebody who is waiting for the file: what is fetched quietly beforehand must never reload the page under their hands.
 */
const KEY = 'repwise:reloaded-for-update';
let quiet = 0;

/** False when it was already tried a moment ago: then the error screen explains. */
export function reloadForUpdate(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
/** Fetches something nobody asked for yet. A failure stays between us; when it is really needed it is asked for again. */
export function quietly(load: () => Promise<unknown>): Promise<void> {
  quiet++;
  return load().then(() => undefined, () => undefined).finally(() => { quiet--; });
}
/** For a page somebody opens: a missing file reloads the app instead of showing an error. */
export function needed<T>(load: () => Promise<T>): Promise<T> {
  return load().catch((err) => { if (/dynamically imported|module script|preload/i.test(String((err as Error)?.message ?? err)) && reloadForUpdate()) return new Promise<T>(() => undefined); throw err; });
}
/** Every other piece of code that is loaded when it is needed. */
export function watchForUpdate(): void {
  window.addEventListener('vite:preloadError', (event) => { if (!quiet && reloadForUpdate()) event.preventDefault(); });
}
