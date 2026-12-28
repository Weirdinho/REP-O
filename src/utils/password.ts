/** Password rule shared by the sign-up form and the server: 8+ characters with letters and numbers. */
export const PASSWORD_HINT = 'At least 8 characters, with letters and numbers';

export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain both letters and numbers.';
  }
  return null;
}

/** The same rule, split into parts so a form can show which ones are still missing. All met <=> passwordProblem() is null (up to the length cap). */
export function passwordChecks(password: string): Array<{ id: 'length' | 'letter' | 'number'; label: string; met: boolean }> {
  return [
    { id: 'length', label: '8+ characters', met: password.length >= 8 },
    { id: 'letter', label: 'A letter', met: /[A-Za-z]/.test(password) },
    { id: 'number', label: 'A number', met: /[0-9]/.test(password) },
  ];
}
