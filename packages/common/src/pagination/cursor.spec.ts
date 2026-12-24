import { ValidationException } from '../exceptions/domain.exception';
import {
  buildCursorPage,
  decodeCursor,
  encodeCursor,
  keysetWhereBefore,
  normalizeCursorLimit,
} from './cursor';

describe('normalizeCursorLimit', () => {
  it('defaults to 50 when no limit is given', () => {
    expect(normalizeCursorLimit(undefined)).toBe(50);
  });

  it('clamps to the max of 100', () => {
    expect(normalizeCursorLimit(500)).toBe(100);
  });

  it('clamps a non-positive value up to 1', () => {
    expect(normalizeCursorLimit(0)).toBe(1);
    expect(normalizeCursorLimit(-5)).toBe(1);
  });
});

describe('encodeCursor / decodeCursor', () => {
  it('round-trips a keyset', () => {
    const keyset = { createdAt: '2026-07-01T00:00:00.000Z', id: 'abc-123' };
    expect(decodeCursor(encodeCursor(keyset))).toEqual(keyset);
  });

  it('rejects garbage that is not valid base64url JSON', () => {
    expect(() => decodeCursor('not-a-cursor')).toThrow(ValidationException);
  });

  it('rejects a tampered payload missing required fields', () => {
    const tampered = Buffer.from(JSON.stringify({ id: 'abc-123' }), 'utf8').toString('base64url');
    expect(() => decodeCursor(tampered)).toThrow(ValidationException);
  });

  it('rejects a payload with an unparseable createdAt', () => {
    const bad = Buffer.from(JSON.stringify({ createdAt: 'not-a-date', id: 'x' }), 'utf8').toString(
      'base64url',
    );
    expect(() => decodeCursor(bad)).toThrow(ValidationException);
  });
});

describe('keysetWhereBefore', () => {
  it('returns an empty filter for the first page (no cursor)', () => {
    expect(keysetWhereBefore(null)).toEqual({});
  });

  it('builds a strictly-older-than filter on (createdAt, id)', () => {
    const where = keysetWhereBefore({ createdAt: '2026-07-01T00:00:00.000Z', id: 'row-5' });
    expect(where).toEqual({
      OR: [
        { createdAt: { lt: new Date('2026-07-01T00:00:00.000Z') } },
        { AND: [{ createdAt: new Date('2026-07-01T00:00:00.000Z') }, { id: { lt: 'row-5' } }] },
      ],
    });
  });
});

describe('buildCursorPage', () => {
  function row(id: string, createdAt: string) {
    return { id, createdAt: new Date(createdAt) };
  }

  it('returns hasMore=false and nextCursor=null when rows fit within the limit', () => {
    const rows = [row('3', '2026-07-03'), row('2', '2026-07-02'), row('1', '2026-07-01')];
    const { items, cursor } = buildCursorPage(rows, 5);
    expect(items).toHaveLength(3);
    expect(cursor).toEqual({ nextCursor: null, hasMore: false, limit: 5 });
  });

  it('trims the probe row and returns a nextCursor pointing at the last item when there is more', () => {
    const rows = [row('3', '2026-07-03'), row('2', '2026-07-02'), row('1', '2026-07-01')];
    const { items, cursor } = buildCursorPage(rows, 2);
    expect(items).toEqual([row('3', '2026-07-03'), row('2', '2026-07-02')]);
    expect(cursor.hasMore).toBe(true);
    expect(cursor.limit).toBe(2);
    expect(decodeCursor(cursor.nextCursor!)).toEqual({ createdAt: '2026-07-02T00:00:00.000Z', id: '2' });
  });

  it('is stable under a live insert ahead of the window (no skip/dup): the cursor is the boundary row, not an offset', () => {
    // Page 1 of a 3-row list, limit 2.
    const rows = [row('3', '2026-07-03'), row('2', '2026-07-02'), row('1', '2026-07-01')];
    const page1 = buildCursorPage(rows, 2);
    expect(page1.items.map((r) => r.id)).toEqual(['3', '2']);

    // A new row is inserted at the top before page 2 is fetched. The keyset
    // filter (createdAt, id) < boundary is unaffected by rows newer than the
    // boundary, so page 2 still starts exactly after id '2' — no skip/dup.
    const rowsAfterInsert = [row('4', '2026-07-04'), row('3', '2026-07-03'), row('2', '2026-07-02'), row('1', '2026-07-01')];
    const boundary = decodeCursor(page1.cursor.nextCursor!);
    const cutoff = new Date(boundary.createdAt);
    const remaining = rowsAfterInsert.filter(
      (r) => r.createdAt < cutoff || (r.createdAt.getTime() === cutoff.getTime() && r.id < boundary.id),
    );
    expect(remaining.map((r) => r.id)).toEqual(['1']);
  });
});
