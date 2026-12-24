/**
 * The one guarantee every indexing call site depends on: projecting a record
 * into the search index can never fail the business write that triggered it.
 *
 * `index`/`remove` swallow transport failures, but the code that *builds* the
 * document runs inline in the caller's write path, and a bug there throws
 * before the client is ever reached. `safely` is where that is contained, so
 * these specs are what stop "search-service is unreachable" or "a projection
 * read a null" from becoming "you cannot save a ticket".
 */
import { SearchIndexClient } from './search-index.client';

describe('SearchIndexClient', () => {
  let client: SearchIndexClient;

  beforeEach(() => {
    client = new SearchIndexClient();
    jest.spyOn(client['logger'], 'warn').mockImplementation(() => undefined);
  });

  describe('safely', () => {
    it('does not rethrow when the projection throws', () => {
      // The realistic shape: a field the projection assumed was present.
      expect(() =>
        client.safely(() => {
          const row = {} as { periodStart?: Date };
          row.periodStart!.toISOString();
        }),
      ).not.toThrow();
    });

    it('logs the failure rather than passing silently', () => {
      const warn = jest.spyOn(client['logger'], 'warn');
      client.safely(() => {
        throw new Error('projection blew up');
      });
      // Swallowed is not the same as hidden — a record that stopped being
      // indexed with no trace is a bug nobody can find.
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('projection blew up'));
    });

    it('runs the projection exactly once on the happy path', () => {
      const project = jest.fn();
      client.safely(project);
      expect(project).toHaveBeenCalledTimes(1);
    });
  });

  describe('send', () => {
    it('does nothing when no search-service URL is configured', async () => {
      // The URL is read once in the constructor, and this repo's test env
      // supplies one — so it has to be cleared before constructing, not after.
      const previous = process.env.SEARCH_SERVICE_URL;
      delete process.env.SEARCH_SERVICE_URL;
      const unconfigured = new SearchIndexClient();
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      // A service deployed without search wired up must not emit a doomed
      // request per write, nor log a warning on every save.
      unconfigured.index('t1', { entityType: 'lead', entityId: 'l1', title: 'Acme' });
      await Promise.resolve();
      expect(fetchSpy).not.toHaveBeenCalled();

      fetchSpy.mockRestore();
      if (previous !== undefined) process.env.SEARCH_SERVICE_URL = previous;
    });

    it('does not throw when search-service is unreachable', async () => {
      process.env.SEARCH_SERVICE_URL = 'http://search-service:3014';
      const unreachable = new SearchIndexClient();
      jest.spyOn(unreachable['logger'], 'warn').mockImplementation(() => undefined);
      const fetchSpy = jest
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new Error('ECONNREFUSED'));

      // Fire-and-forget: the caller's write already committed, so a failure
      // here is a record that is findable a moment later, not lost work.
      expect(() => unreachable.index('t1', { entityType: 'lead', entityId: 'l1', title: 'Acme' })).not.toThrow();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fetchSpy).toHaveBeenCalled();

      fetchSpy.mockRestore();
      delete process.env.SEARCH_SERVICE_URL;
    });

    it('skips the call when the tenant is missing', async () => {
      process.env.SEARCH_SERVICE_URL = 'http://search-service:3014';
      const configured = new SearchIndexClient();
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));

      // Every index row is tenant-scoped; an empty tenant would write a row
      // keyed to nothing rather than fail loudly, so it is refused here.
      configured.index('', { entityType: 'lead', entityId: 'l1', title: 'Acme' });
      await Promise.resolve();
      expect(fetchSpy).not.toHaveBeenCalled();

      fetchSpy.mockRestore();
      delete process.env.SEARCH_SERVICE_URL;
    });

    it('sends nothing for an empty batch', async () => {
      process.env.SEARCH_SERVICE_URL = 'http://search-service:3014';
      const configured = new SearchIndexClient();
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));

      configured.indexMany('t1', []);
      await Promise.resolve();
      expect(fetchSpy).not.toHaveBeenCalled();

      fetchSpy.mockRestore();
      delete process.env.SEARCH_SERVICE_URL;
    });
  });
});
