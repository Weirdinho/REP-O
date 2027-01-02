/**
 * Back and forward on the website and in the installed web app.
 *
 * Every place in the app has an address and its own step in the browser's history. Something that lies on top of a place (a sheet, a menu, the
 * steps of a form) is a layer: it gets a step too, so Back closes it instead of leaving the place underneath. Without this, Back on Android closes
 * the app from anywhere, and a swipe from the edge on an iPhone leaves it.
 *
 * Nothing here knows about React. AppContext says what to do when a place is reached and what has to be asked first.
 */
export interface Place { tab: string; /** An exercise or a video opened inside that tab. */ id?: string }
/** What is stored with each step. `n` is its position, `s` how many layers are open there, `v` a signed-out screen. */
interface Step { rw: 1; n: number; s: number; v?: string }

const SLUG: Record<string, string> = { explore: 'videos', learn: 'supplements', pricing: 'subscription', profile: 'settings' };
const TABS = ['home', 'workouts', 'exercises', 'progress', 'coach', 'nutrition', 'cardio', 'community', 'notifications', 'explore', 'learn', 'pricing', 'profile'];
const TAB = Object.fromEntries(TABS.map((t) => [SLUG[t] ?? t, t]));
const WITH_ID = new Set(['exercises', 'explore']);

export const pathOf = (p: Place): string => (p.tab === 'home' ? '/app' : `/app/${SLUG[p.tab] ?? p.tab}${p.id && WITH_ID.has(p.tab) ? `/${encodeURIComponent(p.id)}` : ''}`);
/** The place an address stands for; null when it is not one of the app's. */
export function placeOf(pathname: string): Place | null {
  const [, app, slug, id, more] = pathname.replace(/\/+$/, '').split('/');
  if (app !== 'app' || more !== undefined) return null;
  if (!slug) return { tab: 'home' };
  const tab = Object.hasOwn(TAB, slug) ? TAB[slug] : undefined;
  if (!tab) return null;
  if (!id) return { tab };
  try { return WITH_ID.has(tab) ? { tab, id: decodeURIComponent(id) } : null; } catch { return null; }
}
export const samePlace = (a: Place | null, b: Place | null): boolean => !!a && !!b && a.tab === b.tab && (a.id ?? '') === (b.id ?? '');

interface Handlers {
  /** Show this place. `scroll`: where the person was on it. `back`: they came back to it. */
  show: (p: Place, scroll: number, back: boolean) => void;
  /** Show a signed-out screen (or, without a name, the first one). */
  showView: (v: string | undefined) => void;
  /** Something must be asked before leaving (a running workout, unsaved changes). Returns true when it holds the person here; `leave` goes on. */
  hold: (leave: () => void) => boolean;
}
let handlers: Handlers | null = null;
let now: Step = { rw: 1, n: 0, s: 0 };
/** Moves we made ourselves: the event they cause is not the person pressing Back. */
let own = 0;
const trail: Array<string | undefined> = [], scrolls: number[] = [];
const layers: Array<{ close: () => void }> = [];
/** This step was made for something that is over (a workout). The next place takes it. */
let spare = false;

const here = (): Place | null => placeOf(window.location.pathname) ?? (window.location.pathname === '/' ? { tab: 'home' } : null);
const isStep = (s: unknown): s is Step => (s as Step | null)?.rw === 1;
const jump = (by: number) => { if (by) { own += 1; window.history.go(by); } };
const write = (how: 'push' | 'replace', step: Step, path?: string) => { now = step; trail[step.n] = path ?? window.location.pathname; window.history[how === 'push' ? 'pushState' : 'replaceState'](step, '', path); };

function onPop(e: PopStateEvent): void {
  if (own > 0) { own -= 1; if (isStep(e.state)) now = e.state; return; }
  if (!handlers || !isStep(e.state)) return;
  const from = now, to = e.state, by = to.n - from.n, left = window.scrollY, target = here(); // the address has already changed
  const stay = () => jump(-by);
  // A layer closes; what is under it stays.
  if (by < 0 && layers.length > to.s && from.s > to.s) {
    now = to;
    for (let i = layers.length; i > to.s; i--) layers[i - 1]?.close();
    window.setTimeout(settle, 0); // one that refuses to close (it is saving) gets its step back
    return;
  }
  const go = () => {
    scrolls[from.n] = left; now = to;
    while (layers.length) layers.pop()?.close();
    if (to.v !== from.v) handlers?.showView(to.v);
    else if (!to.v && target) handlers?.show(target, scrolls[to.n] ?? 0, by < 0);
  };
  let asked = false;
  if (handlers.hold(() => { if (asked) { own += 1; window.history.go(by); go(); } })) { asked = true; stay(); return; }
  go();
}

