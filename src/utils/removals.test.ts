import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beforeRequest, holdRemoval, pendingRemovals, putBack, removeLater, sendRemovals, undoRemoval } from './removals.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const item = (o: { fail?: unknown; affects?: RegExp } = {}) => { const log: string[] = []; return { log, r: { affects: o.affects ?? /^\/api\/plans/, restore: () => log.push('back'), failed: () => log.push('failed'), commit: async ({ leaving }: { leaving: boolean }) => { log.push(leaving ? 'sent, leaving' : 'sent'); if (o.fail) throw o.fail; } } }; };

test('undone in time, the server never hears of it', async () => {
  const a = item(), id = removeLater(a.r, 20);
  assert.deepEqual(pendingRemovals(), [id]);
  assert.equal(undoRemoval(id), true);
  await wait(40);
  assert.deepEqual(a.log, ['back']);
  assert.equal(undoRemoval(id), false, 'only once');
});
test('left alone, it is sent once', async () => {
  const a = item(); removeLater(a.r, 10);
  await wait(40); await sendRemovals();
  assert.deepEqual(a.log, ['sent']); assert.deepEqual(pendingRemovals(), []);
});
test('refused or unreachable: the item comes back and the person is told; already gone counts as done', async () => {
  const a = item({ fail: Object.assign(new Error('x'), { status: 500 }) }); removeLater(a.r, 5); await wait(25);
  assert.deepEqual(a.log, ['sent', 'back', 'failed']);
  const b = item({ fail: Object.assign(new Error('x'), { status: 404 }) }); removeLater(b.r, 5); await wait(25);
  assert.deepEqual(b.log, ['sent']);
});
test('a change waits for the deletion, and so does a list with the item in it; other pages do not', async () => {
  const a = item(); removeLater(a.r, 5000);
  assert.equal(beforeRequest('GET', '/api/nutrition/log'), null);
  assert.deepEqual(a.log, []);
  await beforeRequest('GET', '/api/plans');
  assert.deepEqual(a.log, ['sent']);
  const b = item(); removeLater(b.r, 5000);
  await beforeRequest('POST', '/api/nutrition/log');
  assert.deepEqual(b.log, ['sent']);
});
test('the deletion does not wait for itself', async () => {
  let inner: unknown = 'unset';
  removeLater({ affects: /x/, restore() {}, commit: async () => { inner = beforeRequest('DELETE', '/api/plans/1'); } }, 5000);
  await sendRemovals();
  assert.equal(inner, null);
});
test('while somebody is reading the message it does not run out', async () => {
  const a = item(), id = removeLater(a.r, 20);
  holdRemoval(id, true); await wait(50);
  assert.deepEqual(a.log, []);
  assert.equal(undoRemoval(id), true);
});
test('closing the app sends everything that waits', async () => {
  const a = item(), b = item({ affects: /y/ }); removeLater(a.r, 5000); removeLater(b.r, 5000);
  await sendRemovals(true);
  assert.deepEqual([a.log, b.log], [['sent, leaving'], ['sent, leaving']]);
});

test('something comes back to its place, and never twice', () => {
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], without = l.filter((x) => x.id !== 'b');
  assert.deepEqual(putBack(without, { id: 'b' }, 1), l);
  assert.deepEqual(putBack(l, { id: 'b' }, 0), l, 'already there');
  assert.deepEqual(putBack(without, { id: 'n' }, 0).map((x) => x.id), ['n', 'a', 'c']);
  assert.deepEqual(putBack([{ id: 'a' }], { id: 'z' }, 9).map((x) => x.id), ['a', 'z'], 'the list became shorter meanwhile');
  assert.deepEqual(putBack([{ id: 'a' }], { id: 'z' }, -1).map((x) => x.id), ['z', 'a']);
});
