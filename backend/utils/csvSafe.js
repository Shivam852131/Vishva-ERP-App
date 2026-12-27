/**
 * Neutralize spreadsheet formula injection and RFC4180-quote a single CSV cell.
 */
function safeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function safeCsvRow(values) {
  return values.map(safeCsvCell).join(',');
}

function safeCsvFilename(name, fallback = 'export.csv') {
  const cleaned = String(name || fallback).replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.endsWith('.csv') ? cleaned : `${cleaned}.csv`;
}

module.exports = { safeCsvCell, safeCsvRow, safeCsvFilename };
