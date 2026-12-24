import { loadNotifications } from './notifications-data';
import type { SessionUser } from './types';

const getSessionUser = jest.fn();
jest.mock('./session', () => ({ getSessionUser: () => getSessionUser() }));

const listNotifications = jest.fn();
jest.mock('@/server/notifications/notifications.service', () => ({
  listNotifications: (...args: unknown[]) => listNotifications(...args),
}));

const user: SessionUser = {
  userId: 'u1',
  tenantId: 't1',
  email: 'a@b.com',
  branches: ['portal'],
  roles: [],
  permissions: [],
};

describe('loadNotifications', () => {
  beforeEach(() => {
    getSessionUser.mockReset();
    listNotifications.mockReset();
  });

  it('returns an empty feed with no error when signed out', async () => {
    getSessionUser.mockResolvedValue(null);
    const feed = await loadNotifications();
    expect(feed).toEqual({ items: [] });
    expect(listNotifications).not.toHaveBeenCalled();
  });

  it("loads the caller's own notifications up to the max page size", async () => {
    getSessionUser.mockResolvedValue(user);
    listNotifications.mockResolvedValue([{ id: 'n1' }]);
    const feed = await loadNotifications();
    expect(listNotifications).toHaveBeenCalledWith('t1', 'u1', 100);
    expect(feed).toEqual({ items: [{ id: 'n1' }] });
  });

  it('is tolerant: a thrown DB error resolves to an empty feed with a preserved message', async () => {
    getSessionUser.mockResolvedValue(user);
    listNotifications.mockRejectedValue(new Error('db down'));
    const feed = await loadNotifications();
    expect(feed).toEqual({ items: [], error: 'Failed to load notifications' });
  });
});
