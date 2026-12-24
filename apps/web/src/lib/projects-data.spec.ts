/**
 * These cases used to mock `./sdk` and assert the gateway call this loader
 * made. It now calls `src/server/project/projects.service.ts` directly, so the
 * service is mocked instead and the assertions moved with it: that the session
 * supplies the tenant, that the filter reaches the service intact, and that a
 * failure still degrades to an empty, error-carrying result.
 */
import { loadProjects, PAGE_SIZE } from './projects-data';

const listProjects = jest.fn();
jest.mock('@/server/project/projects.service', () => ({
  listProjects: (...args: unknown[]) => listProjects(...args),
}));

const getSessionUser = jest.fn();
jest.mock('./session', () => ({
  getSessionUser: () => getSessionUser(),
}));

/** The service's own return shape: rows plus a pagination envelope. */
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

const ROW = {
  id: 'p1',
  name: 'Project One',
  code: null,
  client: null,
  clientId: null,
  clientName: null,
  description: null,
  status: 'ACTIVE',
  priority: 'MEDIUM',
  progress: 0,
  budget: null,
  currency: 'USD',
  startDate: null,
  dueDate: null,
  isInternal: false,
  memberCount: 3,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-02T00:00:00.000Z',
};

describe('loadProjects', () => {
  beforeEach(() => {
    listProjects.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
  });

  it('scopes the query to the session tenant and passes the filter through', async () => {
    listProjects.mockResolvedValue(
      page([ROW], { page: 2, pageSize: 12, totalItems: 25, totalPages: 3 }),
    );

    const result = await loadProjects({ page: 2, pageSize: 12, search: 'acme', status: 'active' });

    expect(listProjects).toHaveBeenCalledWith('t1', {
      page: 2,
      pageSize: 12,
      search: 'acme',
      status: 'active',
      sort: undefined,
      internal: undefined,
    });
    expect(result.page).toBe(2);
    expect(result.totalItems).toBe(25);
    expect(result.totalPages).toBe(3);
    expect(result.items).toHaveLength(1);
  });

  it('maps a row onto the SDK Project shape the components are typed against', async () => {
    listProjects.mockResolvedValue(page([ROW]));

    const [project] = (await loadProjects({})).items;

    expect(project).toEqual({
      id: 'p1',
      name: 'Project One',
      code: undefined,
      client: undefined,
      clientId: null,
      clientName: null,
      description: undefined,
      status: 'ACTIVE',
      priority: 'MEDIUM',
      progress: 0,
      budget: undefined,
      currency: 'USD',
      startDate: null,
      dueDate: null,
      memberCount: 3,
      isInternal: false,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-02T00:00:00.000Z',
    });
  });

  it('defaults to page 1 / PAGE_SIZE when the query carries no pagination', async () => {
    listProjects.mockResolvedValue(page([ROW]));

    await loadProjects({});

    expect(listProjects).toHaveBeenCalledWith('t1', expect.objectContaining({ page: 1, pageSize: PAGE_SIZE }));
  });

  it('never reports zero pages, even for an empty result', async () => {
    listProjects.mockResolvedValue(page([], { totalItems: 0, totalPages: 0 }));

    const result = await loadProjects({});

    expect(result.items).toEqual([]);
    expect(result.totalPages).toBe(1);
  });

  it('returns an error result when there is no session, without calling the service', async () => {
    getSessionUser.mockResolvedValue(null);

    const result = await loadProjects({ page: 3, pageSize: 12 });

    expect(listProjects).not.toHaveBeenCalled();
    expect(result).toEqual({
      items: [],
      page: 3,
      pageSize: 12,
      totalItems: 0,
      totalPages: 1,
      error: 'Not signed in',
    });
  });

  it('is tolerant: a thrown query resolves to an empty, error-carrying result', async () => {
    listProjects.mockRejectedValue(new Error('connection terminated'));

    const result = await loadProjects({ page: 3, pageSize: 12 });

    expect(result).toEqual({
      items: [],
      page: 3,
      pageSize: 12,
      totalItems: 0,
      totalPages: 1,
      error: 'Failed to load projects',
    });
  });
});
