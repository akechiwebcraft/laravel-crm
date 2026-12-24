import { BULK_MAX_ITEMS, BulkItemError, resolveBulkIds, runBulk } from './bulk';
import { ValidationException } from '../exceptions/domain.exception';

describe('bulk handler', () => {
  describe('resolveBulkIds', () => {
    it('uses explicit ids when provided', async () => {
      const { ids, capped } = await resolveBulkIds({ ids: ['a', 'b'] }, async () => ['x']);
      expect(ids).toEqual(['a', 'b']);
      expect(capped).toBe(false);
    });

    it('de-duplicates ids preserving order', async () => {
      const { ids } = await resolveBulkIds({ ids: ['a', 'b', 'a', 'c'] }, async () => []);
      expect(ids).toEqual(['a', 'b', 'c']);
    });

    it('resolves via filter when no ids given', async () => {
      const resolver = jest.fn(async () => ['1', '2', '3']);
      const { ids } = await resolveBulkIds({ filter: { status: 'new' } }, resolver);
      expect(resolver).toHaveBeenCalledWith({ status: 'new' });
      expect(ids).toEqual(['1', '2', '3']);
    });

    it('throws when neither ids nor filter given', async () => {
      await expect(resolveBulkIds({}, async () => [])).rejects.toBeInstanceOf(ValidationException);
    });

    it('caps at BULK_MAX_ITEMS', async () => {
      const many = Array.from({ length: BULK_MAX_ITEMS + 500 }, (_, i) => `id-${i}`);
      const { ids, capped } = await resolveBulkIds({ ids: many }, async () => []);
      expect(ids).toHaveLength(BULK_MAX_ITEMS);
      expect(capped).toBe(true);
    });
  });

  describe('runBulk', () => {
    it('reports all succeeded', async () => {
      const result = await runBulk(['a', 'b'], async () => undefined);
      expect(result).toMatchObject({ total: 2, succeeded: 2, failed: 0 });
      expect(result.failures).toEqual([]);
    });

    it('collects partial failures without aborting the run', async () => {
      const result = await runBulk(['ok', 'bad', 'ok2'], async (id) => {
        if (id === 'bad') throw new BulkItemError('FORBIDDEN', 'not allowed');
      });
      expect(result.succeeded).toBe(2);
      expect(result.failed).toBe(1);
      expect(result.failures).toEqual([{ id: 'bad', code: 'FORBIDDEN', message: 'not allowed' }]);
    });

    it('extracts code from DomainException-shaped errors', async () => {
      const result = await runBulk(['x'], async () => {
        throw Object.assign(new Error('gone'), { code: 'NOT_FOUND' });
      });
      expect(result.failures[0]).toEqual({ id: 'x', code: 'NOT_FOUND', message: 'gone' });
    });

    it('falls back to INTERNAL_ERROR for unknown errors', async () => {
      const result = await runBulk(['x'], async () => {
        throw new Error('boom');
      });
      expect(result.failures[0].code).toBe('INTERNAL_ERROR');
    });

    it('propagates the capped flag', async () => {
      const result = await runBulk(['a'], async () => undefined, { capped: true });
      expect(result.capped).toBe(true);
    });
  });
});
