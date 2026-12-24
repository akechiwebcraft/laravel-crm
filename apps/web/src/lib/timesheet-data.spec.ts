/**
 * Rewritten for the direct-DB cutover: these used to mock `./sdk` and assert
 * the gateway call. The loaders now call
 * `src/server/timesheet/timesheets.service.ts`.
 *
 * The important new assertion is the self-scoping one. On the gateway path,
 * timesheet-service decided whose time a caller could read; with the query in
 * process there is no second gate, so each loader must pin `userId` to the
 * session itself — and a regression there would silently expose other
 * people's timesheets rather than fail loudly.
 */
import { loadEntries, loadTimesheets, loadTimesheetSummary } from './timesheet-data';

const listEntries = jest.fn();
const listTimesheets = jest.fn();
const timesheetSummary = jest.fn();
jest.mock('@/server/timesheet/timesheets.service', () => ({
  listEntries: (...args: unknown[]) => listEntries(...args),
  listTimesheets: (...args: unknown[]) => listTimesheets(...args),
  timesheetSummary: (...args: unknown[]) => timesheetSummary(...args),
}));

const getSessionUser = jest.fn();
jest.mock('./session', () => ({
  getSessionUser: () => getSessionUser(),
}));

beforeEach(() => {
  getSessionUser.mockReset();
  getSessionUser.mockResolvedValue({ userId: 'u1', tenantId: 't1' });
});

describe('loadEntries', () => {
  beforeEach(() => listEntries.mockReset());

  it('scopes to the session tenant AND user, and forwards the range', async () => {
    listEntries.mockResolvedValue([{ id: 'e1', date: '2026-09-28', hours: 4 }]);

    const result = await loadEntries({ from: '2026-09-28', to: '2026-10-04' });

    expect(listEntries).toHaveBeenCalledWith('t1', {
      userId: 'u1',
      from: '2026-09-28',
      to: '2026-10-04',
      status: undefined,
    });
    expect(result).toEqual([{ id: 'e1', date: '2026-09-28', hours: 4 }]);
  });

  it('ignores any userId the caller supplies — the session owns the scope', async () => {
    listEntries.mockResolvedValue([]);

    await loadEntries({ userId: 'someone-else' } as never);

    expect(listEntries).toHaveBeenCalledWith('t1', expect.objectContaining({ userId: 'u1' }));
  });

  it('returns an empty array with no session, without calling the service', async () => {
    getSessionUser.mockResolvedValue(null);

    expect(await loadEntries({})).toEqual([]);
    expect(listEntries).not.toHaveBeenCalled();
  });

  it('is tolerant: falls back to an empty array on error', async () => {
    listEntries.mockRejectedValue(new Error('boom'));

    expect(await loadEntries({})).toEqual([]);
  });
});

describe('loadTimesheets', () => {
  beforeEach(() => listTimesheets.mockReset());

  it('scopes to the session tenant and user, and returns the page items', async () => {
    listTimesheets.mockResolvedValue({
      items: [{ id: 't1', status: 'submitted' }],
      pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });

    const result = await loadTimesheets({ status: 'submitted' });

    expect(listTimesheets).toHaveBeenCalledWith('t1', expect.objectContaining({
      userId: 'u1',
      status: 'submitted',
    }));
    expect(result).toEqual([{ id: 't1', status: 'submitted' }]);
  });

  it('returns an empty array with no session', async () => {
    getSessionUser.mockResolvedValue(null);

    expect(await loadTimesheets({})).toEqual([]);
    expect(listTimesheets).not.toHaveBeenCalled();
  });

  it('is tolerant: falls back to an empty array on error', async () => {
    listTimesheets.mockRejectedValue(new Error('boom'));

    expect(await loadTimesheets({ status: 'rejected' })).toEqual([]);
  });
});

describe('loadTimesheetSummary', () => {
  beforeEach(() => timesheetSummary.mockReset());

  it('scopes to the session tenant and user, and returns the summary', async () => {
    timesheetSummary.mockResolvedValue({
      weekHours: 32,
      billableHours: 30,
      targetHours: 40,
      submitted: false,
    });

    const result = await loadTimesheetSummary({ from: '2026-09-28', to: '2026-10-04' });

    expect(timesheetSummary).toHaveBeenCalledWith('t1', {
      userId: 'u1',
      from: '2026-09-28',
      to: '2026-10-04',
    });
    expect(result).toEqual({
      weekHours: 32,
      billableHours: 30,
      targetHours: 40,
      submitted: false,
    });
  });

  it('returns null with no session', async () => {
    getSessionUser.mockResolvedValue(null);

    expect(await loadTimesheetSummary({})).toBeNull();
    expect(timesheetSummary).not.toHaveBeenCalled();
  });

  it('is tolerant: falls back to null on error', async () => {
    timesheetSummary.mockRejectedValue(new Error('boom'));

    expect(await loadTimesheetSummary({})).toBeNull();
  });
});
