/**
 * Deleting with a way back. The item disappears at once; the server is told a few seconds later, unless the person takes it back. Shared by the
 * website and the phone app. Pure logic: the clients show the message with its Undo button and bring their own requests.
 *
 * The server never sees a half-deleted state: anything else that is changed, and any list the item belongs to, waits until the deletion has been
 * sent. Leaving the app sends it straight away. If it fails, the item comes back and the person is told.
 */
export const UNDO_MS = 7000;

export interface Removal {
  /** Tells the server. `leaving`: the page is closing, so the request must outlive it. */
  commit: (o: { leaving: boolean }) => Promise<unknown>;
  /** Puts the item back on the screen: after Undo, or when the server refused. */
  restore: () => void;
  /** Called when the server refused or did not answer. The item has been put back. */
  failed?: (err: unknown) => void;
  /** Addresses whose answers contain this item. */
  affects: RegExp;
}
interface Waiting extends Removal { id: string; timer: ReturnType<typeof setTimeout> | null; left: number; since: number }

let waiting: Waiting[] = [];
const sending = new Set<Promise<void>>();
const listeners = new Set<() => void>();
let own = false; // true while a deletion starts its own request, which must not wait for itself
let seq = 0;
let ids: readonly string[] = [];
const tell = () => { ids = waiting.map((w) => w.id); listeners.forEach((l) => l()); };
const gone = (err: unknown) => (err as { status?: number } | null)?.status === 404;

export const pendingRemovals = (): readonly string[] => ids;
export function onRemovals(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

function take(id: string): Waiting | undefined {
  const w = waiting.find((x) => x.id === id);
  if (!w) return undefined;
  if (w.timer) clearTimeout(w.timer);
  waiting = waiting.filter((x) => x !== w);
  tell();
  return w;
}
function send(w: Waiting, leaving: boolean): Promise<void> {
  own = true;
  let request: Promise<unknown>;
  try { request = Promise.resolve(w.commit({ leaving })); } catch (e) { request = Promise.reject(e); } finally { own = false; }
  const p: Promise<void> = request.then(() => undefined, (err) => { if (!gone(err)) { w.restore(); w.failed?.(err); } }).finally(() => { sending.delete(p); });
  sending.add(p);
  return p;
}
const arm = (w: Waiting) => { w.since = Date.now(); w.timer = setTimeout(() => { const x = take(w.id); if (x) void send(x, false); }, w.left); };

/** Call after taking the item off the screen. Returns an id for the message with the Undo button. */
export function removeLater(r: Removal, ms = UNDO_MS): string {
  const w: Waiting = { ...r, id: `removal-${++seq}`, timer: null, left: ms, since: 0 };
  waiting = [...waiting, w];
  arm(w);
  tell();
  return w.id;
}
/** True when it was still in time. Without an id: the last one. */
export function undoRemoval(id: string | undefined = waiting.at(-1)?.id): boolean {
  const w = id ? take(id) : undefined;
  w?.restore();
  return !!w;
}
/** Somebody is reading the message: do not let it run out under their finger, pointer or screen reader. */
export function holdRemoval(id: string, hold: boolean): void {
  const w = waiting.find((x) => x.id === id);
  if (!w) return;
  if (hold && w.timer) { clearTimeout(w.timer); w.timer = null; w.left = Math.max(1500, w.left - (Date.now() - w.since)); }
  else if (!hold && !w.timer) arm(w);
}
/** Sends everything that is waiting now. */
export async function sendRemovals(leaving = false, only?: (r: Removal) => boolean): Promise<void> {
  const now = waiting.filter((w) => !only || only(w)).map((w) => take(w.id)!);
  now.forEach((w) => void send(w, leaving));
  await Promise.all([...sending]);
}
/** For the request function of a client: what has to be finished before this request may go. Null when nothing has to. */
export function beforeRequest(method: string, url: string): Promise<void> | null {
  if (own || (!waiting.length && !sending.size)) return null;
  const change = method !== 'GET' && method !== 'HEAD';
  if (change) return sendRemovals();
  if (waiting.some((w) => w.affects.test(url))) return sendRemovals(false, (r) => r.affects.test(url));
  return sending.size ? Promise.all([...sending]).then(() => undefined) : null;
}

/** Puts something into a list at a place (the one it had, or 0 for the top), unless it is there already. */
export const putBack = <T extends { id: string }>(list: readonly T[], item: T, at: number): T[] => (list.some((x) => x.id === item.id) ? [...list] : [...list.slice(0, Math.max(0, at)), item, ...list.slice(Math.max(0, at))]);
