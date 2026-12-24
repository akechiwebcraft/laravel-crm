import {
  addMonths,
  dayOfMonth,
  inMonth,
  isWeekend,
  monthGrid,
  monthLabel,
  parseISODate,
  toISODate,
  weekRange,
} from './dates';

describe('toISODate', () => {
  it('formats a Date as YYYY-MM-DD', () => {
    expect(toISODate(new Date('2026-09-29T15:30:00.000Z'))).toBe('2026-09-29');
  });
});

describe('parseISODate', () => {
  it('parses a valid ISO date into a UTC Date', () => {
    const result = parseISODate('2026-09-29', new Date(0));
    expect(toISODate(result)).toBe('2026-09-29');
  });

  it('returns the fallback for undefined', () => {
    const fallback = new Date('2026-01-01T00:00:00.000Z');
    expect(parseISODate(undefined, fallback)).toBe(fallback);
  });

  it('returns the fallback for an unparseable value', () => {
    const fallback = new Date('2026-01-01T00:00:00.000Z');
    expect(parseISODate('not-a-date', fallback)).toBe(fallback);
  });
});

describe('weekRange', () => {
  it('anchors to the Monday of the week containing the given date (mid-week)', () => {
    // 2026-09-29 is a Tuesday.
    const range = weekRange(new Date('2026-09-29T12:00:00.000Z'));
    expect(range.start).toBe('2026-09-28');
    expect(range.end).toBe('2026-10-04');
    expect(range.days).toEqual([
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-04',
    ]);
  });

  it('stays on the same week when the anchor is already a Monday', () => {
    const range = weekRange(new Date('2026-09-28T00:00:00.000Z'));
    expect(range.start).toBe('2026-09-28');
  });

  it('rolls forward to next week when the anchor is a Sunday', () => {
    const range = weekRange(new Date('2026-10-04T00:00:00.000Z'));
    expect(range.start).toBe('2026-09-28');
    expect(range.end).toBe('2026-10-04');
  });
});

describe('isWeekend', () => {
  it('is true for Saturday and Sunday', () => {
    expect(isWeekend('2026-10-03')).toBe(true);
    expect(isWeekend('2026-10-04')).toBe(true);
  });

  it('is false for a weekday', () => {
    expect(isWeekend('2026-09-29')).toBe(false);
  });
});

describe('monthGrid', () => {
  it('builds a Monday-aligned 6x7 grid for the anchor month', () => {
    // September 2026: 1st is a Tuesday, so the grid's first row starts on
    // the preceding Monday, 2026-08-31.
    const grid = monthGrid(new Date('2026-09-29T12:00:00.000Z'));
    expect(grid.year).toBe(2026);
    expect(grid.monthIndex).toBe(8); // 0-indexed: September
    expect(grid.start).toBe('2026-09-01');
    expect(grid.end).toBe('2026-09-30');
    expect(grid.weeks).toHaveLength(6);
    expect(grid.weeks.every((row) => row.length === 7)).toBe(true);
    expect(grid.weeks[0][0]).toBe('2026-08-31');
  });

  it('rolls the grid into the next month to fill the last row', () => {
    const grid = monthGrid(new Date('2026-09-29T12:00:00.000Z'));
    const lastRow = grid.weeks[5];
    expect(lastRow[lastRow.length - 1] > grid.end).toBe(true);
  });
});

describe('addMonths', () => {
  it('moves forward to the 1st of a later month', () => {
    expect(addMonths('2026-09-29', 1)).toBe('2026-10-01');
  });

  it('moves backward to the 1st of an earlier month', () => {
    expect(addMonths('2026-09-29', -1)).toBe('2026-08-01');
  });

  it('rolls across a year boundary', () => {
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
  });
});

describe('dayOfMonth', () => {
  it('returns the UTC day-of-month', () => {
    expect(dayOfMonth('2026-09-29')).toBe(29);
    expect(dayOfMonth('2026-10-01')).toBe(1);
  });
});

describe('inMonth', () => {
  it('is true for a date within the given month index', () => {
    expect(inMonth('2026-09-15', 8)).toBe(true);
  });

  it('is false for a date outside the given month index', () => {
    expect(inMonth('2026-08-31', 8)).toBe(false);
    expect(inMonth('2026-10-01', 8)).toBe(false);
  });
});

describe('monthLabel', () => {
  it('formats a year/month index as a "Month YYYY" label', () => {
    expect(monthLabel(2026, 8)).toBe('September 2026');
  });
});
