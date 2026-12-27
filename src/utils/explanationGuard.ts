const numbersIn = (t: string) => (t.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));

/** True when every number in `text` also appears in `context`: an AI rewrite may not invent or change numbers. */
export function numbersComeFrom(text: string, context: string): boolean {
  const allowed = new Set(numbersIn(context));
  return numbersIn(text).every((n) => allowed.has(n));
}
