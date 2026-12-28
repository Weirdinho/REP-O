import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordChecks, passwordProblem } from './password.ts';

test('the checklist shown on the forms agrees with the rule the server enforces', () => {
  for (const pw of ['', 'a', '1', 'abcdefgh', '12345678', 'abc123', 'abcd1234', 'Passw0rd123', '!!!!!!!!', 'p@ss w0rd', '\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e91']) {
    assert.equal(passwordChecks(pw).every((c) => c.met), passwordProblem(pw) === null, JSON.stringify(pw));
  }
});
