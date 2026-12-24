/**
 * Specs for the doc-24 legacy-approval freeze guard.
 *
 * Three behaviours matter and each is a way to get this badly wrong:
 * refusing when a workflow owns the record (the point), *not* refusing when
 * the workflow itself is the caller (or every seeded workflow deadlocks
 * against its own approve action), and not refusing when workflow-service is
 * unreachable (or one service being down stops every approval on the
 * platform).
 */
import { ConflictException, RequestContext, WorkflowClaimClient } from '../index';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ID = '22222222-2222-4222-8222-222222222222';

function makeClient(url = 'http://workflow-service:3024'): WorkflowClaimClient {
  const config = { get: (key: string) => (key === 'workflowServiceUrl' ? url : undefined) };
  return new WorkflowClaimClient(config as never);
}

function mockFetch(body: unknown, ok = true) {
  const fn = jest.fn(async (..._args: unknown[]) => ({ ok, json: async () => body }) as unknown as Response);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe('WorkflowClaimClient', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reports a claim when a RUNNING instance owns the record', async () => {
    mockFetch({ data: { claimed: true, instanceId: 'wf-1', definitionKey: 'system.timesheet-approval' } });
    const claim = await makeClient().claim(TENANT, 'timesheet', ID);
    expect(claim).toMatchObject({ claimed: true, instanceId: 'wf-1' });
  });

  it('sends the entity as query params, not a path segment', async () => {
    const fetchMock = mockFetch({ data: { claimed: false } });
    await makeClient().claim(TENANT, 'project-request', ID);
    const url = fetchMock.mock.calls[0][0] as unknown as string;
    expect(url).toContain('/api/v1/workflows/instances/claim?');
    expect(url).toContain('entityType=project-request');
    expect(url).toContain(`entityId=${ID}`);
  });

  it('assertNotClaimed throws ConflictException naming the workflow', async () => {
    mockFetch({ data: { claimed: true, instanceId: 'wf-1', definitionKey: 'system.timesheet-approval' } });
    await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).rejects.toBeInstanceOf(ConflictException);
    await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).rejects.toThrow(
      /system\.timesheet-approval/,
    );
  });

  it('assertNotClaimed passes when nothing claims the record', async () => {
    mockFetch({ data: { claimed: false } });
    await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).resolves.toBeUndefined();
  });

  it('does not block the workflow acting on its own record', async () => {
    // The seeded workflows approve by calling these very routes. Without this
    // exemption the instance waits on an approval it is itself forbidden from
    // making — a deadlock, not a stale row.
    const fetchMock = mockFetch({ data: { claimed: true, instanceId: 'wf-1' } });
    await RequestContext.run({ correlationId: 'c1', workflowActor: 'wf-1' }, async () => {
      await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).resolves.toBeUndefined();
    });
    // And it does not even ask — the exemption short-circuits the lookup.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails open when workflow-service is unreachable', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).resolves.toBeUndefined();
  });

  it('fails open on a non-2xx response', async () => {
    mockFetch({}, false);
    await expect(makeClient().assertNotClaimed(TENANT, 'timesheet', ID)).resolves.toBeUndefined();
  });

  it('fails open when no URL is configured, without attempting a request', async () => {
    const fetchMock = mockFetch({ data: { claimed: true } });
    await expect(makeClient('').assertNotClaimed(TENANT, 'timesheet', ID)).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