/** Starts listening. `first` is where the person is now; the address is left alone when it already says so. */
export function startHistory(h: Handlers, first?: Place): () => void {
  handlers = h;
  window.history.scrollRestoration = 'manual';
  const old = window.history.state, n = isStep(old) ? old.n : 0;
  write('replace', { rw: 1, n, s: 0 }, first && !samePlace(first, here()) ? pathOf(first) : undefined);
  window.addEventListener('popstate', onPop);
  return () => { window.removeEventListener('popstate', onPop); handlers = null; };
}
/** Going somewhere. A step that only held a layer is taken over, so Back does not come past a closed menu. */
export function goTo(p: Place, how: 'push' | 'replace' = 'push'): void {
  if (!handlers) return;
  scrolls[now.n] = window.scrollY;
  const over = how === 'replace' || now.s > 0 || spare;
  spare = false;
  write(over ? 'replace' : 'push', { rw: 1, n: over ? now.n : now.n + 1, s: 0 }, pathOf(p));
}
/** The workout that had this step is over. Unless something else is opened right away, a step that repeats the one before it goes. */
export function leaveStep(): void {
  if (!handlers) return;
  spare = true;
  window.setTimeout(() => { if (spare && now.s === 0 && now.n > 0 && trail[now.n - 1] === trail[now.n]) jump(-1); spare = false; }, 0);
}
/** From the public page or the welcome screen to sign-in, which has no address of its own. */
export function goToView(v: string): void {
  if (handlers) write('push', { rw: 1, n: now.n + 1, s: 0, v });
}
/** Back from such a screen. False when it was the first one. */
export function closeView(): boolean {
  if (!handlers || !now.v) return false;
  window.history.back();
  return true;
}
/** Starts again after signing in or out: what was behind belongs to somebody else. */
export function startOver(path: string): void {
  layers.length = 0;
  if (handlers) write('replace', { rw: 1, n: now.n, s: 0 }, path);
}
/** One step back when the list this came from is right behind; otherwise false, and the caller opens the list. */
export function backTo(p: Place): boolean {
  if (!handlers || now.s > 0 || now.n === 0 || trail[now.n - 1] !== pathOf(p)) return false;
  window.history.back();
  return true;
}

// ---------- layers ----------
let timer = 0;
/** Brings the number of steps in line with the layers that are open. */
function settle(): void {
  if (!handlers) return;
  if (own > 0) { window.clearTimeout(timer); timer = window.setTimeout(settle, 30); return; } // a move is still on its way
  while (now.s < layers.length) write('push', { ...now, n: now.n + 1, s: now.s + 1 });
  if (now.s > layers.length) jump(layers.length - now.s);
}
/** To another site, such as the payment page. A step that is still being taken back would cancel the page load, so that is finished first. */
export function leaveFor(url: string, tries = 30): void {
  settle();
  if (own > 0 && tries > 0) window.setTimeout(() => leaveFor(url, tries - 1), 20);
  else window.location.assign(url);
}
/** Opens a layer; call the returned function when it is gone. `close` is called when the person presses Back. */
export function openLayer(close: () => void): () => void {
  const layer = { close };
  layers.push(layer);
  window.clearTimeout(timer); timer = window.setTimeout(settle, 0);
  return () => {
    const i = layers.indexOf(layer);
    if (i < 0) return;
    layers.splice(i, 1);
    // Afterwards: closing a menu by choosing something in it goes somewhere, which takes the step over.
    window.clearTimeout(timer); timer = window.setTimeout(settle, 0);
  };
}

/** Puts the page back where it was. The content may still be growing, so it keeps trying until it fits, the person scrolls, or a second is over. */
export function restoreScroll(y: number): void {
  const root = document.documentElement, until = performance.now() + 1200;
  window.scrollTo({ top: y, behavior: 'instant' });
  if (!y || window.scrollY >= y - 2) return;
  let stop = false;
  const end = () => { stop = true; for (const t of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(t, end); };
  for (const t of ['wheel', 'touchstart', 'keydown']) window.addEventListener(t, end, { passive: true, once: true });
  const again = () => {
    if (stop) return;
    if (root.scrollHeight - window.innerHeight >= y) window.scrollTo({ top: y, behavior: 'instant' });
    if (window.scrollY >= y - 2 || performance.now() > until) end(); else requestAnimationFrame(again);
  };
  requestAnimationFrame(again);
}
