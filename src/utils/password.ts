/** Password rule shared by the sign-up forms and the server: 8+ characters with letters and numbers, and not one of the first that an attacker tries. */
export const PASSWORD_HINT = 'At least 8 characters, with letters and numbers';

// The words behind the most used passwords, and those closest at hand for somebody using this app.
const WORDS = new Set(('password passwort passord pass qwerty qwertyuiop qwert asdf asdfgh asdfghjkl zxcvbn zxcvbnm qazwsx abc abcd abcde abcdef abcdefg abcdefgh welcome letmein admin administrator root user guest test tester login secret ' +
  'iloveyou loveyou love lovely monkey dragon sunshine princess master football baseball basketball soccer superman batman spiderman pokemon starwars michael jordan jessica ashley charlie daniel computer internet google facebook instagram ' +
  'whatever trustno freedom hello hellohello shadow killer summer winter spring autumn january december monday friday blessed blessing jesus godisgood godislove jesuslovesme mother father family money success forever chelsea arsenal liverpool ' +
  'barcelona realmadrid manchester manutd nigeria naija lagos abuja africa repwise repo fitness workout gym gymrat training strong stronger health muscle bodybuilding').split(' '));
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };
const letters = (v: string) => v.toLowerCase().replace(/[^a-z]/g, '');

/** A well-known word with a few numbers around it, the same thing over and over, or the person's own name or address. */
export function isEasyPassword(password: string, who: { email?: string; name?: string } = {}): boolean {
  const low = password.toLowerCase(), plain = low.replace(/^[^a-z0-9@$!]+|[^a-z0-9@$!]+$/g, '');
  const core = (v: string) => v.replace(/[013457@$!]/g, (c) => LEET[c]).replace(/[^a-z]/g, '');
  // "Passw0rd123!": once without the numbers around it, once with them read as letters.
  const bases = [core(plain.replace(/^[\d\W_]+|[\d\W_]+$/g, '')), letters(plain), core(plain)];
  if (bases.some((b) => WORDS.has(b) || (b.length >= 6 && b.length % 2 === 0 && WORDS.has(b.slice(0, b.length / 2)) && b.startsWith(b.slice(b.length / 2))))) return true;
  if (new Set(low).size <= 4) return true; // aaaa1111, abab1212
  const own = [who.email?.split('@')[0], ...(who.name ?? '').split(/\s+/)].map((v) => letters(v ?? '')).filter((v) => v.length >= 4);
  const rest = letters(low);
  return own.some((v) => rest === v || (rest.includes(v) && rest.length - v.length <= 2));
}

export function passwordProblem(password: string, who?: { email?: string; name?: string }): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain both letters and numbers.';
  }
  if (isEasyPassword(password, who)) return 'That password is easy to guess. Three words you can remember and a number work well.';
  return null;
}

/** The same rule, split into parts so a form can show which ones are still missing. Whether a password is easy to guess is only said when it is sent. */
export function passwordChecks(password: string): Array<{ id: 'length' | 'letter' | 'number'; label: string; met: boolean }> {
  return [
    { id: 'length', label: '8+ characters', met: password.length >= 8 },
    { id: 'letter', label: 'A letter', met: /[A-Za-z]/.test(password) },
    { id: 'number', label: 'A number', met: /[0-9]/.test(password) },
  ];
}
