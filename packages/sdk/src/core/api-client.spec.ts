import nock from 'nock';
import { ApiClient } from './api-client';
import { noopLogger } from './logger';

const ORIGIN = 'http://sdk-test.local';
const ENVELOPE = (data: unknown) => ({ success: true, message: 'ok', data, errors: [], meta: {} });

function makeClient(overrides: Partial<ConstructorParameters<typeof ApiClient>[0]> = {}) {
  return new ApiClient({ baseURL: ORIGIN, logger: noopLogger, retry: false, ...overrides });
}

describe('ApiClient', () => {
  afterEach(() => {
    nock.cleanAll();
  });

  it('get() issues a GET and unwraps the envelope', async () => {
    nock(ORIGIN).get('/api/v1/widgets/1').reply(200, ENVELOPE({ id: '1' }));
    const client = makeClient();
    await expect(client.get('/widgets/1')).resolves.toEqual(ENVELOPE({ id: '1' }));
  });

  it('post() sends the body as JSON', async () => {
    const scope = nock(ORIGIN)
      .post('/api/v1/widgets', { name: 'thing' })
      .reply(201, ENVELOPE({ id: '1', name: 'thing' }));
    const client = makeClient();
    await client.post('/widgets', { name: 'thing' });
    expect(scope.isDone()).toBe(true);
  });

  it('patch() and put() send the body with the right verb', async () => {
    nock(ORIGIN).patch('/api/v1/widgets/1', { name: 'renamed' }).reply(200, ENVELOPE({ id: '1' }));
    nock(ORIGIN).put('/api/v1/widgets/1', { name: 'replaced' }).reply(200, ENVELOPE({ id: '1' }));
    const client = makeClient();
    await client.patch('/widgets/1', { name: 'renamed' });
    await client.put('/widgets/1', { name: 'replaced' });
    expect(nock.isDone()).toBe(true);
  });

  it('del() issues a DELETE with no body', async () => {
    const scope = nock(ORIGIN).delete('/api/v1/widgets/1').reply(200, ENVELOPE(null));
    const client = makeClient();
    await client.del('/widgets/1');
    expect(scope.isDone()).toBe(true);
  });

  it('request() rejects with a normalized SdkError on a non-2xx response', async () => {
    nock(ORIGIN).get('/api/v1/widgets/missing').reply(404, {
      success: false,
      message: 'not found',
      data: null,
      errors: [{ code: 'NOT_FOUND', message: 'widget not found' }],
      meta: {},
    });
    const client = makeClient();
    await expect(client.get('/widgets/missing')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'widget not found',
    });
  });

  describe('proxy()', () => {
    it('relays any status verbatim, including non-2xx, without throwing', async () => {
      nock(ORIGIN)
        .get('/api/v1/notifications')
        .reply(500, Buffer.from('upstream on fire'), { 'content-type': 'text/plain' });
      const client = makeClient();
      const res = await client.proxy({ method: 'GET', path: '/notifications' });
      expect(res.status).toBe(500);
    });

    it('performs a single refresh + replay on a 401', async () => {
      nock(ORIGIN).get('/api/v1/notifications').reply(401, Buffer.from(''));
      nock(ORIGIN)
        .post('/api/v1/auth/refresh')
        .reply(200, ENVELOPE({ accessToken: 'new', refreshToken: 'new-r', expiresIn: 900, tokenType: 'Bearer' }));
      nock(ORIGIN).get('/api/v1/notifications').reply(200, Buffer.from('[]'), { 'content-type': 'application/json' });

      const client = makeClient({ tokenStore: { getAccessToken: () => 'a', getRefreshToken: () => 'r', setTokens: jest.fn() } });
      const res = await client.proxy({ method: 'GET', path: '/notifications' });
      expect(res.status).toBe(200);
      expect(nock.isDone()).toBe(true);
    });

    it('passes through headers and a request body for a mutating verb', async () => {
      const scope = nock(ORIGIN)
        .post('/api/v1/crm/leads', { name: 'Ada' })
        .matchHeader('x-forwarded-for', '1.2.3.4')
        .reply(201, Buffer.from(JSON.stringify(ENVELOPE({ id: '1' }))), {
          'content-type': 'application/json',
        });
      const client = makeClient();
      const res = await client.proxy({
        method: 'POST',
        path: '/crm/leads',
        headers: { 'x-forwarded-for': '1.2.3.4', 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Ada' }),
      });
      expect(res.status).toBe(201);
      expect(scope.isDone()).toBe(true);
    });
  });
});
