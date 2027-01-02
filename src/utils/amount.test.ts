import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TappedAmount, type Level } from './amount.ts';

const rig = (start: number) => { const seen: number[] = [], sent: number[] = [], failed: number[] = []; let open: Array<(ok: boolean) => void> = [], server = start; const a = new TappedAmount({ ml: start, goalMl: 2500 }, { send: (d) => { sent.push(d); return new Promise<Level>((res, rej) => open.push((ok) => (ok ? res({ ml: (server += d), goalMl: 2500 }) : rej(new Error('no'))))); }, show: (l) => seen.push(l.ml), failed: (_e, lost) => failed.push(lost) }); return { a, seen, sent, failed, answer: async (ok = true) => { open.shift()?.(ok); await new Promise((r) => setTimeout(r, 1)); }, server: () => server }; };

test('every tap shows at once; taps made while waiting go together', async () => {
  const r = rig(500);
  r.a.add(250); r.a.add(250); r.a.add(500);
  assert.deepEqual(r.seen, [750, 1000, 1500]); assert.deepEqual(r.sent, [250]);
  await r.answer(); assert.deepEqual(r.sent, [250, 750]); assert.equal(r.a.shown.ml, 1500);
  await r.answer(); assert.deepEqual([r.server(), r.a.shown.ml], [1500, 1500]);
});
test('never below nothing, and an undo of nothing is not sent', async () => {
  const r = rig(100); r.a.add(-250); assert.equal(r.a.shown.ml, 0); assert.deepEqual(r.sent, [-100]);
  await r.answer(); r.a.add(-250); assert.equal(r.sent.length, 1);
});
test('a failure takes back exactly what was lost, and the next tap works', async () => {
  const r = rig(0); r.a.add(250); r.a.add(500); await r.answer(false);
  assert.deepEqual([r.a.shown.ml, r.failed], [0, [750]]);
  r.a.add(750); await r.answer(); assert.equal(r.server(), 750);
});
test('news from the server keeps taps that are still on their way', async () => {
  const r = rig(0); r.a.add(250); r.a.learn({ ml: 1000, goalMl: 3000 });
  assert.deepEqual(r.a.shown, { ml: 1250, goalMl: 3000 });
});
