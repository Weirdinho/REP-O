/** Finding something in the command menu by a few letters. Pure: the menu (components/CommandMenu) brings the list. */
export interface Findable { title: string; /** Other words people may type for it. */ words?: string }

const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
/** Letters in order with gaps, e.g. "bnch" in "bench". Only for three letters or more, otherwise nearly everything fits. */
const scattered = (needle: string, word: string): boolean => { if (needle.length < 3 || needle[0] !== word[0]) return false; let i = 0; for (const c of word) if (c === needle[i]) i++; return i === needle.length && word.length <= needle.length + 3; };

function wordScore(needle: string, hay: string[]): number {
  let best = 0;
  for (let i = 0; i < hay.length; i++) {
    const w = hay[i], s = w === needle ? 10 : w.startsWith(needle) ? 8 - Math.min(2, (w.length - needle.length) / 6) : needle.length > 2 && w.includes(needle) ? 4 : scattered(needle, w) ? 2 : 0;
    best = Math.max(best, s && s + (i === 0 ? 1 : 0));
  }
  return best;
}
/** 0 when it does not match: every word that was typed has to be found somewhere. Names count more than the other words. */
export function score(query: string, item: Findable): number {
  const needles = plain(query).split(' ').filter(Boolean);
  if (!needles.length) return 1;
  const title = plain(item.title).split(' '), words = plain(item.words ?? '').split(' ').filter(Boolean);
  let sum = 0;
  for (const n of needles) {
    const s = Math.max(wordScore(n, title) * 2, wordScore(n, words));
    if (!s) return 0;
    sum += s;
  }
  // The shorter of two equal matches is the more likely one.
  return sum / needles.length - Math.min(1.5, title.length * 0.12);
}
export function find<T extends Findable>(query: string, items: readonly T[], most = 50): T[] {
  return items.map((item, i) => ({ item, i, s: score(query, item) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, most).map((x) => x.item);
}
