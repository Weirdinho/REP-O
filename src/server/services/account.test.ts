import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { NOT_PLAIN_USER_DATA, USER_DATA } from './account.ts';

test('every model is classified for export and deletion', () => {
  const registered = new Set(USER_DATA.map((c) => c.model.modelName));
  const excluded = new Set<string>(NOT_PLAIN_USER_DATA);
  const unclassified = mongoose.modelNames().filter((n) => !registered.has(n) && !excluded.has(n));
  assert.deepEqual(unclassified, [], `Add these models to USER_DATA (or NOT_PLAIN_USER_DATA with a reason): ${unclassified.join(', ')}`);
});

test('registered owner fields exist on their schemas', () => {
  for (const c of USER_DATA) {
    if (c.ownerField === 'userId') assert.ok(c.model.schema.path('userId'), `${c.key} has no userId field`);
  }
  const keys = USER_DATA.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length, 'duplicate keys');
});

test('models with a userId field are always registered', () => {
  const registered = new Set(USER_DATA.map((c) => c.model.modelName));
  for (const name of mongoose.modelNames()) {
    const model = mongoose.model(name);
    if (model.schema.path('userId') && !(NOT_PLAIN_USER_DATA as readonly string[]).includes(name)) assert.ok(registered.has(name), `${name} stores userId but is not in USER_DATA`);
  }
});
