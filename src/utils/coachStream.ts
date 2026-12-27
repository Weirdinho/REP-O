import { createSseParser } from './sse.ts';

/**
 * Client side of the coach's live reply stream (POST /api/ai/coach/stream). One implementation serves the
 * web app (window.fetch) and the native app (expo/fetch), which differ only in the fetch function, the base
 * URL and the auth headers they pass in.
 */

export interface CoachMeta {
  conversationId: string;
  title: string;
}
export interface CoachDone {
  conversation: unknown;
  capabilities?: { nutrition?: boolean };
}
export type CoachFailureKind = 'http' | 'network' | 'timeout' | 'server' | 'cancelled' | 'unsupported';
export interface CoachFailure {
  kind: CoachFailureKind;
  message: string;
  status?: number;
  data?: Record<string, unknown>;
  /** True when some of the reply had already arrived. */
  partial: boolean;
}
export type CoachStreamResult = { ok: true } | { ok: false; failure: CoachFailure };

export interface CoachStreamOptions {
  fetchImpl: (url: string, init: any) => Promise<any>;
  url: string;
  headers: Record<string, string>;
  body: { conversationId: string | null; message: string };
  signal?: AbortSignal;
  /** No bytes at all (not even a heartbeat) for this long counts as a dead connection. */
  idleMs?: number;
  onMeta?: (m: CoachMeta) => void;
  onDelta: (text: string) => void;
  onDone: (d: CoachDone) => void;
}

export async function streamCoach(opts: CoachStreamOptions): Promise<CoachStreamResult> {
  const controller = new AbortController();
  let timedOut = false;
  let received = false;
  let finished = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.idleMs ?? 45_000);
  };
  const onAbort = () => controller.abort();
  if (opts.signal?.aborted) return { ok: false, failure: { kind: 'cancelled', message: 'Stopped.', partial: false } };
  opts.signal?.addEventListener('abort', onAbort);
  const fail = (f: Omit<CoachFailure, 'partial'>): CoachStreamResult => ({ ok: false, failure: { ...f, partial: received } });

  let serverError: { message: string; code?: string } | null = null;
  try {
    arm();
    const res = await opts.fetchImpl(opts.url, {
      method: 'POST',
      headers: { ...opts.headers, Accept: 'text/event-stream', 'Content-Type': 'application/json' },
      body: JSON.stringify(opts.body),
      signal: controller.signal,
    });
    const type = String(res.headers?.get?.('content-type') ?? '');
    if (!res.ok) {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(await res.text());
      } catch {
        /* not JSON */
      }
      return fail({ kind: res.status === 404 || res.status === 405 ? 'unsupported' : 'http', status: res.status, data, message: String(data.error || `Request failed (${res.status})`) });
    }
    if (!type.includes('text/event-stream') || !res.body?.getReader) return fail({ kind: 'unsupported', message: 'Live replies are not supported here.' });

    const parser = createSseParser((e) => {
      try {
        const data = JSON.parse(e.data);
        if (e.event === 'meta') opts.onMeta?.(data as CoachMeta);
        else if (e.event === 'delta' && typeof data.t === 'string' && data.t) {
          received = true;
          opts.onDelta(data.t);
        } else if (e.event === 'done') {
          finished = true;
          opts.onDone(data as CoachDone);
        } else if (e.event === 'error') serverError = { message: String(data.message || 'REPWISE AI stopped responding.'), code: data.code };
      } catch {
        /* ignore a malformed event; the stream continues */
      }
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm();
      parser.feed(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    if (finished) return { ok: true };
    if (timedOut) return fail({ kind: 'timeout', message: 'REPWISE AI took too long to respond.' });
    if (opts.signal?.aborted || (err as { name?: string })?.name === 'AbortError') return fail({ kind: 'cancelled', message: 'Stopped.' });
    return fail({ kind: 'network', message: 'The connection was interrupted.' });
  } finally {
    if (idle) clearTimeout(idle);
    opts.signal?.removeEventListener('abort', onAbort);
  }
  if (serverError) return fail({ kind: 'server', message: (serverError as { message: string }).message });
  if (!finished) return fail({ kind: 'network', message: 'The connection was interrupted.' });
  return { ok: true };
}
