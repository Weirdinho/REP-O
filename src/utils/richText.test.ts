import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRichText, parseInline, richTextToPlain, safeHref, inlineText, type Block } from './richText.ts';

const plain = (s: string) => richTextToPlain(parseRichText(s));
const first = (s: string): Block => parseRichText(s).blocks[0];

const SAMPLE = `## Today's session

You've trained **legs** twice this week, so keep today *upper body*.

**Warm-up**
- 5 min easy cardio
- Band pull-aparts, 2x15

### Main work
1. **Incline Dumbbell Press** — 4x8-10, 90 sec rest, RPE 8
2. **Chest-Supported Row**: 3 sets of 10, 2 min rest, 40kg
3. **Lateral Raise** - 3x15

Primary muscles: chest, shoulders, triceps

| Day | Focus | Volume |
| --- | :---: | ---: |
| Mon | Push | 45% |
| Wed | Pull | 35% |

> [!TIP] Stop a set 1–2 reps before failure.

**Key takeaway:** consistency beats intensity this week.

- Protein: 120 g / 150 g
- Carbs: 210 g
- Fat: 60 g
- Calories: 2,150 kcal

\`\`\`
rest-pause
\`\`\`
`;

test('never leaves raw markdown markers in the plain output', () => {
  const t = plain(SAMPLE);
  assert.ok(!t.includes('**'), t);
  assert.ok(!/^#{1,6}\s/m.test(t), t);
  assert.ok(!t.includes('| ---'), t);
  assert.ok(!t.includes('[!TIP]'));
});

test('every prefix of a streaming reply parses without throwing or leaking markers', () => {
  for (let n = 0; n <= SAMPLE.length; n++) {
    const t = plain(SAMPLE.slice(0, n));
    assert.ok(!t.includes('**'), `prefix ${n}: ${JSON.stringify(SAMPLE.slice(Math.max(0, n - 20), n))}`);
    assert.ok(!/^#{1,6}(\s|$)/m.test(t), `prefix ${n}`);
    assert.ok(!t.includes('`'), `prefix ${n}`);
  }
});

test('headings, subheading-from-bold and levels', () => {
  const doc = parseRichText(SAMPLE);
  const h = doc.blocks.filter((b) => b.t === 'heading');
  assert.equal(h[0].t === 'heading' && h[0].level, 2);
  assert.ok(h.some((b) => b.t === 'heading' && b.level === 4 && inlineText(b.c) === 'Warm-up'));
  assert.deepEqual(doc.headings.map((x) => x.text), ["Today's session", 'Main work']);
});

test('exercise prescriptions become cards with chips', () => {
  const list = parseRichText(SAMPLE).blocks.find((b) => b.t === 'list' && b.variant === 'exercises');
  assert.ok(list && list.t === 'list');
  const [a, b, c] = list.items.map((i) => i.card!);
  assert.equal(a.name, 'Incline Dumbbell Press');
  assert.deepEqual(a.metrics.map((m) => m.v), ['4 × 8–10', '90 sec rest', 'RPE 8']);
  assert.equal(b.name, 'Chest-Supported Row');
  assert.ok(b.metrics.some((m) => m.v === '3 × 10') && b.metrics.some((m) => m.v === '40 kg'));
  assert.equal(c.name, 'Lateral Raise');
  assert.equal(c.metrics[0].v, '3 × 15');
});

test('exercise cards drop separator residue instead of leaving stray punctuation', () => {
  const list = first('1. **Press** — 4x8, 90 sec rest, RPE 8\n2. **Row** - 3x10 (2 min rest), slow tempo');
  assert.ok(list.t === 'list' && list.variant === 'exercises');
  assert.equal(list.items[0].card!.note.length, 0);
  assert.equal(inlineText(list.items[1].card!.note), 'slow tempo');
});

test('macro lists become macro lines with optional targets only when present', () => {
  const list = parseRichText(SAMPLE).blocks.find((b) => b.t === 'list' && b.variant === 'macros');
  assert.ok(list && list.t === 'list');
  const m = list.items.map((i) => i.macro!);
  assert.deepEqual(m[0], { label: 'Protein', value: 120, unit: 'g', target: 150 });
  assert.equal(m[1].target, undefined);
  assert.deepEqual(m[3], { label: 'Calories', value: 2150, unit: 'kcal', target: undefined });
});

test('tables: alignment, ragged rows, and a header with no separator yet', () => {
  const t = parseRichText(SAMPLE).blocks.find((b) => b.t === 'table');
  assert.ok(t && t.t === 'table');
  assert.deepEqual(t.align, ['left', 'center', 'right']);
  assert.equal(t.rows.length, 2);
  const ragged = first('| a | b |\n| --- | --- |\n| 1 |\n| 1 | 2 | 3 | 4 |');
  assert.ok(ragged.t === 'table');
  assert.ok(ragged.rows.every((r) => r.length === 2));
  const partial = first('| Exercise | Sets |');
  assert.ok(partial.t === 'table', 'pipe rows never render as raw text');
});

test('callouts from labels, quotes and GitHub-style tags', () => {
  const doc = parseRichText(SAMPLE);
  const callouts = doc.blocks.filter((b) => b.t === 'callout');
  assert.equal(callouts.length, 2);
  assert.ok(callouts.some((c) => c.t === 'callout' && c.kind === 'tip'));
  assert.ok(callouts.some((c) => c.t === 'callout' && c.kind === 'takeaway'));
  const w = first('Warning: stop if you feel sharp pain.');
  assert.ok(w.t === 'callout' && w.kind === 'warning');
});

test('metrics are detected and tidied', () => {
  const nodes = parseInline('Do 3x8 at 80kg, rest 90 seconds, hit 45 % of 1,200 kcal with 30 g protein at RPE 7-8.');
  const m = nodes.filter((n) => n.t === 'metric').map((n) => (n.t === 'metric' ? n.v : ''));
  assert.deepEqual(m, ['3 × 8', '80 kg', 'rest 90 seconds', '45%', '1,200 kcal', '30 g protein', 'RPE 7–8']);
  assert.equal(parseInline('see 2x/week and a 5x5').filter((n) => n.t === 'metric').length, 1);
});

test('inline: unclosed and malformed markers resolve cleanly', () => {
  assert.equal(inlineText(parseInline('This is **bold and unfinished')), 'This is bold and unfinished');
  assert.equal(inlineText(parseInline('half *em')), 'half em');
  assert.equal(inlineText(parseInline('2 * 3 = 6 and snake_case_name')), '2 * 3 = 6 and snake_case_name');
  assert.equal(inlineText(parseInline('a `code` and a dangling `tick')), 'a code and a dangling tick');
  assert.equal(inlineText(parseInline('see [the guide](https://exa')), 'see the guide');
  assert.equal(inlineText(parseInline('****')), '');
  assert.equal(inlineText(parseInline('\\*literal\\*')), '*literal*');
});

test('links: only http(s) and mailto survive', () => {
  assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('JaVaScRiPt:alert(1)'), null);
  assert.equal(safeHref('java\nscript:alert(1)'), null);
  assert.equal(safeHref('data:text/html;base64,AAAA'), null);
  assert.equal(safeHref('//evil.example'), null);
  const n = parseInline('[x](javascript:alert(1)) and [ok](https://ok.dev) and https://bare.dev/path.');
  assert.ok(!n.some((x) => x.t === 'link' && x.href.startsWith('javascript')));
  const links = n.filter((x) => x.t === 'link');
  assert.equal(links.length, 2);
  assert.ok(!inlineText(n).includes(')) ') && !/bad\)/.test(inlineText(n)), inlineText(n));
});

