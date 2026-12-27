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

import { blockToFence } from './coachBlocks.ts';
import { richTextToClipboard, outlineWorthy } from './richText.ts';

const WORKOUT = { title: 'Upper body push', exercises: [{ name: 'Incline Dumbbell Press', sets: 4, reps: '8–10', restSec: 90, rpe: 8, muscles: ['Chest', 'Shoulders'], note: 'Slow lowering.' }, { name: 'Lateral Raise', sets: 3, reps: '15', weightKg: 8, muscles: [] }], notes: 'Stop 1–2 reps short of failure.' };

test('structured workout blocks become exercise cards with muscles, rest and notes', () => {
  const doc = parseRichText(`Lead-in.${blockToFence('workout', WORKOUT)}After.`);
  const list = doc.blocks.find((b) => b.t === 'list');
  assert.ok(list && list.t === 'list' && list.variant === 'exercises');
  assert.deepEqual(list.items[0].card!.metrics.map((m) => m.v), ['4 × 8–10', '1.5 min rest', 'RPE 8']);
  assert.deepEqual(list.items[0].card!.muscles, ['Chest', 'Shoulders']);
  assert.deepEqual(list.items[1].card!.metrics.map((m) => m.v), ['3 × 15', '8 kg']);
  assert.ok(doc.blocks.some((b) => b.t === 'callout' && b.title === 'Coach note'));
  assert.ok(doc.blocks.some((b) => b.t === 'heading' && inlineText(b.c) === 'Upper body push'));
  assert.ok(!richTextToPlain(doc).includes('{'), 'no raw JSON');
});

test('invalid, truncated or hostile structured blocks are dropped, never shown as raw JSON', () => {
  for (const bad of ['```repwise-workout\n{"exercises":"x"}\n```', '```repwise-workout\n{"exercises":[{"name":"<script>x","sets":999}]', '```repwise-workout\nnot json\n```', '```repwise-macros\n{"items":[{"label":"Protein","value":-5,"unit":"g"}]}\n```']) {
    const doc = parseRichText(`Before\n\n${bad}\n\nAfter`);
    const t = richTextToPlain(doc);
    assert.ok(!t.includes('{') && !t.includes('repwise'), t);
    // An unterminated fence (a reply cut off mid-block) runs to the end of the text, so only the closed ones keep "After".
    assert.ok(t.includes('Before') && (!bad.endsWith('```') || t.includes('After')));
  }
});

test('every prefix of a reply containing a structured block is safe (the block appears whole or not at all)', () => {
  const full = `Intro **text**.${blockToFence('workout', WORKOUT)}Outro with *emphasis*.`;
  for (let n = 0; n <= full.length; n++) {
    const t = plain(full.slice(0, n));
    assert.ok(!t.includes('{') && !t.includes('```') && !t.includes('**'), `prefix ${n}: ${t.slice(-40)}`);
  }
});

test('card detection copes with several ways of writing an exercise', () => {
  const variants = [
    '- **Barbell Squat**: 3 sets of 8-10 reps',
    '- Barbell Squat — 3 sets, 8–10 reps, rest 2 min',
    '- Barbell Squat (3x8-10 @ 80kg)',
    '- Barbell Squat 3x8',
    '- **Barbell Squat** - 3 x 8 reps at RPE 8',
  ];
  for (const v of variants) {
    const l = first(`${v}\n- **Romanian Deadlift**: 3 sets of 10 reps`);
    assert.ok(l.t === 'list' && l.variant === 'exercises', v);
    assert.equal(l.items[0].card!.name, 'Barbell Squat', v);
  }
  const prose = first('- Aim to sleep 8 hours\n- Drink water throughout the day');
  assert.ok(prose.t === 'list' && prose.variant === 'bullets');
});

test('clipboard text is clean and keeps useful structure', () => {
  const t = richTextToClipboard(SAMPLE);
  assert.ok(!/\*\*|^#|\|\s*---|\[!TIP\]|```/m.test(t), t);
  assert.ok(t.includes("TODAY'S SESSION"));
  assert.ok(/^• 5 min easy cardio/m.test(t));
  assert.ok(/^1\. Incline Dumbbell Press — 4 × 8–10 · 90 sec rest · RPE 8/m.test(t), t);
  assert.ok(/Day\s+Focus\s+Volume/.test(t) && /Mon\s+Push\s+45%/.test(t), 'table kept as aligned columns');
  assert.ok(/Tip: Stop a set/.test(t));
  assert.ok(/Protein: 120 g of 150 g \(80%\)/.test(t));
  assert.ok(t.includes('rest-pause'));
  assert.equal(richTextToClipboard('see [guide](https://a.dev/x)'), 'see guide (https://a.dev/x)');
  assert.equal(richTextToClipboard(''), '');
  const wk = richTextToClipboard(`x${blockToFence('workout', WORKOUT)}`);
  assert.ok(/1\. Incline Dumbbell Press — 4 × 8–10/.test(wk) && wk.includes('Muscles: Chest, Shoulders') && !wk.includes('{'), wk);
});

test('outline only for long, multi-section replies', () => {
  assert.equal(outlineWorthy(parseRichText('## A\nshort\n## B\nshort\n## C\nshort')), false);
  const long = ['## A', 'x '.repeat(200), '## B', 'x '.repeat(200), '## C', 'x '.repeat(200)].join('\n\n');
  assert.equal(outlineWorthy(parseRichText(long)), true);
  assert.equal(outlineWorthy(parseRichText('Just a conversational answer. '.repeat(60))), false);
});
