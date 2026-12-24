import { parsePageSizeParam } from './pagination';

describe('parsePageSizeParam', () => {
  it('parses a valid positive integer', () => {
    expect(parsePageSizeParam('50', 20)).toBe(50);
  });

  it('falls back on missing/invalid/non-positive input', () => {
    expect(parsePageSizeParam(undefined, 20)).toBe(20);
    expect(parsePageSizeParam('abc', 20)).toBe(20);
    expect(parsePageSizeParam('0', 20)).toBe(20);
    expect(parsePageSizeParam('-5', 20)).toBe(20);
  });

  it('caps at 100', () => {
    expect(parsePageSizeParam('500', 20)).toBe(100);
  });
});
