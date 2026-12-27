# Live coach replies

`POST /api/ai/coach/stream` streams the coach's answer as Server-Sent Events while Gemini generates it
(`generateContentStream`). The original `POST /api/ai/coach` still exists and is the client fallback when a
connection cannot stream (for example a proxy that buffers responses).

Events: `meta` (conversation id), `delta` (`{t}` text), `done` (saved conversation), `error` (`{code,message,saved}`).
A `: ping` comment is sent every 15 s.

Saving: the athlete message and the reply are saved when the stream ends. If the reply is stopped, times out
(`COACH_STREAM_IDLE_MS`, `COACH_STREAM_MAX_MS`), Gemini fails mid-way or the client disconnects, whatever arrived is
saved with `partial: true`. Nothing is saved if no text arrived.

Structured cards: the coach declares two Gemini functions, `show_workout` and `show_macros` (macros only for Pro
members who have logged nutrition data). Calls are validated (`src/utils/coachBlocks.ts`) and stored inside the reply as a
fenced block (```repwise-workout```). Clients validate again and render cards; an invalid block is dropped and the prose
remains. If Gemini rejects tools for a model, the reply falls back to plain text for 10 minutes.

Testing without Google: `node scripts/mock-gemini.mjs`, then start the server with `GEMINI_API_KEY=<any 11+ chars>`,
`GEMINI_API_BASE_URL=http://127.0.0.1:3998`, `COACH_STREAM_IDLE_MS=1500`, and run `node scripts/e2e-coach-stream.mjs`.
This exercises REPWISE's pipeline only; it is not proof that the real Gemini API behaves the same.
