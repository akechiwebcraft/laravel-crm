/**
 * @jest-environment node
 *
 * GDPR consent capture (doc 28). The contract that matters: this endpoint is
 * fired-and-forgotten by the contact form *after* a lead is captured, so it must
 * never report failure back to a user whose lead already succeeded — and it must
 * never hang waiting on audit-service.
 */
import { POST } from './route';

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost:3300/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );

describe('POST /api/consent', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 201 } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => jest.resetAllMocks());

  it('forwards the consent record to audit-service', async () => {
    const res = await post({ email: 'ada@example.com', source: 'MARKETING_LEAD_CAPTURE', granted: true });
    expect(res.status).toBe(200);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/v1/compliance/consent');
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      email: 'ada@example.com',
      source: 'MARKETING_LEAD_CAPTURE',
      granted: true,
    });
  });

  it('defaults source, version and granted when the caller omits them', async () => {
    await post({ email: 'ada@example.com' });
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toMatchObject({
      source: 'MARKETING_LEAD_CAPTURE',
      version: '2026-07',
      granted: true,
    });
  });

  it('passes the originating IP and user agent through for the consent record', async () => {
    await post({ email: 'ada@example.com' }, { 'x-forwarded-for': '203.0.113.7', 'user-agent': 'Firefox/1' });
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers['x-forwarded-for']).toBe('203.0.113.7');
    expect(headers['user-agent']).toBe('Firefox/1');
  });

  it('bounds the upstream call so a hung audit-service cannot hold the handler', async () => {
    await post({ email: 'ada@example.com' });
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects a malformed body with 400', async () => {
    const res = await post('{not json');
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a missing email with 422', async () => {
    expect((await post({ granted: true })).status).toBe(422);
    expect((await post({ email: '   ' })).status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still answers ok when audit-service is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await post({ email: 'ada@example.com' });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
  });
});
