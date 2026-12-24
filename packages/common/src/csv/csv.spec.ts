import { buildCsv, csvChunks, csvRow, csvStringify, escapeCsvCell, CSV_BOM, type CsvColumn } from './csv';

describe('csv streamer', () => {
  describe('escapeCsvCell', () => {
    it('leaves plain text untouched', () => {
      expect(escapeCsvCell('hello')).toBe('hello');
    });

    it('quotes and doubles embedded quotes', () => {
      expect(escapeCsvCell('a "quoted" cell')).toBe('"a ""quoted"" cell"');
    });

    it('quotes cells with commas or newlines', () => {
      expect(escapeCsvCell('a,b')).toBe('"a,b"');
      expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    });

    it('defuses formula-injection prefixes', () => {
      expect(escapeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
      expect(escapeCsvCell('+1')).toBe("'+1");
      expect(escapeCsvCell('-1+1')).toBe("'-1+1");
      expect(escapeCsvCell('@cmd')).toBe("'@cmd");
    });

    it('quotes an injection cell that also contains a comma', () => {
      // prefixed with ' then quoted because of the comma
      expect(escapeCsvCell('=1,2')).toBe('"\'=1,2"');
    });
  });

  describe('csvStringify', () => {
    it('serializes null/undefined as empty', () => {
      expect(csvStringify(null)).toBe('');
      expect(csvStringify(undefined)).toBe('');
    });

    it('serializes Dates as UTC ISO-8601 by default', () => {
      expect(csvStringify(new Date('2026-07-13T10:00:00.000Z'))).toBe('2026-07-13T10:00:00.000Z');
    });

    it('formats Dates in a requested tenant timezone', () => {
      const out = csvStringify(new Date('2026-07-13T10:00:00.000Z'), { timeZone: 'America/New_York' });
      expect(out).toContain('2026-07-13');
      expect(out).toContain('06:00:00');
    });

    it('serializes booleans and objects', () => {
      expect(csvStringify(true)).toBe('true');
      expect(csvStringify({ a: 1 })).toBe('{"a":1}');
    });
  });

  it('csvRow joins escaped cells', () => {
    expect(csvRow(['a', 'b,c', 1])).toBe('a,"b,c",1');
  });

  describe('buildCsv', () => {
    interface Row {
      name: string;
      value: number;
    }
    const columns: CsvColumn<Row>[] = [
      { header: 'Name', value: (r) => r.name },
      { header: 'Value', value: (r) => r.value },
    ];

    it('prefixes a BOM and writes header + rows with CRLF', () => {
      const csv = buildCsv(columns, [
        { name: 'Ada', value: 10 },
        { name: 'Grace', value: 20 },
      ]);
      expect(csv.startsWith(CSV_BOM)).toBe(true);
      expect(csv).toBe(`${CSV_BOM}Name,Value\r\nAda,10\r\nGrace,20\r\n`);
    });

    it('streamed chunk count equals header + row count', () => {
      const chunks = [...csvChunks(columns, [{ name: 'A', value: 1 }, { name: 'B', value: 2 }])];
      expect(chunks).toHaveLength(3); // header + 2 rows
    });
  });
});
