import {
  applyMapping,
  autoDetectMapping,
  chunk,
  decodeBuffer,
  parseCsv,
  parseCsvRecords,
  parseImportFile,
  rowHash,
  type ImportField,
} from './import';

describe('import helper — CSV parsing', () => {
  it('parses a simple CSV with a header row', () => {
    const file = parseCsv('name,email\nAda,ada@x.com\nGrace,grace@x.com\n');
    expect(file.headers).toEqual(['name', 'email']);
    expect(file.rowCount).toBe(2);
    expect(file.rows[0]).toEqual({ name: 'Ada', email: 'ada@x.com' });
  });

  it('handles quoted fields with embedded commas, quotes and newlines', () => {
    const records = parseCsvRecords('a,"b,c","she said ""hi""","line1\nline2"');
    expect(records[0]).toEqual(['a', 'b,c', 'she said "hi"', 'line1\nline2']);
  });

  it('handles both CRLF and LF line endings', () => {
    const file = parseCsv('name,email\r\nAda,ada@x.com\r\nGrace,grace@x.com');
    expect(file.rowCount).toBe(2);
    expect(file.rows[1].name).toBe('Grace');
  });

  it('does not emit a trailing empty record for a trailing newline', () => {
    expect(parseCsv('a\n1\n').rowCount).toBe(1);
  });

  it('pads short rows and names blank headers', () => {
    const file = parseCsv('name,,email\nAda\n');
    expect(file.headers).toEqual(['name', 'column_2', 'email']);
    expect(file.rows[0]).toEqual({ name: 'Ada', column_2: '', email: '' });
  });

  it('rejects a header-only / empty file', () => {
    expect(() => parseCsv('')).toThrow();
    expect(parseCsv('name,email\n').rowCount).toBe(0);
  });
});

describe('import helper — encoding sniff', () => {
  it('strips a UTF-8 BOM', () => {
    const buf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('name\nAda', 'utf8')]);
    expect(decodeBuffer(buf).startsWith('name')).toBe(true);
  });

  it('falls back to latin-1 for invalid UTF-8 bytes', () => {
    // 0xE9 is "é" in latin-1 but an invalid lone continuation byte in UTF-8.
    const buf = Buffer.from([0x63, 0x61, 0x66, 0xe9]); // "café" in latin-1
    expect(decodeBuffer(buf)).toBe('café');
  });

  it('parseImportFile decodes + parses a csv buffer', () => {
    const file = parseImportFile(Buffer.from('a,b\n1,2', 'utf8'), 'csv');
    expect(file.rows[0]).toEqual({ a: '1', b: '2' });
  });

  it('rejects an unsupported format', () => {
    expect(() => parseImportFile(Buffer.from('x'), 'xlsx' as never)).toThrow();
  });
});

describe('import helper — mapping', () => {
  const fields: ImportField[] = [
    { key: 'name', label: 'Name', required: true },
    { key: 'email', label: 'Email', aliases: ['e-mail', 'email address'] },
    { key: 'company', label: 'Company' },
  ];

  it('auto-detects by normalized header / alias', () => {
    const mapping = autoDetectMapping(['Full Name', 'E-Mail', 'Company Name'], [
      { key: 'name', label: 'Name', aliases: ['full name'] },
      { key: 'email', label: 'Email', aliases: ['e-mail'] },
      { key: 'company', label: 'Company', aliases: ['company name'] },
    ]);
    expect(mapping).toEqual({ 'Full Name': 'name', 'E-Mail': 'email', 'Company Name': 'company' });
  });

  it('maps each target at most once', () => {
    const mapping = autoDetectMapping(['email', 'e-mail'], fields);
    expect(Object.values(mapping).filter((v) => v === 'email')).toHaveLength(1);
  });

  it('applyMapping drops empty cells so optional fields stay undefined', () => {
    const projected = applyMapping({ Name: 'Ada', Email: '' }, { Name: 'name', Email: 'email' });
    expect(projected).toEqual({ name: 'Ada' });
  });
});

describe('import helper — idempotency + batching', () => {
  it('rowHash is stable and order-independent', () => {
    expect(rowHash({ a: '1', b: '2' })).toBe(rowHash({ b: '2', a: '1' }));
    expect(rowHash({ a: '1' })).not.toBe(rowHash({ a: '2' }));
  });

  it('chunk splits into fixed-size batches', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
