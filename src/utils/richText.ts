/**
 * Safe rich-text parser for REPWISE AI replies. Shared by the web app and the native app so both
 * render the same structure.
 *
 * - Input is untrusted model output. The parser only ever produces a typed tree (never HTML), so a
 *   renderer built on React / React Native text nodes cannot be made to execute anything.
 * - It tolerates incomplete input (a reply that is still arriving): unclosed `**`, a half-typed link,
 *   an unterminated code fence or a table with no separator yet all resolve to sensible output, and
 *   formatting characters are never surfaced as literal text.
 * - Recognisable fitness patterns (sets x reps, rest, load, RPE, percentages, macros, energy) become
 *   `metric` nodes; lists of exercise prescriptions and macro lines are flagged so the renderer can
 *   show cards instead of bullets. Nothing is invented: every value comes from the reply text.
 */

import { wt } from './units.ts';
import { parseFenceBody, restLabel, type MacrosBlock, type WorkoutBlock } from './coachBlocks.ts';

export type MetricKind = 'sets' | 'rest' | 'load' | 'rpe' | 'percent' | 'macro' | 'energy';

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'metric'; kind: MetricKind; v: string }
  | { t: 'br' };

export interface ExerciseCard {
  name: string;
  /** sets x reps, rest, load, RPE chips pulled out of the item. */
  metrics: Array<{ kind: MetricKind; v: string }>;
  note: Inline[];
  /** Muscle groups, only from structured coach output. */
  muscles?: string[];
}

export interface MacroLine {
  label: string;
  value: number;
  unit: string;
  target?: number;
}

export interface ListItem {
  inline: Inline[];
  children: Block[];
  card?: ExerciseCard;
  macro?: MacroLine;
}

export type CalloutKind = 'tip' | 'note' | 'warning' | 'takeaway';

export type Block =
  | { t: 'heading'; level: 1 | 2 | 3 | 4; c: Inline[]; id: string }
  | { t: 'p'; c: Inline[] }
  | { t: 'list'; ordered: boolean; start: number; variant: 'bullets' | 'steps' | 'exercises' | 'macros'; items: ListItem[] }
  | { t: 'table'; head: Inline[][]; align: Array<'left' | 'right' | 'center'>; rows: Inline[][][] }
  | { t: 'callout'; kind: CalloutKind; title?: string; c: Block[] }
  | { t: 'code'; lang: string; v: string; open: boolean }
  | { t: 'chips'; label: string; items: string[] }
  | { t: 'hr' };

export interface RichDoc {
  blocks: Block[];
  headings: Array<{ id: string; level: number; text: string }>;
}

const MAX_CHARS = 30_000;
const MAX_DEPTH = 4;
const MAX_ROWS = 60;
const MAX_COLS = 8;

/* ───────────────────────────── helpers ───────────────────────────── */

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
export const safeHref = (raw: string): string | null => {
  const href = raw.trim();
  if (!href || href.length > 2000) return null;
  // Strip control characters/whitespace tricks such as "java\nscript:".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s]/.test(href)) return null;
  return SAFE_HREF.test(href) ? href : null;
};

export const inlineText = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      switch (n.t) {
        case 'text':
        case 'code':
        case 'metric':
          return n.v;
        case 'br':
          return ' ';
        default:
          return inlineText(n.c);
      }
    })
    .join('');

/* ───────────────────────── metric detection ───────────────────────── */

const RANGE = String.raw`\d{1,3}(?:\s?[-–]\s?\d{1,3})?`;
const METRIC_SOURCES: Array<[MetricKind, string]> = [
  ['sets', String.raw`\b\d{1,2}\s?(?:[x×]|sets?\s+(?:of|x|×))\s?${RANGE}(?:\s?reps?)?(?![\w/])`],
  ['sets', String.raw`\b\d{1,2}\s?sets?(?![\w])`],
  ['sets', String.raw`\b${RANGE}\s?reps?(?![\w])`],
  ['rest', String.raw`\b${RANGE}\s?(?:sec(?:onds?)?|secs|min(?:ute)?s?)\s+rest\b|\brest:?\s+(?:of\s+)?${RANGE}\s?(?:sec(?:onds?)?|secs|min(?:ute)?s?)\b`],
  ['rpe', String.raw`\bRPE\s?\d(?:\.\d)?(?:\s?[-–]\s?\d(?:\.\d)?)?\b`],
  ['macro', String.raw`\b\d{1,4}(?:\.\d+)?\s?g(?:rams?)?\s+(?:of\s+)?(?:protein|carbs?|carbohydrates?|fat|fibre|fiber)\b`],
  ['energy', String.raw`\b\d{1,2}(?:,\d{3})?\d{0,3}\s?(?:kcal|calories)\b`],
  ['load', String.raw`\b\d{1,4}(?:\.\d+)?\s?(?:kgs?|lbs?)\b`],
  ['percent', String.raw`\b\d{1,3}(?:\.\d+)?\s?%`],
];
const METRIC_RE = new RegExp(METRIC_SOURCES.map(([, s]) => `(${s})`).join('|'), 'gi');

