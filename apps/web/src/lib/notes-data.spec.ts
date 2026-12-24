import { loadNotes } from './notes-data';
import type { SessionUser } from './types';

const getSessionUser = jest.fn();
jest.mock('./session', () => ({ getSessionUser: () => getSessionUser() }));

const listNotes = jest.fn();
jest.mock('@/server/notes/notes.service', () => ({
  listNotes: (...args: unknown[]) => listNotes(...args),
}));

const user: SessionUser = {
  userId: 'u1',
  tenantId: 't1',
  email: 'a@b.com',
  branches: ['portal'],
  roles: [],
  permissions: [],
};

describe('loadNotes', () => {
  beforeEach(() => {
    getSessionUser.mockReset();
    listNotes.mockReset();
  });

  it('returns an empty list when signed out', async () => {
    getSessionUser.mockResolvedValue(null);
    const notes = await loadNotes();
    expect(notes).toEqual([]);
    expect(listNotes).not.toHaveBeenCalled();
  });

  it('passes includeArchived through and maps Prisma Date fields to ISO strings', async () => {
    getSessionUser.mockResolvedValue(user);
    listNotes.mockResolvedValue([
      {
        id: 'n1',
        text: 'Hi',
        color: 'amber',
        category: 'General',
        status: 'Not Started',
        archived: false,
        order: 0,
        createdAt: new Date('2026-09-29T00:00:00.000Z'),
        updatedAt: new Date('2026-09-29T01:00:00.000Z'),
      },
    ]);

    const notes = await loadNotes(true);
    expect(listNotes).toHaveBeenCalledWith('t1', 'u1', true);
    expect(notes).toEqual([
      {
        id: 'n1',
        text: 'Hi',
        color: 'amber',
        category: 'General',
        status: 'Not Started',
        archived: false,
        order: 0,
        createdAt: '2026-09-29T00:00:00.000Z',
        updatedAt: '2026-09-29T01:00:00.000Z',
      },
    ]);
  });

  it('is tolerant: a thrown DB error resolves to an empty list', async () => {
    getSessionUser.mockResolvedValue(user);
    listNotes.mockRejectedValue(new Error('db down'));
    expect(await loadNotes()).toEqual([]);
  });
});
