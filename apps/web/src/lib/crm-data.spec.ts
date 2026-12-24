/**
 * Rewritten for the direct-DB cutover: these used to mock `./sdk` and assert
 * the gateway call. `loadLeads` now calls `src/server/crm/leads.service.ts`.
 */
import { loadLeads, PAGE_SIZE } from './crm-data';

const listLeads = jest.fn();
jest.mock('@/server/crm/leads.service', () => ({
  listLeads: (...args: unknown[]) => listLeads(...args),
}));

const getSessionUser = jest.fn();
jest.mock('./session', () => ({
  getSessionUser: () => getSessionUser(),
}));

const ROW = {
  id: 'l1',
  name: 'Ada Lovelace',
  company: 'Analytical Engines',
  title: undefined,
  email: 'ada@example.com',
  phone: undefined,
  status: 'new',
  source: 'web',
  ownerName: undefined,
  score: 80,
  value: 5000,
  currency: 'USD',
  tags: ['priority'],
  lastActivityAt: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
  customFields: {},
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

describe('loadLeads', () => {
  beforeEach(() => {
    listLeads.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
  });

  it('scopes the query to the session tenant and passes the filter through', async () => {
    listLeads.mockResolvedValue(page([ROW], { page: 2, pageSize: 10, totalItems: 25, totalPages: 3 }));

    const result = await loadLeads({ page: 2, pageSize: 10, search: 'ada', status: 'new' });

    expect(listLeads).toHaveBeenCalledWith('t1', {
      page: 2,
      pageSize: 10,
      search: 'ada',
      status: 'new',
      source: undefined,
      sort: undefined,
    });
    expect(result.page).toBe(2);
    expect(result.totalItems).toBe(25);
    expect(result.totalPages).toBe(3);
    expect(result.items[0].name).toBe('Ada Lovelace');
  });

  it('defaults to page 1 / PAGE_SIZE when the query carries no pagination', async () => {
    listLeads.mockResolvedValue(page([ROW]));

    await loadLeads({});

    expect(listLeads).toHaveBeenCalledWith('t1', expect.objectContaining({ page: 1, pageSize: PAGE_SIZE }));
  });

  it('never reports zero pages, even for an empty result', async () => {
    listLeads.mockResolvedValue(page([], { totalItems: 0, totalPages: 0 }));

    const result = await loadLeads({});

    expect(result.items).toEqual([]);
    expect(result.totalPages).toBe(1);
  });

  it('returns an error result when there is no session, without calling the service', async () => {
    getSessionUser.mockResolvedValue(null);

    const result = await loadLeads({});

    expect(listLeads).not.toHaveBeenCalled();
    expect(result.error).toBe('Not signed in');
    expect(result.items).toEqual([]);
  });

  it('is tolerant: a thrown query resolves to an empty, error-carrying result', async () => {
    listLeads.mockRejectedValue(new Error('connection terminated'));

    const result = await loadLeads({ page: 3, pageSize: 10 });

    expect(result).toEqual({
      items: [],
      page: 3,
      pageSize: 10,
      totalItems: 0,
      totalPages: 1,
      error: 'Failed to load leads',
    });
  });
});