/** Normalise the way a metric is displayed ("3x8" → "3 × 8", "80kg" → "80 kg", "45 %" → "45%"). */
export const metricDisplay = (kind: MetricKind, raw: string): string => {
  let s = raw.trim().replace(/\s+/g, ' ');
  s = s.replace(/\s?[-–]\s?/g, '–');
  if (kind === 'sets') {
    s = s.replace(/^(\d+)\s?sets?\s+(?:of|x|×)\s?/i, '$1 × ').replace(/^(\d+)\s?[x×]\s?/i, '$1 × ');
    s = s.replace(/\s?reps?$/i, ' reps');
  } else if (kind === 'load') {
    s = s.replace(/^([\d.]+)\s?(kgs?|lbs?)$/i, (_m, n, u) => `${n} ${String(u).toLowerCase().replace(/^kgs$/, 'kg')}`);
  } else if (kind === 'percent') {
    s = s.replace(/\s?%$/, '%');
  } else if (kind === 'rpe') {
    s = s.replace(/^rpe\s?/i, 'RPE ');
  } else if (kind === 'energy') {
    s = s.replace(/\s?calories$/i, ' kcal').replace(/\s?kcal$/i, ' kcal');
  }
  return s;
};

const withMetrics = (text: string): Inline[] => {
  if (!text) return [];
  const out: Inline[] = [];
  let last = 0;
  METRIC_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = METRIC_RE.exec(text))) {
    if (m[0].length === 0) {
      METRIC_RE.lastIndex++;
      continue;
    }
    const gi = m.findIndex((g, i) => i > 0 && g !== undefined);
    const kind = METRIC_SOURCES[gi - 1][0];
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) });
    out.push({ t: 'metric', kind, v: metricDisplay(kind, m[0]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) });
  return out;
};

/* ───────────────────────── inline parsing ───────────────────────── */

