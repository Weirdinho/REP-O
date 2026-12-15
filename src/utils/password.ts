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
