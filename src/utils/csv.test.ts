import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvCell, toCsv } from './csv.ts';

test('escapes quotes, commas and newlines', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
});

test('neutralises spreadsheet formulas in free text', () => {
  for (const evil of ['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\tx']) assert.ok(csvCell(evil).startsWith("'") || csvCell(evil).startsWith('"\''), evil);
  assert.equal(csvCell(-5), '-5'); // real negative numbers are untouched
});

test('empty values and dates', () => {
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(new Date('2026-01-02T03:04:05Z')), '2026-01-02T03:04:05.000Z');
  assert.equal(csvCell(Number.NaN), '');
});

test('toCsv writes a header, BOM and CRLF rows', () => {
  const out = toCsv(['a', 'b'], [{ a: 1, b: 'x' }, { a: 2 }]);
  assert.equal(out, '\uFEFFa,b\r\n1,x\r\n2,\r\n');
});