const PUNCT = /[\\`*_{}[\]()#+\-.!|~>]/;
const isAlnum = (ch: string | undefined) => !!ch && /[\p{L}\p{N}]/u.test(ch);
const isSpace = (ch: string | undefined) => !ch || /\s/.test(ch);

export const parseInline = (src: string, depth = 0): Inline[] => {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) {
      // Soft line breaks become explicit breaks so chat-style replies keep their line structure.
      const parts = buf.split('\n');
      parts.forEach((part, i) => {
        if (i > 0) out.push({ t: 'br' });
        out.push(...withMetrics(part));
      });
      buf = '';
    }
  };
  const nest = (inner: string): Inline[] => (depth >= 4 ? [{ t: 'text', v: inner }] : parseInline(inner, depth + 1));

  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === '\\' && next && PUNCT.test(next)) {
      buf += next;
      i += 2;
      continue;
    }

    if (ch === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ t: 'code', v: src.slice(i + 1, end) });
        i = end + 1;
      } else {
        i += 1; // dangling tick (still streaming): drop it
      }
      continue;
    }

    if ((ch === '*' && next === '*') || (ch === '_' && next === '_' && !isAlnum(src[i - 1]))) {
      const delim = ch + ch;
      const end = src.indexOf(delim, i + 2);
      const inner = end === -1 ? src.slice(i + 2) : src.slice(i + 2, end);
      flush();
      if (inner.trim()) out.push({ t: 'strong', c: nest(inner) });
      i = end === -1 ? src.length : end + 2;
      // Swallow any stray run of the same marker ("****").
      while (src[i] === ch) i++;
      continue;
    }

    if (ch === '~' && next === '~') {
      i += 2;
      continue;
    }

    if (ch === '*' && !isSpace(next) && !isAlnum(src[i - 1])) {
      let end = -1;
      for (let j = i + 1; j < src.length; j++) {
        if (src[j] === '*' && src[j + 1] !== '*' && src[j - 1] !== '*' && !isSpace(src[j - 1])) {
          end = j;
          break;
        }
      }
      const inner = end === -1 ? src.slice(i + 1) : src.slice(i + 1, end);
      flush();
      if (inner.trim()) out.push({ t: 'em', c: nest(inner) });
      i = end === -1 ? src.length : end + 1;
      continue;
    }

    if (ch === '_' && !isSpace(next) && !isAlnum(src[i - 1]) && next !== '_') {
      let end = -1;
      for (let j = i + 1; j < src.length; j++) {
        if (src[j] === '_' && !isAlnum(src[j + 1]) && !isSpace(src[j - 1])) {
          end = j;
          break;
        }
      }
      if (end !== -1) {
        flush();
        out.push({ t: 'em', c: nest(src.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }

    if (ch === '[') {
      const m = /^\[([^\]]*)\]\(\s*([^)\s]*)(?:\s+"[^"]*")?\s*\)/.exec(src.slice(i));
      if (m) {
        flush();
        const href = safeHref(m[2]);
        const label = m[1].trim() || m[2];
        out.push(href ? { t: 'link', href, c: nest(label) } : { t: 'text', v: label });
        i += m[0].length;
        continue;
      }
      // Partial link at the end of a streaming reply: show just the label.
      const partial = /^\[([^\]]*)(?:\]\([^)]*)?$/.exec(src.slice(i));
      if (partial) {
        buf += partial[1];
        i = src.length;
        continue;
      }
    }

    if (ch === 'h' && (src.startsWith('http://', i) || src.startsWith('https://', i))) {
      const m = /^https?:\/\/[^\s<>]+/.exec(src.slice(i))!;
      const url = m[0].replace(/[.,;:!?)\]]+$/, '');
      const href = safeHref(url);
      if (href) {
        flush();
        out.push({ t: 'link', href, c: [{ t: 'text', v: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }] });
        i += url.length;
        continue;
      }
    }

    if (ch === '<') {
      const m = /^<br\s*\/?>/i.exec(src.slice(i));
      if (m) {
        buf += '\n';
        i += m[0].length;
        continue;
      }
    }

    buf += ch;
    i++;
  }
  flush();
  return mergeText(out);
};

const mergeText = (nodes: Inline[]): Inline[] => {
  const out: Inline[] = [];
  for (const n of nodes) {
    const prev = out[out.length - 1];
    if (n.t === 'text' && prev?.t === 'text') prev.v += n.v;
    else out.push(n);
  }
  return out;
};

/* ───────────────────────── block parsing ───────────────────────── */

const FENCE = /^\s{0,3}(```|~~~)\s*([\w+-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HEADING_EMPTY = /^\s{0,3}#{1,6}\s*$/;
const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST = /^(\s*)([-*+•–]|\d{1,3}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/;

const isTableLine = (l: string) => /^\s*\|/.test(l) || (l.includes('|') && l.split('|').length >= 3);
const isSeparator = (l: string) => l.includes('|') && SEPARATOR.test(l) && l.includes('-');

const splitRow = (line: string): string[] => {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (s[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
};

const startsBlock = (l: string, nextLine?: string) =>
  FENCE.test(l) ||
  HEADING.test(l) ||
  HEADING_EMPTY.test(l) ||
  HR.test(l) ||
  LIST.test(l) ||
  QUOTE.test(l) ||
  (isTableLine(l) && !!nextLine && isSeparator(nextLine));

const CALLOUT_LABELS: Array<[RegExp, CalloutKind, string]> = [
  [/^(?:pro\s+)?tip$/i, 'tip', 'Tip'],
  [/^(?:key\s+)?takeaways?$/i, 'takeaway', 'Key takeaway'],
  [/^(?:the\s+)?bottom\s+line$/i, 'takeaway', 'Bottom line'],
  [/^recommendation$/i, 'takeaway', 'Recommendation'],
  [/^(?:my\s+)?(?:quick\s+)?(?:suggestion|advice)$/i, 'takeaway', 'Recommendation'],
  [/^(?:note|important|heads[- ]up|remember)$/i, 'note', 'Note'],
  [/^(?:warning|caution|safety(?:\s+note)?|watch\s+out)$/i, 'warning', 'Safety'],
];
const calloutFor = (label: string): { kind: CalloutKind; title: string } | null => {
  const l = label.replace(/[:：\s]+$/, '').trim();
  for (const [re, kind, title] of CALLOUT_LABELS) if (re.test(l)) return { kind, title };
  return null;
};

const FACT_LABELS = /^(primary muscles?|secondary muscles?|muscles? (?:worked|targeted)|target muscles?|equipment(?: needed)?)$/i;

let headingSeq = 0;

const parseBlocks = (lines: string[], depth: number, ctx: { headings: RichDoc['headings'] }): Block[] => {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    let m = FENCE.exec(line);
    if (m) {
      const fence = m[1];
      const body: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        if (lines[i].trim().startsWith(fence)) {
          closed = true;
          i++;
          break;
        }
        body.push(lines[i++]);
      }
      const structured = parseFenceBody(m[2], body.join('\n'));
      if (structured) {
        blocks.push(...structuredBlocks(structured.kind, structured.block, ctx));
        continue;
      }
      // Unfinished or invalid structured blocks are never shown as raw JSON.
      if (m[2] === 'repwise-workout' || m[2] === 'repwise-macros') continue;
      // A closing fence that is still arriving ("``") is not code.
      if (!closed && /^\s*[`~]{1,2}$/.test(body[body.length - 1] ?? '')) body.pop();
      blocks.push({ t: 'code', lang: m[2] || '', v: body.join('\n'), open: !closed });
      continue;
    }

    if (HEADING_EMPTY.test(line)) {
      i++; // a lone "##" while the heading text is still arriving
      continue;
    }
    m = HEADING.exec(line);
    if (m) {
      const level = Math.min(Math.max(m[1].length, 1), 4) as 1 | 2 | 3 | 4;
      const c = parseInline(m[2].replace(/\*\*|__/g, ''));
      const id = `h-${headingSeq++ % 1_000_000}`;
      blocks.push({ t: 'heading', level, c, id });
      if (level <= 3 && depth === 0) ctx.headings.push({ id, level, text: inlineText(c) });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ t: 'hr' });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(QUOTE.exec(lines[i++])![1]);
      let kind: CalloutKind = 'note';
      let title: string | undefined;
      const tag = /^\[!(\w+)\]\s*(.*)$/.exec(body[0] ?? '');
      if (tag) {
        const k = tag[1].toLowerCase();
        kind = k === 'tip' ? 'tip' : k === 'warning' || k === 'caution' ? 'warning' : k === 'important' ? 'takeaway' : 'note';
        title = { tip: 'Tip', warning: 'Safety', takeaway: 'Key takeaway', note: 'Note' }[kind];
        body[0] = tag[2];
      }
      const inner = depth >= MAX_DEPTH ? [{ t: 'p', c: parseInline(body.join('\n')) } as Block] : parseBlocks(body, depth + 1, ctx);
      blocks.push({ t: 'callout', kind, title, c: inner });
      continue;
    }

    if (isTableLine(line) && (isSeparator(lines[i + 1] ?? '') || /^\s*\|/.test(line))) {
      const hasSep = isSeparator(lines[i + 1] ?? '');
      const rowsRaw: string[] = [line];
      let j = i + (hasSep ? 2 : 1);
      while (j < lines.length && lines[j].trim() && isTableLine(lines[j]) && !isSeparator(lines[j])) rowsRaw.push(lines[j++]);
      const head = splitRow(rowsRaw[0]).slice(0, MAX_COLS);
      const cols = head.length;
      const align = (hasSep ? splitRow(lines[i + 1]) : []).slice(0, cols).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left')) as Array<'left' | 'right' | 'center'>;
      while (align.length < cols) align.push('left');
      const rows = rowsRaw.slice(1, MAX_ROWS + 1).map((r) => {
        const cells = splitRow(r);
        if (cells.length > cols) cells.splice(cols - 1, cells.length - cols + 1, cells.slice(cols - 1).join(' '));
        while (cells.length < cols) cells.push('');
        return cells.map((c) => parseInline(c));
      });
      blocks.push({ t: 'table', head: head.map((h) => parseInline(h.replace(/\*\*|__/g, ''))), align, rows });
      i = j;
      continue;
    }

    if (LIST.test(line)) {
      const flat: Array<{ indent: number; ordered: boolean; num: number; text: string; extra: string[] }> = [];
      while (i < lines.length) {
        const lm = LIST.exec(lines[i]);
        if (lm) {
          const ordered = /\d/.test(lm[2]);
          flat.push({ indent: lm[1].replace(/\t/g, '    ').length, ordered, num: ordered ? parseInt(lm[2], 10) : 1, text: lm[3], extra: [] });
          i++;
          continue;
        }
        if (!lines[i].trim()) {
          // A blank line only continues the list when another item follows.
          let k = i + 1;
          while (k < lines.length && !lines[k].trim()) k++;
          if (k < lines.length && LIST.test(lines[k])) {
            i = k;
            continue;
          }
          break;
        }
        if (/^\s+\S/.test(lines[i]) && flat.length && !startsBlock(lines[i], lines[i + 1])) {
          flat[flat.length - 1].extra.push(lines[i].trim());
          i++;
          continue;
        }
        break;
      }
      blocks.push(...buildLists(flat, depth, ctx));
      continue;
    }

    // Paragraph
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i], lines[i + 1]))) para.push(lines[i++]);
    blocks.push(...paragraphBlocks(para.map((p) => p.trim()).join('\n')));
  }
  return blocks;
};

const paragraphBlocks = (text: string): Block[] => {
  const inline = parseInline(text);
  if (inline.length === 0) return [];

  // A paragraph that is only bold text acts as a sub-heading ("**Warm-up**" / "**Warm-up:**").
  if (inline.length === 1 && inline[0].t === 'strong' && !text.includes('\n')) {
    const label = inlineText(inline[0].c).trim();
    const callout = calloutFor(label);
    if (!callout && label.length <= 70) return [{ t: 'heading', level: 4, c: parseInline(label.replace(/[:：]\s*$/, '')), id: `h-${headingSeq++ % 1_000_000}` }];
  }

  // "**Tip:** text" or "Tip: text" at the start of a paragraph becomes a callout.
  const first = inline[0];
  let label = '';
  let rest: Inline[] = inline;
  if (first.t === 'strong') {
    label = inlineText(first.c).trim();
    rest = inline.slice(1);
    const tail = rest[0];
    if (tail?.t === 'text' && /^[:：]/.test(tail.v)) rest = [{ t: 'text', v: tail.v.replace(/^[:：]\s*/, '') }, ...rest.slice(1)];
  } else if (first.t === 'text') {
    const m = /^([A-Za-z][A-Za-z ]{2,22}?)\s*[:：]\s*(.*)$/s.exec(first.v);
    if (m) {
      label = m[1];
      rest = [{ t: 'text', v: m[2] }, ...inline.slice(1)];
    }
  }
  const co = label ? calloutFor(label) : null;
  if (co) {
    const body = rest.filter((n, idx) => !(idx === 0 && n.t === 'text' && !n.v.trim()));
    return [{ t: 'callout', kind: co.kind, title: co.title, c: body.length ? [{ t: 'p', c: trimLeadingBreaks(body) }] : [] }];
  }

  // "Primary muscles: chest, triceps" → chips.
  const plain = inlineText(inline).trim();
  const fm = /^([A-Za-z ]{6,24}):\s*(.+)$/.exec(plain);
  if (fm && FACT_LABELS.test(fm[1].trim()) && !text.includes('\n')) {
    const items = fm[2].split(/,|;|\band\b|&/).map((s) => s.trim().replace(/\.$/, '')).filter(Boolean);
    if (items.length >= 1 && items.length <= 8 && items.every((s) => s.length <= 32)) return [{ t: 'chips', label: fm[1].trim().replace(/^./, (c) => c.toUpperCase()), items }];
  }
  return [{ t: 'p', c: inline }];
};

const trimLeadingBreaks = (nodes: Inline[]): Inline[] => {
  const out = [...nodes];
  while (out[0]?.t === 'br') out.shift();
  return out;
};

const buildLists = (
  flat: Array<{ indent: number; ordered: boolean; num: number; text: string; extra: string[] }>,
  depth: number,
  ctx: { headings: RichDoc['headings'] },
): Block[] => {
  if (!flat.length) return [];
  const base = Math.min(...flat.map((f) => f.indent));
  const out: Block[] = [];
  let idx = 0;
  // Top-level items are those at the base indent (±1 to forgive sloppy spacing); deeper lines nest.
  while (idx < flat.length) {
    const ordered = flat[idx].ordered;
    const start = flat[idx].num;
    const items: ListItem[] = [];
    const groupStart = idx;
    while (idx < flat.length && flat[idx].ordered === ordered && (idx === groupStart || flat[idx].indent <= base + 1)) {
      const cur = flat[idx++];
      const sub: typeof flat = [];
      while (idx < flat.length && flat[idx].indent > base + 1) sub.push(flat[idx++]);
      const text = [cur.text, ...cur.extra].join('\n');
      items.push({
        inline: parseInline(text),
        children: sub.length && depth < MAX_DEPTH ? buildLists(sub, depth + 1, ctx) : [],
      });
    }
    out.push(classifyList(ordered, start, items));
  }
  return out;
};

/* ───────────────── exercise / macro list classification ───────────────── */

const MACRO_LABELS: Record<string, string> = {
  calories: 'Calories', kcal: 'Calories', energy: 'Calories', protein: 'Protein', carb: 'Carbs', carbs: 'Carbs', carbohydrates: 'Carbs',
  fat: 'Fat', fats: 'Fat', fibre: 'Fibre', fiber: 'Fibre', sugar: 'Sugar', sodium: 'Sodium',
};
const MACRO_RE = /^(calories|kcal|energy|protein|carbs?|carbohydrates|fats?|fib(?:re|er)|sugar|sodium)\s*[:\-–—]\s*~?(\d[\d,]*(?:\.\d+)?)\s*(kcal|cal|calories|g|mg)?(?:\s*(?:\/|of|out of)\s*~?(\d[\d,]*(?:\.\d+)?)\s*(?:kcal|cal|calories|g|mg)?)?/i;

const macroLine = (item: ListItem): MacroLine | undefined => {
  const m = MACRO_RE.exec(inlineText(item.inline).trim().replace(/^\W+/, ''));
  if (!m) return undefined;
  const key = m[1].toLowerCase();
  const label = MACRO_LABELS[key] ?? m[1];
  const num = (s: string) => parseFloat(s.replace(/,/g, ''));
  const unit = m[3] ? (/^cal/i.test(m[3]) || /kcal/i.test(m[3]) ? 'kcal' : m[3].toLowerCase()) : label === 'Calories' ? 'kcal' : label === 'Sodium' ? 'mg' : 'g';
  const value = num(m[2]);
  const target = m[4] ? num(m[4]) : undefined;
  if (!Number.isFinite(value)) return undefined;
  return { label, value, unit, target: target && target > 0 ? target : undefined };
};

const CARD_KINDS: MetricKind[] = ['sets', 'rest', 'load', 'rpe'];

const exerciseCard = (item: ListItem): ExerciseCard | undefined => {
  const nodes = item.inline;
  if (!nodes.some((n) => n.t === 'metric' && n.kind === 'sets')) return undefined;
  let name = '';
  let rest: Inline[] = nodes;
  if (nodes[0]?.t === 'strong') {
    name = inlineText(nodes[0].c).replace(/[:：\s]+$/, '').trim();
    rest = nodes.slice(1);
  } else if (nodes[0]?.t === 'text') {
    const m = /^([^:—–\-(]{2,48}?)\s*(?:[:—–]|\s-\s|\()/.exec(nodes[0].v);
    if (m) {
      name = m[1].trim();
      const cut = nodes[0].v.indexOf(m[0]) + m[1].length;
      rest = [{ t: 'text', v: nodes[0].v.slice(cut) }, ...nodes.slice(1)];
    }
  }
  if (!name && nodes[0]?.t === 'text' && nodes[1]?.t === 'metric' && nodes[1].kind === 'sets' && /^[A-Za-z][A-Za-z' -]{2,40}\s*$/.test(nodes[0].v)) {
    // "Barbell Squat 3x8": the name is the plain text right before the first sets metric.
    name = nodes[0].v.trim();
    rest = nodes.slice(1);
  }
  if (!name || name.length > 60 || !/[A-Za-z]/.test(name) || name.split(/\s+/).length > 7) return undefined;
  const metrics: ExerciseCard['metrics'] = [];
  const seen = new Set<string>();
  const strip = (arr: Inline[]): Inline[] =>
    arr.flatMap((n): Inline[] => {
      if (n.t === 'metric' && CARD_KINDS.includes(n.kind)) {
        const key = `${n.kind}:${n.v}`;
        if (!seen.has(key)) {
          seen.add(key);
          metrics.push({ kind: n.kind, v: n.v });
        }
        return [];
      }
      if (n.t === 'strong' || n.t === 'em') return [{ ...n, c: strip(n.c) }];
      return [n];
    });
  const stripped = strip(rest);
  if (!metrics.some((x) => x.kind === 'sets')) return undefined;
  return { name, metrics, note: tidyNote(stripped) };
};

/** Remove the separators and empty brackets that are left behind once metrics are pulled out. */
const tidyNote = (nodes: Inline[]): Inline[] => {
  const out = mergeText(nodes.map((n) => ({ ...n })) as Inline[]);
  const first = out[0];
  if (first?.t === 'text') first.v = first.v.replace(/^[\s,;:—–\-·)(]+/, '');
  const last = out[out.length - 1];
  if (last?.t === 'text') last.v = last.v.replace(/[\s,;:—–\-·(]+$/, '');
  for (const n of out) if (n.t === 'text') n.v = n.v.replace(/\(\s*[,;·\s]*\)/g, '').replace(/\s*[,;]\s*(?=[,;])/g, '').replace(/\s{2,}/g, ' ');
  return out.filter((n) => !(n.t === 'text' && !/[\p{L}\p{N}]/u.test(n.v))).map((n, i, arr) => (n.t === 'text' && i === 0 ? { ...n, v: n.v.trimStart() } : n.t === 'text' && i === arr.length - 1 ? { ...n, v: n.v.trimEnd() } : n));
};

const classifyList = (ordered: boolean, start: number, items: ListItem[]): Block => {
  const withCards = items.map((it) => ({ it, card: exerciseCard(it) }));
  const cardCount = withCards.filter((x) => x.card).length;
  if (items.length >= 2 && cardCount >= 2 && cardCount / items.length >= 0.6) {
    withCards.forEach((x) => {
      if (x.card) x.it.card = x.card;
    });
    return { t: 'list', ordered, start, variant: 'exercises', items };
  }
  const macros = items.map((it) => ({ it, m: macroLine(it) }));
  const macroCount = macros.filter((x) => x.m).length;
  if (!ordered && macroCount >= 3 && macroCount === items.length) {
    macros.forEach((x) => {
      x.it.macro = x.m;
    });
    return { t: 'list', ordered, start, variant: 'macros', items };
  }
  return { t: 'list', ordered, start, variant: ordered && items.length >= 2 ? 'steps' : 'bullets', items };
};

/* ───────────────────────────── entry points ───────────────────────────── */

export const parseRichText = (input: string): RichDoc => {
  const src = String(input ?? '').slice(0, MAX_CHARS).replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
  const ctx: { headings: RichDoc['headings'] } = { headings: [] };
  headingSeq = 0;
  let blocks: Block[] = [];
  try {
    blocks = parseBlocks(src.split('\n'), 0, ctx);
  } catch {
    // Never let an unexpected shape stop a reply from showing: fall back to plain paragraphs.
    blocks = src.split(/\n{2,}/).filter((s) => s.trim()).map((s) => ({ t: 'p', c: [{ t: 'text', v: s.replace(/[*_`#]/g, '') }] }) as Block);
  }
  return { blocks, headings: ctx.headings };
};

/** Plain text of a document (no formatting characters). Used for accessibility labels, copy and tests. */
export const richTextToPlain = (doc: RichDoc | Block[]): string => {
  const blocks = Array.isArray(doc) ? doc : doc.blocks;
  const out: string[] = [];
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      switch (b.t) {
        case 'heading':
        case 'p':
          out.push(inlineText(b.c));
          break;
        case 'list':
          b.items.forEach((it) => {
            out.push(it.card ? `${it.card.name} ${it.card.metrics.map((m) => m.v).join(' ')}` : it.macro ? `${it.macro.label}: ${it.macro.value} ${it.macro.unit}` : inlineText(it.inline));
            walk(it.children);
          });
          break;
        case 'table':
          out.push(b.head.map(inlineText).join(' | '));
          b.rows.forEach((r) => out.push(r.map(inlineText).join(' | ')));
          break;
        case 'callout':
          if (b.title) out.push(b.title);
          walk(b.c);
          break;
        case 'code':
          out.push(b.v);
          break;
        case 'chips':
          out.push(`${b.label}: ${b.items.join(', ')}`);
          break;
        default:
          break;
      }
    }
  };
  walk(blocks);
  return out.join('\n');
};

/* ───────────────────── structured coach blocks → regular blocks ───────────────────── */

function structuredBlocks(kind: 'workout' | 'macros', block: WorkoutBlock | MacrosBlock, ctx: { headings: RichDoc['headings'] }): Block[] {
  if (kind === 'macros') {
    const items: ListItem[] = (block as MacrosBlock).items.map((i) => ({
      inline: [{ t: 'text', v: `${i.label}: ${i.value} ${i.unit}` }],
      children: [],
      macro: { label: i.label, value: i.value, unit: i.unit, target: i.target },
    }));
    return [{ t: 'list', ordered: false, start: 1, variant: 'macros', items }];
  }
  const w = block as WorkoutBlock;
  const out: Block[] = [];
  if (w.title) {
    const id = `h-${headingSeq++ % 1_000_000}`;
    out.push({ t: 'heading', level: 3, c: [{ t: 'text', v: w.title }], id });
    ctx.headings.push({ id, level: 3, text: w.title });
  }
  const items: ListItem[] = w.exercises.map((e) => {
    const metrics: ExerciseCard['metrics'] = [];
    if (e.sets && e.reps) metrics.push({ kind: 'sets', v: `${e.sets} × ${e.reps}` });
    else if (e.sets) metrics.push({ kind: 'sets', v: `${e.sets} sets` });
    else if (e.reps) metrics.push({ kind: 'sets', v: `${e.reps} reps` });
    if (e.weightKg !== undefined) metrics.push({ kind: 'load', v: wt(e.weightKg) });
    if (e.restSec !== undefined) metrics.push({ kind: 'rest', v: restLabel(e.restSec) });
    if (e.rpe !== undefined) metrics.push({ kind: 'rpe', v: `RPE ${e.rpe}` });
    return { inline: [], children: [], card: { name: e.name, metrics, note: e.note ? [{ t: 'text', v: e.note }] : [], muscles: e.muscles } };
  });
  out.push({ t: 'list', ordered: true, start: 1, variant: 'exercises', items });
  if (w.notes) out.push({ t: 'callout', kind: 'note', title: 'Coach note', c: [{ t: 'p', c: [{ t: 'text', v: w.notes }] }] });
  return out;
}

/* ───────────────────────────── outline / copy ───────────────────────────── */

/** A compact section outline is only useful for long, multi-section replies. */
export const outlineWorthy = (doc: RichDoc): boolean => doc.headings.length >= 3 && richTextToPlain(doc).length >= 900;

const itemText = (it: ListItem): string => {
  if (it.card) {
    const head = [it.card.name, it.card.metrics.map((m) => m.v).join(' · ')].filter(Boolean).join(' — ');
    const extra = [it.card.muscles?.length ? `Muscles: ${it.card.muscles.join(', ')}` : '', inlineToText(it.card.note)].filter(Boolean).join('. ');
    return extra ? `${head}\n${extra}` : head;
  }
  if (it.macro) {
    const m = it.macro;
    return `${m.label}: ${m.value} ${m.unit}${m.target ? ` of ${m.target} ${m.unit} (${Math.min(100, Math.round((m.value / m.target) * 100))}%)` : ''}`;
  }
  return inlineToText(it.inline);
};

/** Readable text for an inline run; links keep their address so nothing useful is lost on paste. */
export const inlineToText = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      switch (n.t) {
        case 'text': case 'code': case 'metric': return n.v;
        case 'br': return '\n';
        case 'link': {
          const label = inlineToText(n.c);
          return label && !n.href.includes(label) ? `${label} (${n.href})` : n.href;
        }
        default: return inlineToText(n.c);
      }
    })
    .join('');

/**
 * Clean, readable text for the clipboard: headings on their own line, real bullets and numbers, tables as
 * aligned columns, callouts labelled. No Markdown syntax, no UI-only content.
 */
export const richTextToClipboard = (input: string | RichDoc): string => {
  const doc = typeof input === 'string' ? parseRichText(input) : input;
  const render = (blocks: Block[], indent: string): string[] => {
    const out: string[] = [];
    for (const b of blocks) {
      switch (b.t) {
        case 'heading':
          out.push(`${indent}${b.level <= 2 ? inlineToText(b.c).toUpperCase() : inlineToText(b.c)}`);
          break;
        case 'p':
          out.push(inlineToText(b.c).split('\n').map((l) => indent + l).join('\n'));
          break;
        case 'hr':
          break;
        case 'code':
          out.push(b.v.split('\n').map((l) => indent + l).join('\n'));
          break;
        case 'chips':
          out.push(`${indent}${b.label}: ${b.items.join(', ')}`);
          break;
        case 'callout': {
          const inner = render(b.c, '').join('\n');
          out.push(`${indent}${b.title ? `${b.title}: ` : ''}${inner}`);
          break;
        }
        case 'table': {
          const rows = [b.head, ...b.rows].map((r) => r.map((c) => inlineToText(c).replace(/\s+/g, ' ').trim()));
          const hasHead = b.head.some((h) => inlineText(h).trim());
          const body = hasHead ? rows : rows.slice(1);
          const widths = body[0]?.map((_, ci) => Math.max(...body.map((r) => (r[ci] ?? '').length))) ?? [];
          const line = (r: string[]) => indent + r.map((c, ci) => (ci === r.length - 1 ? c : c.padEnd(widths[ci]))).join('   ').trimEnd();
          out.push(body.map((r, i) => line(r) + (hasHead && i === 0 ? `\n${indent}${widths.map((w) => '─'.repeat(Math.min(w, 24))).join('   ')}` : '')).join('\n'));
          break;
        }
        case 'list': {
          const lines: string[] = [];
          b.items.forEach((it, i) => {
            const marker = b.ordered ? `${b.start + i}.` : '•';
            const text = itemText(it).split('\n');
            lines.push(`${indent}${marker} ${text[0]}`);
            for (const extra of text.slice(1)) lines.push(`${indent}${' '.repeat(marker.length + 1)}${extra}`);
            if (it.children.length) lines.push(render(it.children, indent + '   ').join('\n'));
          });
          out.push(lines.join('\n'));
          break;
        }
      }
    }
    return out.filter((x) => x !== '');
  };
  return render(doc.blocks, '').join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
};
