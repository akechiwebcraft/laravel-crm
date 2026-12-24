/**
 * Rewritten for the direct-DB cutover: these used to mock `./sdk` and assert
 * the gateway call. `loadProjectRequests` now calls
 * `src/server/project/project-requests.service.ts`.
 */
import { loadProjectRequests, PAGE_SIZE } from './project-requests-data';

const listProjectRequests = jest.fn();
jest.mock('@/server/project/project-requests.service', () => ({
  listProjectRequests: (...args: unknown[]) => listProjectRequests(...args),
}));

const getSessionUser = jest.fn();
jest.mock('./session', () => ({
  getSessionUser: () => getSessionUser(),
}));

const ROW = {
  id: 'r1',
  title: 'New CRM Module',
  description: undefined,
  status: 'submitted',
  priority: 'high',
  department: 'Sales',
  requestedById: undefined,
  requestedBy: 'Ada Lovelace',
  budget: 12000,
  currency: 'USD',
  decidedBy: undefined,
  decidedAt: null,
  decisionNote: undefined,
  projectId: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

function page(items: unknown[], pagination: Record<string, unknown> = {}) {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: PAGE_SIZE,
      totalItems: items.length,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
      ...pagination,
    },
  };
}

describe('loadProjectRequests', () => {
  beforeEach(() => {
    listProjectRequests.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
  });

  it('scopes the query to the session tenant and passes the filter through', async () => {
    listProjectRequests.mockResolvedValue(
      page([ROW], { page: 2, pageSize: 12, totalItems: 25, totalPages: 3 }),
    );

    const result = await loadProjectRequests({ page: 2, pageSize: 12, search: 'crm', status: 'submitted' });

    expect(listProjectRequests).toHaveBeenCalledWith('t1', {
      page: 2,
      pageSize: 12,
      search: 'crm',
      status: 'submitted',
      sort: undefined,
    });
    expect(result.page).toBe(2);
    expect(result.totalItems).toBe(25);
    expect(result.totalPages).toBe(3);
    expect(result.items[0].title).toBe('New CRM Module');
  });

  it('defaults to page 1 / PAGE_SIZE when the query carries no pagination', async () => {
    listProjectRequests.mockResolvedValue(page([ROW]));

    await loadProjectRequests({});

    expect(listProjectRequests).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({ page: 1, pageSize: PAGE_SIZE }),
    );
  });

  it('never reports zero pages, even for an empty result', async () => {
    listProjectRequests.mockResolvedValue(page([], { totalItems: 0, totalPages: 0 }));

    const result = await loadProjectRequests({});

    expect(result.items).toEqual([]);
    expect(result.totalPages).toBe(1);
  });

  it('returns an error result when there is no session, without calling the service', async () => {
    getSessionUser.mockResolvedValue(null);

    const result = await loadProjectRequests({});

    expect(listProjectRequests).not.toHaveBeenCalled();
    expect(result.error).toBe('Not signed in');
  });

  it('is tolerant: a thrown query resolves to an empty, error-carrying result', async () => {
    listProjectRequests.mockRejectedValue(new Error('connection terminated'));

    const result = await loadProjectRequests({ page: 3, pageSize: 12 });

    expect(result).toEqual({
      items: [],
      page: 3,
      pageSize: 12,
      totalItems: 0,
      totalPages: 1,
      error: 'Failed to load project requests',
    });
  });
});
