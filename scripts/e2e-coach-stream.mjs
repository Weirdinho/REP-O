// End-to-end checks for the live coach stream against scripts/mock-gemini.mjs (NOT the real Gemini API).
// Start the mock (node scripts/mock-gemini.mjs) and the server with GEMINI_API_KEY=<any 11+ chars>,
// GEMINI_API_BASE_URL=http://127.0.0.1:3998 and COACH_STREAM_IDLE_MS=1500, on a fresh test database.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
const MOCK = process.env.MOCK ?? 'http://127.0.0.1:3998';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };
let cookie = '';
const H = () => ({ 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) });
const call = async (method, path, body) => { const r = await fetch(BASE + path, { method, headers: H(), body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j }; };

/** Read the stream, recording when each event arrived. */
async function stream(message, conversationId = null, { abortAfterDeltas = 0 } = {}) {
  const ac = new AbortController();
  const t0 = Date.now();
  const res = await fetch(BASE + '/ai/coach/stream', { method: 'POST', headers: { ...H(), Accept: 'text/event-stream' }, body: JSON.stringify({ conversationId, message }), signal: ac.signal });
  const out = { status: res.status, type: res.headers.get('content-type'), events: [], text: '' };
  if (!res.ok || !String(out.type).includes('event-stream')) { out.json = await res.json().catch(() => null); return out; }
  const dec = new TextDecoder(); let buf = ''; let deltas = 0;
  try {
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) !== -1) {
        const raw = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(raw)?.[1]; const data = /^data: (.*)$/m.exec(raw)?.[1];
        if (!ev) continue;
        const d = JSON.parse(data);
        out.events.push({ ev, at: Date.now() - t0, d });
        if (ev === 'delta') { out.text += d.t; deltas++; if (abortAfterDeltas && deltas >= abortAfterDeltas) { ac.abort(); return out; } }
      }
    }
  } catch (e) { if (e.name !== 'AbortError') out.err = String(e); }
  return out;
}
const kinds = (o) => o.events.map((e) => e.ev);
const last = async () => (await fetch(MOCK + '/_last')).json();
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';

let r = await call('POST', '/auth/signup', { name: 'Stream Tester', email: `st${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup', r.j);

// Guards
let o = await fetch(BASE + '/ai/coach/stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); ok(o.status === 401 || o.status === 403, 'rejects an anonymous / header-less request', o.status);
o = await stream(''); ok(o.status === 400 && o.json?.error, 'an empty message is rejected before streaming starts (plain JSON error)', o);

// 1. Plain reply streams progressively
o = await stream('plain tell me something');
let deltas = o.events.filter((e) => e.ev === 'delta');
ok(o.status === 200 && String(o.type).includes('text/event-stream'), 'responds with an event stream', o.type);
ok(kinds(o)[0] === 'meta' && kinds(o).at(-1) === 'done', 'meta first, done last', kinds(o));
ok(deltas.length >= 2, 'more than one delta arrives', deltas.length);
ok(deltas.at(-1).at - deltas[0].at >= 200, 'deltas are spread over time (genuinely progressive, not one buffered write)', deltas.map((d) => d.at));
ok(o.text === 'Keep the load the same and add **one rep** per set.', 'streamed text equals the mock output', o.text);
const done = o.events.at(-1).d;
ok(done.conversation.messages.length === 2 && done.conversation.messages[1].content === o.text, 'saved conversation holds the full reply', done.conversation.messages);
ok(!done.conversation.messages[1].partial, 'a complete reply is not marked partial');
const convId = done.conversation.id;
ok(o.events[0].d.conversationId === convId, 'meta announces the conversation id used for saving');

// 2. Structured output via function call → validated fenced block, text around it preserved
o = await stream('plan please', convId);
ok(kinds(o).at(-1) === 'done', 'plan completes', kinds(o));
ok(o.text.includes('```repwise-workout') && o.text.includes('Incline Dumbbell Press'), 'workout function call is delivered as a validated block', o.text);
const fence = /```repwise-workout\n(.*)\n```/.exec(o.text);
const w = fence && JSON.parse(fence[1]);
ok(w && w.exercises.length === 2 && w.exercises[0].reps === '8–10' && w.exercises[0].restSec === 90, 'block content normalised and complete', w);
ok(o.text.indexOf('Push day') < o.text.indexOf('```repwise-workout') && o.text.indexOf('```repwise-workout') < o.text.indexOf('Tip:'), 'text before and after the block keeps its order');
let m = await last(); ok(m.tools.join() === 'show_workout', 'free members are only offered the workout tool (no macros tool)', m.tools);
ok(/show_workout/.test(m.system), 'system instruction explains the structured tool');

// 3. Invalid structured data is dropped, prose survives
o = await stream('badblock now', convId);
ok(kinds(o).at(-1) === 'done' && !o.text.includes('repwise-') && o.text.includes('Here you go') && o.text.includes('That is all.'), 'invalid block dropped, reply intact', o.text);

// 4. Gemini rejecting tools falls back to plain text, still streams
o = await stream('notools hello', convId);
ok(kinds(o).at(-1) === 'done' && o.text.length > 0, 'falls back to plain text when tools are rejected', kinds(o));
m = await last(); ok(m.tools.length === 0, 'the retry carried no tools', m);

// 5. Mid-stream upstream failure: partial saved + error event
o = await stream('midfail go', convId);
ok(kinds(o).includes('error') && !kinds(o).includes('done'), 'upstream failure ends with an error event', kinds(o));
ok(o.text === 'Part one of an answer that will never finish', 'what arrived before the failure was delivered', o.text);
r = await call('GET', '/ai/conversations');
let conv = r.j.conversations.find((c) => c.id === convId); let lastMsg = conv.messages.at(-1);
ok(lastMsg.partial === true && lastMsg.content.startsWith('Part one') && conv.messages.at(-2).role === 'user', 'partial reply saved with the athlete message and flagged', lastMsg);

// 6. Client stops mid-stream: server stops and still saves what arrived
const before = conv.messages.length;
o = await stream('slow please', convId, { abortAfterDeltas: 2 });
await new Promise((res) => setTimeout(res, 900));
r = await call('GET', '/ai/conversations'); conv = r.j.conversations.find((c) => c.id === convId); lastMsg = conv.messages.at(-1);
ok(conv.messages.length === before + 2 && lastMsg.partial === true && lastMsg.content.includes('First words arrive.'), 'a stopped reply is saved as partial', { n: conv.messages.length, lastMsg });

// 7. Idle upstream (no chunks) times out, partial saved, error code idle
o = await stream('stall now', convId);
const err = o.events.find((e) => e.ev === 'error');
ok(err && err.d.code === 'idle' && err.d.saved === true, 'a stalled model times out with a clear error', o.events.map((e) => e.ev));
ok(o.events.at(-1).at < 8000, 'timeout fires quickly (test uses a short idle limit)', o.events.at(-1).at);

// 8. Empty upstream answer
o = await stream('empty please');
ok(o.events.some((e) => e.ev === 'error' && e.d.code === 'empty'), 'an empty answer is reported, not shown as blank success', kinds(o));
r = await call('GET', '/ai/conversations');
ok(!r.j.conversations.some((c) => c.messages.some((x) => x.content === '')), 'nothing blank is saved');

// 9. Old non-streaming endpoint still works
r = await call('POST', '/ai/coach', { conversationId: null, message: 'plain classic' });
ok(r.s === 200 && r.j.reply.includes('one rep'), 'the original /coach endpoint still works', r.j);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
