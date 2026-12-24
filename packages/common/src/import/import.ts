/**
 * Shared import-staging helper (doc 18). Powers every service's CSV import
 * pipeline: decode + parse an uploaded file into header-keyed rows, sniff the
 * encoding (UTF-8 / UTF-8-BOM / latin-1), compute a stable per-row hash for
 * idempotent commits, auto-detect a source-column → target-field mapping, and
 * batch-commit staged rows in transactions of a fixed size.
 *
 * CSV is parsed natively (RFC 4180) — no third-party dependency. XLSX parsing
 * is intentionally out of scope for this pass (see doc 18 Known Deviations):
 * the same `ParsedFile` shape is the seam a future streaming XLSX parser plugs
 * into without touching the staging/validation/commit machinery below.
 */

import { createHash } from 'node:crypto';
import { ValidationException } from '../exceptions/domain.exception';

/** Supported upload formats. Only `csv` is implemented in this pass. */
export type ImportFileFormat = 'csv';

/** Hard ceiling on rows accepted from a single import file. */
export const IMPORT_MAX_ROWS = 100_000;
/** Rows committed per transaction. */
export const IMPORT_BATCH_SIZE = 500;

export interface ParsedFile {
  /** Column headers, in file order, trimmed. */
  headers: string[];
  /** One object per data row, keyed by header. Missing cells are ''. */
  rows: Record<string, string>[];
  rowCount: number;
}

/** A target field the importer can map a source column onto. */
export interface ImportField {
  /** Target field name (matches the create DTO property). */
  key: string;
  label: string;
  required?: boolean;
  /** Extra header spellings that should auto-map to this field. */
  aliases?: string[];
}

// ── Encoding ──────────────────────────────────────────────────────────────

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/**
 * Decode a raw file buffer to text, sniffing the encoding:
 *  - a UTF-8 BOM is stripped and the rest decoded as UTF-8;
 *  - otherwise we decode as UTF-8 and, if the result contains the U+FFFD
 *    replacement character (invalid UTF-8), fall back to latin-1 (a superset of
 *    ASCII that never fails), which covers the common Windows/Excel export.
 */
export function decodeBuffer(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer.subarray(0, 3).equals(UTF8_BOM)) {
    return buffer.subarray(3).toString('utf8');
  }
  const utf8 = buffer.toString('utf8');
  if (utf8.includes('�')) {
    return buffer.toString('latin1');
  }
  return utf8;
}

// ── CSV parsing (RFC 4180) ──────────────────────────────────────────────────

/**
 * Parse CSV text into an array of string-cell records. Handles quoted fields
 * (embedded commas, quotes via `""`, and CR/LF inside quotes) and both CRLF and
 * LF line endings. A trailing newline does not produce an empty trailing record.
 */
export function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  let started = false; // whether the current record has any content yet

  const pushField = (): void => {
    record.push(field);
    field = '';
  };
  const pushRecord = (): void => {
    pushField();
    records.push(record);
    record = [];
    started = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      started = true;
    } else if (ch === ',') {
      pushField();
      started = true;
    } else if (ch === '\r') {
      // Swallow; the following \n (if any) ends the record.
      if (text[i + 1] === '\n') i += 1;
      pushRecord();
    } else if (ch === '\n') {
      pushRecord();
    } else {
      field += ch;
      started = true;
    }
  }
  // Flush the final record unless the file ended exactly on a newline.
  if (started || field.length > 0 || record.length > 0) {
    pushRecord();
  }
  return records;
}

/**
 * Parse a decoded CSV document into a {@link ParsedFile}. The first non-empty
 * record is the header row. Header names are trimmed; blank headers become
 * `column_N`. Rows shorter than the header are padded with ''.
 */
export function parseCsv(text: string): ParsedFile {
  const records = parseCsvRecords(text).filter(
    (r) => !(r.length === 1 && r[0].trim() === ''),
  );
  if (records.length === 0) {
    throw new ValidationException('The uploaded file is empty.');
  }
  const headers = records[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const dataRecords = records.slice(1);
  if (dataRecords.length > IMPORT_MAX_ROWS) {
    throw new ValidationException(`Import exceeds the ${IMPORT_MAX_ROWS}-row limit.`);
  }
  const rows = dataRecords.map((rec) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (rec[idx] ?? '').trim();
    });
    return obj;
  });
  return { headers, rows, rowCount: rows.length };
}

/** Parse an uploaded file buffer of the given format into rows. */
export function parseImportFile(buffer: Buffer, format: ImportFileFormat): ParsedFile {
  if (format !== 'csv') {
    throw new ValidationException(`Unsupported import format: ${format}`);
  }
  return parseCsv(decodeBuffer(buffer));
}

// ── Mapping ─────────────────────────────────────────────────────────────────

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_\-.]+/g, '');
}

/**
 * Auto-detect a `sourceHeader → targetKey` mapping by normalized name/alias
 * match. Only maps each target once (first matching header wins); unmatched
 * headers/fields are left for the user to complete in the wizard.
 */
export function autoDetectMapping(
  headers: string[],
  fields: ImportField[],
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const takenTargets = new Set<string>();
  for (const header of headers) {
    const norm = normalizeHeader(header);
    for (const field of fields) {
      if (takenTargets.has(field.key)) continue;
      const candidates = [field.key, field.label, ...(field.aliases ?? [])].map(normalizeHeader);
      if (candidates.includes(norm)) {
        mapping[header] = field.key;
        takenTargets.add(field.key);
        break;
      }
    }
  }
  return mapping;
}

/**
 * Project a raw row through a `sourceHeader → targetKey` mapping into a
 * candidate object of target fields. Empty string cells are dropped so optional
 * DTO fields stay `undefined` (not '') for validation.
 */
export function applyMapping(
  raw: Record<string, string>,
  mapping: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [source, target] of Object.entries(mapping)) {
    const value = raw[source];
    if (value !== undefined && value !== '') out[target] = value;
  }
  return out;
}

// ── Idempotency ──────────────────────────────────────────────────────────────

/**
 * Stable content hash of a raw row, used as an idempotency key so a retried
 * commit never inserts the same source row twice. Order-independent over keys.
 */
export function rowHash(raw: Record<string, string>): string {
  const normalized = Object.keys(raw)
    .sort()
    .map((k) => `${k}=${raw[k]}`)
    .join('\u0001');
  return createHash('sha256').update(normalized).digest('hex');
}

// ── Batch commit ────────────────────────────────────────────────────────────

/** Split ids/items into fixed-size batches for per-transaction commit. */
export function chunk<T>(items: T[], size = IMPORT_BATCH_SIZE): T[][] {
  if (size <= 0) throw new ValidationException('Batch size must be positive.');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
