/**
 * @jest-environment node
 *
 * Route Handlers use the web Request/Response globals, which jsdom (this
 * project's default jest environment) doesn't provide — same fix
 * apps/web/src/app/api/consent/route.spec.ts already established.
 *
 * This route used to be a dumb gateway pipe, and its only test asserted that
 * it forwarded to `/timesheets`. It now writes `@rocketcrm/db` directly, so
 * what is worth asserting changed completely: that the body the Week Editor
 * actually sends is accepted, that malformed input is rejected rather than
 * half-written, and — most importantly — that the owner comes from the
 * session and never from the request body.
 */
import { POST } from './route';

const saveWeek = jest.fn();
jest.mock('@/server/timesheet/timesheets.service', () => ({
  saveWeek: (...args: unknown[]) => saveWeek(...args),
}));

const getSessionUser = jest.fn();
jest.mock('@/lib/session', () => ({
  getSessionUser: () => getSessionUser(),
}));

/**
 * `withAuth` is exercised in its own tests; here it is stubbed to a pass-
 * through that injects a principal, so these cases test the handler's own
 * parsing and scoping rather than re-testing the guard.
 */
jest.mock('@/server/shared/auth/with-auth', () => ({
  withAuth:
    (handler: (req: unknown, ctx: unknown, user: unknown) => unknown) =>
    (req: unknown) =>
      handler(req, undefined, {
        userId: 'u1',
        tenantId: 't1',
        sessionId: 's1',
        roles: [],
        permissions: ['timesheet.create'],
      }),
}));

/**
 * `withAuth` hands back a `(req, ctx)` handler, so both arguments are passed
 * here even though this route has no dynamic segment to receive.
 */
function call(body: unknown): Promise<Response> {
  const req = new Request('http://localhost/api/timesheets', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return POST(req as never, undefined as never) as unknown as Promise<Response>;
}

const WEEK = {
  periodStart: '2026-06-22',
  periodEnd: '2026-06-28',
  status: 'submitted',
  projectId: 'p1',
  entries: [
    { date: '2026-06-22', hours: 7.5, taskName: 'Build the thing', note: 'n' },
    { date: '2026-06-23', hours: 8 },
  ],
};

describe('POST /api/timesheets', () => {
  beforeEach(() => {
    saveWeek.mockReset();
    getSessionUser.mockReset();
    getSessionUser.mockResolvedValue({
      userId: 'u1',
      tenantId: 't1',
      email: 'ada@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
    saveWeek.mockResolvedValue({ id: 'ts1', status: 'submitted' });
  });

  it('saves the whole week the editor posts, scoped to the session principal', async () => {
    const res = await call(WEEK);

    expect(res.status).toBe(200);
    expect(saveWeek).toHaveBeenCalledWith('t1', 'u1', 'Ada Lovelace', {
      periodStart: '2026-06-22',
      periodEnd: '2026-06-28',
      projectId: 'p1',
      status: 'submitted',
      entries: [
        {
          date: '2026-06-22',
          hours: 7.5,
          projectId: undefined,
          taskId: undefined,
          taskName: 'Build the thing',
          billable: undefined,
          note: 'n',
        },
        {
          date: '2026-06-23',
          hours: 8,
          projectId: undefined,
          taskId: undefined,
          taskName: undefined,
          billable: undefined,
          note: undefined,
        },
      ],
    });
  });

  it('takes the owner from the session, ignoring any userId in the body', async () => {
    await call({ ...WEEK, userId: 'someone-else', ownerName: 'Mallory' });

    const [tenantId, userId, ownerName] = saveWeek.mock.calls[0];
    expect(tenantId).toBe('t1');
    expect(userId).toBe('u1');
    expect(ownerName).toBe('Ada Lovelace');
  });

  it('falls back to the email when the session carries no name', async () => {
    getSessionUser.mockResolvedValue({
      userId: 'u1',
      tenantId: 't1',
      email: 'ada@example.com',
    });

    await call(WEEK);

    expect(saveWeek.mock.calls[0][2]).toBe('ada@example.com');
  });

  it('rejects a non-JSON body', async () => {
    const res = await call('not json');

    expect(res.status).toBe(400);
    expect(saveWeek).not.toHaveBeenCalled();
  });

  it('rejects a missing or malformed period', async () => {
    const res = await call({ ...WEEK, periodStart: 'last tuesday' });

    expect(res.status).toBe(400);
    expect(saveWeek).not.toHaveBeenCalled();
  });

  it('rejects an entry with a non-numeric or negative hours value', async () => {
    const bad = await call({ ...WEEK, entries: [{ date: '2026-06-22', hours: 'lots' }] });
    expect(bad.status).toBe(400);

    const negative = await call({ ...WEEK, entries: [{ date: '2026-06-22', hours: -1 }] });
    expect(negative.status).toBe(400);

    expect(saveWeek).not.toHaveBeenCalled();
  });

  it('accepts a week with no entries at all (clearing the week)', async () => {
    const res = await call({ ...WEEK, entries: [] });

    expect(res.status).toBe(200);
    expect(saveWeek.mock.calls[0][3].entries).toEqual([]);
  });
});
