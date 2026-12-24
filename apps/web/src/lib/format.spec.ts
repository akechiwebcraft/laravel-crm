import { formatCurrency, formatDate, statusLabel, timeAgo } from './format';

const now = new Date('2026-09-29T12:00:00.000Z').getTime();

describe('formatDate', () => {
  it('formats an ISO date as "DD Mon YYYY"', () => {
    expect(formatDate('2026-06-26T00:00:00.000Z')).toBe('26 Jun 2026');
  });

  it('returns an empty string for null/undefined/missing', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate(undefined)).toBe('');
  });

  it('returns an empty string for an unparseable value', () => {
    expect(formatDate('not-a-date')).toBe('');
  });
});

describe('formatCurrency', () => {
  it('formats a whole-dollar amount with no decimals', () => {
    expect(formatCurrency(45000)).toBe('$45,000');
  });

  it('respects an explicit currency code', () => {
    expect(formatCurrency(1000, 'EUR')).toBe('€1,000');
  });

  it('returns "—" for undefined/null/NaN', () => {
    expect(formatCurrency(undefined)).toBe('—');
    expect(formatCurrency(null as unknown as undefined)).toBe('—');
    expect(formatCurrency(Number.NaN)).toBe('—');
  });
});

describe('statusLabel', () => {
  it('title-cases a snake_case status', () => {
    expect(statusLabel('in_review')).toBe('In review');
  });

  it('title-cases a kebab-case status', () => {
    expect(statusLabel('to-do')).toBe('To do');
  });

  it('leaves an already-plain word capitalized correctly', () => {
    expect(statusLabel('done')).toBe('Done');
  });
});

describe('timeAgo', () => {
  it('returns "just now" for under a minute', () => {
    expect(timeAgo(new Date(now - 10_000).toISOString(), now)).toBe('just now');
  });

  it('formats minutes', () => {
    expect(timeAgo(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5m ago');
  });

  it('formats hours', () => {
    expect(timeAgo(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3h ago');
  });

  it('formats days', () => {
    expect(timeAgo(new Date(now - 2 * 86_400_000).toISOString(), now)).toBe('2d ago');
  });

  it('formats months', () => {
    expect(timeAgo(new Date(now - 60 * 86_400_000).toISOString(), now)).toBe('2mo ago');
  });

  it('formats years', () => {
    expect(timeAgo(new Date(now - 400 * 86_400_000).toISOString(), now)).toBe('1y ago');
  });

  it('never goes negative for a timestamp slightly in the future (clock skew)', () => {
    expect(timeAgo(new Date(now + 5_000).toISOString(), now)).toBe('just now');
  });

  it('returns an empty string for an unparseable timestamp', () => {
    expect(timeAgo('not-a-date', now)).toBe('');
  });
});
