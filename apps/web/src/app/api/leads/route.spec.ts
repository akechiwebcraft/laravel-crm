/**
 * @jest-environment node
 *
 * Route handlers run on the server and take a Web `Request`, which jsdom does
 * not provide — importing `next/server` under jsdom fails at module load with
 * "Request is not defined". The node environment supplies the real globals.
 *
 * The site's only conversion path. Everything here is about not losing a
 * prospect: reject what the CRM would reject, with a message a human can act
 * on, and never surface a backend error verbatim.
 */
import { POST } from './route';

// The path must match what route.ts imports ('@/lib/marketing/api'). It read
// '@/lib/api' — a module that does not exist — so jest could not even resolve
// the factory and the whole suite failed to run, taking its coverage of the
// site's only conversion path with it.
jest.mock('@/lib/marketing/api', () => ({ createLead: jest.fn() }));
import { createLead } from '@/lib/marketing/api';

const createLeadMock = createLead as jest.MockedFunction<typeof createLead>;

const post = (body: unknown, raw?: string) =>
  POST(
    new Request('http://localhost:3300/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: raw ?? JSON.stringify(body),
    }),
  );

describe('POST /api/leads', () => {
  beforeEach(() => createLeadMock.mockResolvedValue(true));
  afterEach(() => jest.resetAllMocks());

  it('creates the lead and reports success', async () => {
    const res = await post({ name: 'Ada Lovelace', email: 'ada@example.com' });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(createLeadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ada Lovelace', email: 'ada@example.com' }),
    );
  });

  it('trims whitespace before validating and forwarding', async () => {
    await post({ name: '  Ada  ', email: '  ada@example.com  ', company: ' AE ' });
    expect(createLeadMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ada', email: 'ada@example.com', company: 'AE' }),
    );
  });

  it('forwards the free-text message', async () => {
    await post({ name: 'Ada', email: 'ada@example.com', message: 'Need 500 seats.' });
    expect(createLeadMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Need 500 seats.' }),
    );
  });

  it('rejects a malformed body with 400 and never calls the CRM', async () => {
    const res = await post(null, '{not json');
    expect(res.status).toBe(400);
    expect(createLeadMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing name', { email: 'ada@example.com' }],
    ['a one-character name', { name: 'A', email: 'ada@example.com' }],
    ['a whitespace-only name', { name: '   ', email: 'ada@example.com' }],
    ['a non-string name', { name: 42, email: 'ada@example.com' }],
  ])('rejects %s with 422', async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(422);
    expect(createLeadMock).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing email', { name: 'Ada' }],
    ['an address with no @', { name: 'Ada', email: 'ada.example.com' }],
    ['an address with no domain dot', { name: 'Ada', email: 'ada@example' }],
    ['an address with spaces', { name: 'Ada', email: 'ada lovelace@example.com' }],
  ])('rejects %s with 422', async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(422);
    expect(createLeadMock).not.toHaveBeenCalled();
  });

  it('returns 502 with a retry-oriented message when the CRM refuses', async () => {
    createLeadMock.mockResolvedValue(false);
    const res = await post({ name: 'Ada', email: 'ada@example.com' });
    expect(res.status).toBe(502);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/try again/i);
  });

  it('never leaks backend detail in the error message', async () => {
    createLeadMock.mockResolvedValue(false);
    const body = (await (await post({ name: 'Ada', email: 'ada@example.com' })).json()) as {
      error: string;
    };
    expect(body.error).not.toMatch(/crm|3016|localhost|tenant/i);
  });
});
