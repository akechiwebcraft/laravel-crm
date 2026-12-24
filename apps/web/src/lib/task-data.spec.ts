/**
 * Rewritten for the direct-DB cutover: these used to mock `./sdk` and assert
 * the gateway call. The loader now calls `src/server/task/tasks.service.ts`,
 * so the service is mocked and the assertions follow it.
 */
import { loadTasks, loadSprints } from './task-data';

const listTasks = jest.fn();
const listSprints = jest.fn();
jest.mock('@/server/task/tasks.service', () => ({
  listTasks: (...args: unknown[]) => listTasks(...args),
  listSprints: (...args: unknown[]) => listSprints(...args),
}));

const getSessionUser = jest.fn();
jest.mock('./session', () => ({
  getSessionUser: () => getSessionUser(),
}));

const TASK_ROW = {
  id: 't1',
  key: 'ROC-1',
  title: 'Fix bug',
  description: undefined,
  type: 'task',
  status: 'todo',
  priority: 'high',
  assigneeId: undefined,
  assigneeName: undefined,
  projectId: undefined,
  sprintId: null,
  epicId: null,
  parentId: null,
  depth: 0,
  orderKey: 'a0',
  storyPoints: undefined,
  labels: ['backend'],
  startDate: null,
  dueDate: null,
  completedAt: null,
  estimateHours: undefined,
  remainingHours: undefined,
  loggedHours: 0,
  blockedReason: undefined,
  archivedAt: null,
  checklist: [],
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

function page(items: unknown[]) {
  return {
    items,
    pagination: {
      page: 1,
      pageSize: 100,
      totalItems: items.length,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
}

describe('loadTasks', () => {
  beforeEach(() => {
    listTasks.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
  });

  it('scopes to the session tenant and caller, and forwards the backlog filter', async () => {
    listTasks.mockResolvedValue(page([TASK_ROW]));

    const result = await loadTasks({ scope: 'backlog' });

    expect(listTasks).toHaveBeenCalledWith('t1', 'u1', expect.objectContaining({ scope: 'backlog' }));
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('t1');
    expect(result[0].labels).toEqual(['backend']);
  });

  it('asks for a single page at the service page-size ceiling, since the Backlog has no pager', async () => {
    listTasks.mockResolvedValue(page([]));

    await loadTasks({});

    expect(listTasks).toHaveBeenCalledWith('t1', 'u1', expect.objectContaining({ pageSize: 100 }));
  });

  it('returns an empty array when there is no session, without calling the service', async () => {
    getSessionUser.mockResolvedValue(null);

    expect(await loadTasks({})).toEqual([]);
    expect(listTasks).not.toHaveBeenCalled();
  });

  it('is tolerant: a thrown query resolves to an empty array instead of throwing', async () => {
    listTasks.mockRejectedValue(new Error('connection terminated'));

    expect(await loadTasks({})).toEqual([]);
  });
});

describe('loadSprints', () => {
  beforeEach(() => {
    listSprints.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
  });

  it('returns the tenant sprint list', async () => {
    listSprints.mockResolvedValue([
      { id: 's1', name: 'Sprint 1', goal: undefined, status: 'active', startDate: null, endDate: null },
    ]);

    const result = await loadSprints();

    expect(listSprints).toHaveBeenCalledWith('t1');
    expect(result).toEqual([
      { id: 's1', name: 'Sprint 1', goal: undefined, status: 'active', startDate: null, endDate: null },
    ]);
  });

  it('returns an empty array when there is no session', async () => {
    getSessionUser.mockResolvedValue(null);

    expect(await loadSprints()).toEqual([]);
    expect(listSprints).not.toHaveBeenCalled();
  });

  it('is tolerant: a thrown query resolves to an empty array instead of throwing', async () => {
    listSprints.mockRejectedValue(new Error('boom'));

    expect(await loadSprints()).toEqual([]);
  });
});