test('html and script text stays inert text (never a node type that could execute)', () => {
  const doc = parseRichText('<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n[a](javascript:alert(1))');
  const json = JSON.stringify(doc);
  assert.ok(!/"t":"(html|script|img)"/.test(json));
  assert.ok(!json.includes('"href":"javascript'));
  assert.ok(doc.blocks.every((b) => ['p', 'callout', 'heading'].includes(b.t)));
});

test('code fences, including an unterminated one', () => {
  const closed = first('```ts\nconst a = 1;\n```');
  assert.ok(closed.t === 'code' && closed.lang === 'ts' && !closed.open && closed.v === 'const a = 1;');
  const open = first('```\nstill coming');
  assert.ok(open.t === 'code' && open.open);
});

test('nested lists, loose lists and weird indentation do not hang or lose items', () => {
  const doc = parseRichText('- one\n  - two\n    - three\n- four\n\n- five');
  const l = doc.blocks[0];
  assert.ok(l.t === 'list');
  assert.equal(l.items.length, 3);
  assert.equal(l.items[0].children.length, 1);
  const odd = parseRichText('      - deep first\n- shallow\n1. num\n- bullet');
  assert.ok(odd.blocks.length >= 2);
});

test('hostile / degenerate input completes quickly', () => {
  const started = Date.now();
  const inputs = ['*'.repeat(5000), '[' .repeat(2000), '|'.repeat(3000), '- '.repeat(3000), '> '.repeat(500) + 'x', '**a**'.repeat(3000), '\n'.repeat(5000), '# '.repeat(2000), 'a'.repeat(100000), '_'.repeat(4000)];
  for (const s of inputs) {
    const d = parseRichText(s);
    assert.ok(Array.isArray(d.blocks));
  }
  assert.ok(Date.now() - started < 4000, `took ${Date.now() - started}ms`);
});

test('non-string input is tolerated', () => {
  assert.deepEqual(parseRichText(undefined as unknown as string).blocks, []);
  assert.deepEqual(parseRichText('').blocks, []);
});
