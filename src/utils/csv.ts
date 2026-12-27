/** Minimal CSV writer used by data export. Pure, so web, server and tests can share it. */

export type CsvCell = string | number | boolean | null | undefined | Date;

/**
 * Spreadsheet programs run cells that start with = + - @ (or tab / carriage return) as formulas.
 * Free-text values (food names, notes, workout titles) are user-controlled, so they are neutralised
 * with a leading apostrophe. Plain negative numbers are real numbers and stay untouched.
 */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: readonly string[], rows: ReadonlyArray<Record<string, CsvCell>>): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(','));
  // A BOM makes Excel read UTF-8 (food names, accents) correctly.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
