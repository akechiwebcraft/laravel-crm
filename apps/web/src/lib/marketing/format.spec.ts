import { formatDate, formatPrice, intervalSuffix } from './format';

describe('formatPrice', () => {
  it('renders integer cents as a whole-unit price', () => {
    expect(formatPrice(9900)).toBe('$99');
    expect(formatPrice(0)).toBe('$0');
  });

  it('rounds rather than truncating, so 9950 is never shown as $99', () => {
    // maximumFractionDigits: 0 rounds — the pricing page must not understate.
    expect(formatPrice(9950)).toBe('$100');
  });

  it('honours the currency code', () => {
    expect(formatPrice(9900, 'EUR')).toContain('99');
    expect(formatPrice(9900, 'EUR')).not.toContain('$');
  });
});

describe('intervalSuffix', () => {
  it.each([
    ['YEAR', '/yr'],
    ['year', '/yr'],
    ['MONTH', '/mo'],
    ['month', '/mo'],
  ])('maps %s to %s', (interval, expected) => {
    expect(intervalSuffix(interval)).toBe(expected);
  });

  it('defaults to monthly for anything unrecognised', () => {
    expect(intervalSuffix('')).toBe('/mo');
    expect(intervalSuffix('WEEK')).toBe('/mo');
  });
});

describe('formatDate', () => {
  it('formats an ISO date', () => {
    expect(formatDate('2026-07-14T00:00:00.000Z')).toMatch(/2026/);
  });

  it('returns an empty string for missing or unparseable input', () => {
    // Blog cards render this directly; a "NaN" or "Invalid Date" would ship.
    expect(formatDate()).toBe('');
    expect(formatDate(null)).toBe('');
    expect(formatDate('')).toBe('');
    expect(formatDate('not-a-date')).toBe('');
  });
});
