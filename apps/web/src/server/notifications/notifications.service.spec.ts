import { listNotifications, markNotificationRead } from './notifications.service';
// jest.mock below is hoisted, so this is the mocked class.
import { LaravelError } from '../laravel/client';

const laravelPage = jest.fn();
const laravel = jest.fn();

jest.mock('../laravel/client', () => {
  class LaravelError extends Error {
    constructor(
      readonly status: number,
      message: string,
      readonly code: string,
    ) {
      super(message);
    }
  }
  return {
    LaravelError,
    laravelPage: (...args: unknown[]) => laravelPage(...args),
    laravel: (...args: unknown[]) => laravel(...args),
  };
});


describe('listNotifications', () => {
  beforeEach(() => laravelPage.mockReset());

  it("asks Laravel for the caller's newest notifications and maps them to the BFF shape", async () => {
    laravelPage.mockResolvedValue({
      items: [
        { id: 'n1', category: 'task', title: 'Hi', body: 'Body', readAt: null, createdAt: '2026-09-29T00:00:00+00:00' },
        { id: 'n2', category: null, title: null, body: null, readAt: '2026-09-30T00:00:00+00:00', createdAt: '2026-09-28T00:00:00+00:00' },
      ],
      pagination: {},
    });

    const result = await listNotifications('t1', 'u1', 20);

    expect(laravelPage).toHaveBeenCalledWith('notifications', { pageSize: 20 });
    expect(result).toEqual([
      { id: 'n1', channel: 'in_app', subject: 'Hi', body: 'Body', status: 'SENT', readAt: null, createdAt: '2026-09-29T00:00:00+00:00' },
      {
        id: 'n2',
        channel: 'in_app',
        subject: null,
        body: '',
        status: 'READ',
        readAt: '2026-09-30T00:00:00+00:00',
        createdAt: '2026-09-28T00:00:00+00:00',
      },
    ]);
  });
});

describe('markNotificationRead', () => {
  beforeEach(() => laravel.mockReset());

  it('marks it read at Laravel and reports success', async () => {
    laravel.mockResolvedValue({});
    await expect(markNotificationRead('t1', 'u1', 'n1')).resolves.toBe(true);
    expect(laravel).toHaveBeenCalledWith('notifications/n1/read', { method: 'POST' });
  });

  it("returns false when Laravel answers 404 (not the caller's, or gone)", async () => {
    laravel.mockRejectedValue(new LaravelError(404, 'Not found', 'NOT_FOUND'));
    await expect(markNotificationRead('t1', 'u1', 'n1')).resolves.toBe(false);
  });

  it('lets any other failure through', async () => {
    laravel.mockRejectedValue(new LaravelError(502, 'down', 'BACKEND_UNAVAILABLE'));
    await expect(markNotificationRead('t1', 'u1', 'n1')).rejects.toThrow('down');
  });
});
