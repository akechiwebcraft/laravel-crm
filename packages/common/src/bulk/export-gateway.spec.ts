import { ExportGateway, type ExportRequest } from './export-gateway';
import { CSV_BOM } from '../csv/csv';

interface Row {
  id: string;
  name: string;
}

function makeRequest(overrides: Partial<ExportRequest<Row>> = {}): ExportRequest<Row> {
  return {
    tenantId: 't1',
    userId: 'u1',
    entity: 'crm.lead',
    filename: 'leads.csv',
    columns: [
      { header: 'Id', value: (r) => r.id },
      { header: 'Name', value: (r) => r.name },
    ],
    count: async () => 2,
    fetchRows: async () => [
      { id: '1', name: 'Ada' },
      { id: '2', name: 'Grace' },
    ],
    ...overrides,
  };
}

describe('ExportGateway', () => {
  afterEach(() => jest.restoreAllMocks());

  it('streams synchronously when under the threshold', async () => {
    const gateway = new ExportGateway({ opsServiceUrl: 'http://ops', syncThreshold: 5000 });
    const outcome = await gateway.export(makeRequest());
    expect(outcome.mode).toBe('sync');
    if (outcome.mode === 'sync') {
      expect(outcome.rowCount).toBe(2);
      expect(outcome.content.startsWith(CSV_BOM)).toBe(true);
      expect(outcome.content).toContain('Ada');
    }
  });

  it('registers an async job when over the threshold', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ data: { id: 'job-1', status: 'PROCESSING' } }), { status: 201 }),
      );
    const gateway = new ExportGateway({ opsServiceUrl: 'http://ops', syncThreshold: 1 });
    const outcome = await gateway.export(makeRequest({ count: async () => 9000 }));
    expect(outcome.mode).toBe('async');
    if (outcome.mode === 'async') {
      expect(outcome.jobId).toBe('job-1');
    }
    // allow the fire-and-forget generation microtask to run
    await new Promise((r) => setTimeout(r, 0));
    // create + complete calls
    const paths = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(paths.some((p) => p.endsWith('/api/v1/exports'))).toBe(true);
    expect(paths.some((p) => p.includes('/complete'))).toBe(true);
  });

  it('reports failure to ops-service when generation throws', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/api/v1/exports')) {
        return new Response(JSON.stringify({ data: { id: 'job-2', status: 'PROCESSING' } }), { status: 201 });
      }
      return new Response('{}', { status: 200 });
    });
    const gateway = new ExportGateway({ opsServiceUrl: 'http://ops', syncThreshold: 1 });
    await gateway.export(
      makeRequest({
        count: async () => 9000,
        fetchRows: async () => {
          throw new Error('db down');
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 0));
    const paths = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(paths.some((p) => p.includes('/fail'))).toBe(true);
  });
});
