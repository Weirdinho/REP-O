import test from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser } from './sse.ts';
import { streamCoach } from './coachStream.ts';

const enc = new TextEncoder();
const sseResponse = (parts: string[], opts: { delay?: number; hang?: boolean; status?: number; type?: string; signal?: AbortSignal } = {}) => {
  const stream = new ReadableStream({
    async start(c) {
      for (const p of parts) {
        if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay));
        c.enqueue(enc.encode(p));
      }
      if (opts.hang) await new Promise((_, rej) => opts.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      else c.close();
    },
  });
  return new Response(stream, { status: opts.status ?? 200, headers: { 'content-type': opts.type ?? 'text/event-stream' } });
};
const ev = (e: string, d: unknown) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
const run = (fetchImpl: any, extra: Record<string, unknown> = {}) => {
  const got = { deltas: [] as string[], meta: null as any, done: null as any };
  const p = streamCoach({ fetchImpl, url: '/x', headers: {}, body: { conversationId: null, message: 'hi' }, onMeta: (m) => (got.meta = m), onDelta: (t) => got.deltas.push(t), onDone: (d) => (got.done = d), ...extra });
  return { got, p };
};

test('SSE parser: split chunks, CRLF, comments, multi-line data', () => {
  const seen: Array<[string, string]> = [];
  const p = createSseParser((e) => seen.push([e.event, e.data]));
  p.feed('event: delta\r\nda');
  p.feed('ta: {"t":"a"}\r\n\r\n: ping\n\nevent: delta\ndata: l1\ndata: l2\n\ndata: bare\n\n');
  assert.deepEqual(seen, [['delta', '{"t":"a"}'], ['delta', 'l1\nl2'], ['message', 'bare']]);
});

test('delivers meta, ordered deltas and done; handles events split across chunks', async () => {
  const wire = ev('meta', { conversationId: 'c1', title: 'T' }) + ev('delta', { t: 'Hel' }) + ev('delta', { t: 'lo' }) + ev('done', { conversation: { id: 'c1' } });
  const cut = [wire.slice(0, 30), wire.slice(30, 90), wire.slice(90)];
  const { got, p } = run(async () => sseResponse(cut));
  assert.deepEqual(await p, { ok: true });
  assert.deepEqual(got.deltas, ['Hel', 'lo']);
  assert.equal(got.meta.conversationId, 'c1');
  assert.equal(got.done.conversation.id, 'c1');
});

test('a connection that closes before done is an interrupted (network) failure with partial info', async () => {
  const { got, p } = run(async () => sseResponse([ev('delta', { t: 'part' })]));
  const r = await p;
  assert.ok(!r.ok && r.failure.kind === 'network' && r.failure.partial === true);
  assert.deepEqual(got.deltas, ['part']);
});

test('server error events surface their message', async () => {
  const { p } = run(async () => sseResponse([ev('delta', { t: 'x' }), ev('error', { code: 'idle', message: 'too slow' })]));
  const r = await p;
  assert.ok(!r.ok && r.failure.kind === 'server' && r.failure.message === 'too slow' && r.failure.partial);
});

test('HTTP errors before streaming: message and data preserved; 404 means unsupported', async () => {
  let r = await run(async () => new Response(JSON.stringify({ error: 'Slow down', configured: false }), { status: 429 })).p;
  assert.ok(!r.ok && r.failure.kind === 'http' && r.failure.status === 429 && r.failure.message === 'Slow down' && r.failure.data?.configured === false);
  r = await run(async () => new Response('nope', { status: 404 })).p;
  assert.ok(!r.ok && r.failure.kind === 'unsupported');
  r = await run(async () => new Response('{"ok":1}', { status: 200, headers: { 'content-type': 'application/json' } })).p;
  assert.ok(!r.ok && r.failure.kind === 'unsupported', 'a 200 that is not an event stream (buffering proxy) falls back');
});

test('cancel stops reading and reports cancelled, keeping partial info', async () => {
  const ac = new AbortController();
  const { p } = run(async (_u: string, init: any) => sseResponse([ev('delta', { t: 'a' })], { hang: true, signal: init.signal }), { signal: ac.signal });
  setTimeout(() => ac.abort(), 40);
  const r = await p;
  assert.ok(!r.ok && r.failure.kind === 'cancelled' && r.failure.partial);
  assert.ok(!(await run(async () => sseResponse([]), { signal: AbortSignal.abort() }).p).ok);
});

test('idle timeout fires when nothing (not even a heartbeat) arrives', async () => {
  const { p } = run(async (_u: string, init: any) => sseResponse([ev('delta', { t: 'a' })], { hang: true, signal: init.signal }), { idleMs: 80 });
  const r = await p;
  assert.ok(!r.ok && r.failure.kind === 'timeout' && r.failure.partial);
});

test('heartbeat comments keep a slow-but-alive stream open', async () => {
  const parts = [': ping\n\n', ': ping\n\n', ': ping\n\n', ev('delta', { t: 'ok' }), ev('done', { conversation: {} })];
  const { got, p } = run(async () => sseResponse(parts, { delay: 50 }), { idleMs: 120 });
  assert.deepEqual(await p, { ok: true });
  assert.deepEqual(got.deltas, ['ok']);
});

test('network failures and malformed events do not crash the stream', async () => {
  let r = await run(async () => { throw new TypeError('fetch failed'); }).p;
  assert.ok(!r.ok && r.failure.kind === 'network' && !r.failure.partial);
  const { got, p } = run(async () => sseResponse(['event: delta\ndata: {broken\n\n', ev('delta', { t: 'fine' }), ev('done', { conversation: {} })]));
  assert.deepEqual(await p, { ok: true });
  assert.deepEqual(got.deltas, ['fine']);
});
