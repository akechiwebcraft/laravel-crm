/**
 * Universal CSV writer (doc 17). RFC 4180 compliant, UTF-8 BOM prefixed for
 * Excel, with CSV-injection hardening and consistent ISO-8601 date handling.
 *
 * Generalizes the ad-hoc client-side timesheet exporter that was the only CSV
 * path in the codebase before doc 17. Column definitions are declarative so
 * the same `columns` array can be reused by a synchronous stream and an async
 * export job.
 */

/** UTF-8 byte-order mark — makes Excel open UTF-8 CSVs without mojibake. */
export const CSV_BOM = '﻿';

export interface CsvColumn<T> {
  /** Header label written on the first row. */
  header: string;
  /** Extracts the raw cell value from a row. */
  value: (row: T) => unknown;
}

export interface CsvFormatOptions {
  /**
   * IANA timezone used to also emit a per-Date column suffix, e.g. the caller
   * can format dates in tenant-local time. When unset, Dates serialize as UTC
   * ISO-8601 (`toISOString()`), which is the safe, unambiguous default.
   */
  timeZone?: string;
}

// Cells whose text begins with one of these are treated as a formula by
// Excel/Sheets/LibreOffice — a classic CSV-injection vector. We defuse them
// by prefixing a single quote so the tool renders literal text.
const INJECTION_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

function isDangerous(text: string): boolean {
  return text.length > 0 && INJECTION_PREFIXES.includes(text[0]);
}

/** Serialize an arbitrary value to its CSV text form (before quoting). */
export function csvStringify(value: unknown, options: CsvFormatOptions = {}): string {
  if (value == null) return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    if (options.timeZone) {
      // Locale-formatted wall-clock time in the requested zone. Kept alongside
      // the ISO default only when a zone is explicitly requested.
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: options.timeZone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(value);
      } catch {
        return value.toISOString();
      }
    }
    return value.toISOString();
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/** Escape a single already-stringified cell per RFC 4180 + injection guard. */
export function escapeCsvCell(text: string): string {
  // Injection guard first — prefix a quote so spreadsheet apps treat it as text.
  let out = isDangerous(text) ? `'${text}` : text;
  // RFC 4180: quote when the field contains a comma, quote, CR or LF; double
  // any embedded quotes.
  if (/[",\r\n]/.test(out)) {
    out = `"${out.replace(/"/g, '""')}"`;
  }
  return out;
}

/** Format one row of raw values into an RFC-4180 CSV line (no trailing CRLF). */
export function csvRow(values: unknown[], options: CsvFormatOptions = {}): string {
  return values.map((v) => escapeCsvCell(csvStringify(v, options))).join(',');
}

/**
 * Lazily yield CSV text chunks (BOM + header + one line per row). Designed to
 * pipe straight into a Node writable/HTTP response without materializing the
 * whole file. Lines are separated by CRLF per RFC 4180.
 */
export function* csvChunks<T>(
  columns: CsvColumn<T>[],
  rows: Iterable<T>,
  options: CsvFormatOptions = {},
): Generator<string> {
  const header = csvRow(columns.map((c) => c.header), options);
  yield CSV_BOM + header + '\r\n';
  for (const row of rows) {
    yield csvRow(columns.map((c) => c.value(row)), options) + '\r\n';
  }
}

/** Build the full CSV document as a single string (BOM included). */
export function buildCsv<T>(
  columns: CsvColumn<T>[],
  rows: Iterable<T>,
  options: CsvFormatOptions = {},
): string {
  let out = '';
  for (const chunk of csvChunks(columns, rows, options)) out += chunk;
  return out;
}
