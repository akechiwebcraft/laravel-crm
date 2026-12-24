import { DEFAULT_CORRELATION_HEADER, DEFAULT_TENANT_HEADER, generateCorrelationId, headersToObject } from './headers';

describe('headers', () => {
  it('exposes the canonical header names', () => {
    expect(DEFAULT_CORRELATION_HEADER).toBe('x-correlation-id');
    expect(DEFAULT_TENANT_HEADER).toBe('x-tenant-id');
  });

  describe('generateCorrelationId', () => {
    it('uses crypto.randomUUID when available', () => {
      const original = globalThis.crypto;
      Object.defineProperty(globalThis, 'crypto', {
        value: { randomUUID: () => 'fixed-uuid' },
        configurable: true,
      });
      expect(generateCorrelationId()).toBe('fixed-uuid');
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
    });

    it('falls back to getRandomValues when randomUUID is unavailable', () => {
      const original = globalThis.crypto;
      Object.defineProperty(globalThis, 'crypto', {
        value: {
          getRandomValues: (arr: Uint8Array) => {
            arr.fill(0xab);
            return arr;
          },
        },
        configurable: true,
      });
      const id = generateCorrelationId();
      expect(id).toBe('ab'.repeat(16));
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
    });

    it('falls back to Math.random when crypto is entirely unavailable', () => {
      const original = globalThis.crypto;
      Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
      const id = generateCorrelationId();
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
    });

    it('generates a different id on each call', () => {
      const a = generateCorrelationId();
      const b = generateCorrelationId();
      expect(a).not.toBe(b);
    });
  });

  describe('headersToObject', () => {
    it('flattens an AxiosHeaders-like object via toJSON()', () => {
      const headers = { toJSON: () => ({ 'x-a': '1', 'x-b': 2 }) };
      expect(headersToObject(headers)).toEqual({ 'x-a': '1', 'x-b': '2' });
    });

    it('flattens a plain object', () => {
      expect(headersToObject({ 'content-type': 'application/json' })).toEqual({
        'content-type': 'application/json',
      });
    });

    it('returns an empty object for null/undefined/non-object input', () => {
      expect(headersToObject(null)).toEqual({});
      expect(headersToObject(undefined)).toEqual({});
      expect(headersToObject('nope')).toEqual({});
    });
  });
});
