import test from 'node:test';
import assert from 'node:assert/strict';
import { isEasyPassword, passwordChecks, passwordProblem } from './password.ts';

test('the checklist shown on the forms agrees with the rule the server enforces', () => {
  for (const pw of ['', 'a', '1', 'abcdefgh', '12345678', 'abc123', 'abcd1234', 'Passw0rd123', '!!!!!!!!', 'p@ss w0rd', '\u00e9\u00e9\u00e9\u00e9\u00e9\u00e9\u00e91']) {
    assert.equal(passwordChecks(pw).every((c) => c.met) && !isEasyPassword(pw), passwordProblem(pw) === null, JSON.stringify(pw));
  }
});

test('passwords that are tried first are refused, ordinary ones are not', () => {
  for (const pw of ['Passw0rd123', 'password1', 'P@ssword2026', 'qwerty123', 'Qwertyuiop1', 'abcd1234', 'abc12345', 'iloveyou2', 'Chelsea2026', 'welcome1!', 'letmein99', 'aaaa1111', 'repwise2027', '123password', 'hello1hello']) assert.ok(isEasyPassword(pw), pw);
  for (const pw of ['Kestrel7Lift', 'green tram 4 lemons', 'mYd0gEatsRice', 'plantain-river-88', 'xk7Qp2vLm9', 'deadlift200kgsoon', 'Newpass456x', 'passion4cooking']) assert.ok(!isEasyPassword(pw), pw);
});
test('neither is the person\u2019s own name or address', () => {
  const who = { email: 'adaobi.eze@example.com', name: 'Adaobi Eze' };
  for (const pw of ['Adaobi1990', 'adaobieze1', 'Adaobi!2027']) assert.match(passwordProblem(pw, who) ?? '', /easy to guess/, pw);
  assert.equal(passwordProblem('Kestrel7Lift', who), null);
  assert.equal(passwordProblem('Kestrel7Lift', { email: 'li@example.com', name: 'Li Wu' }), null, 'short names are not looked for');
});
