import nock from 'nock';
import { createAxiosClient } from './axios-client';
import { noopLogger } from './logger';
import type { TokenPair, TokenStore } from './types';

const ORIGIN = 'http://sdk-test.local';

/** nock represents a header value as a bare string or a single-element array depending on version/path. */
function headerValue(headers: Record<string, unknown>, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : (value as string | undefined);
}

function makeTokenStore(overrides: Partial<TokenStore> = {}): TokenStore {
  return {
    getAccessToken: () => 'access-token',
    getRefreshToken: () => 'refresh-token',
    setTokens: jest.fn(),
    clear: jest.fn(),
    ...overrides,
  };
}

describe('interceptors (via createAxiosClient)', () => {
  afterEach(() => {
    nock.cleanAll();
  });

  it('stamps a generated correlation id, the tenant header, and the bearer token on every request', async () => {
    const scope = nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(function reply() {
        expect(headerValue(this.req.headers, 'x-correlation-id')).toMatch(/.+/);
        expect(headerValue(this.req.headers, 'x-tenant-id')).toBe('tenant-42');
        expect(headerValue(this.req.headers, 'authorization')).toBe('Bearer access-token');
        return [200, { success: true, message: 'ok', data: [], errors: [], meta: {} }];
      });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore(),
      getTenantId: () => 'tenant-42',
      logger: noopLogger,
    });

    await instance.get('/widgets');
    expect(scope.isDone()).toBe(true);
  });

  it('uses a caller-supplied correlation id instead of generating one', async () => {
    const scope = nock(ORIGIN)
      .get('/api/v1/widgets')
      .matchHeader('x-correlation-id', 'caller-supplied-id')
      .reply(200, { success: true, message: 'ok', data: [], errors: [], meta: {} });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      getCorrelationId: () => 'caller-supplied-id',
      logger: noopLogger,
    });

    await instance.get('/widgets');
    expect(scope.isDone()).toBe(true);
  });

  it('omits the tenant header when getTenantId resolves to undefined', async () => {
    const scope = nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(function reply() {
        expect(headerValue(this.req.headers, 'x-tenant-id')).toBeUndefined();
        return [200, { success: true, message: 'ok', data: [], errors: [], meta: {} }];
      });

    const { instance } = createAxiosClient({ baseURL: ORIGIN, logger: noopLogger });
    await instance.get('/widgets');
    expect(scope.isDone()).toBe(true);
  });

  it('omits the authorization header when the token store has no access token', async () => {
    const scope = nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(function reply() {
        expect(headerValue(this.req.headers, 'authorization')).toBeUndefined();
        return [200, { success: true, message: 'ok', data: [], errors: [], meta: {} }];
      });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore({ getAccessToken: () => undefined }),
      logger: noopLogger,
    });
    await instance.get('/widgets');
    expect(scope.isDone()).toBe(true);
  });

  it('refreshes once on a 401 and replays the original request', async () => {
    const tokenPair: TokenPair = {
      accessToken: 'refreshed-access',
      refreshToken: 'refreshed-refresh',
      expiresIn: 900,
      tokenType: 'Bearer',
    };
    const setTokens = jest.fn();

    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(401, { success: false, message: 'expired', data: null, errors: [], meta: {} });
    nock(ORIGIN)
      .post('/api/v1/auth/refresh', { refreshToken: 'refresh-token' })
      .reply(200, { success: true, message: 'ok', data: tokenPair, errors: [], meta: {} });
    nock(ORIGIN)
      .get('/api/v1/widgets')
      .matchHeader('authorization', 'Bearer refreshed-access')
      .reply(200, { success: true, message: 'ok', data: ['widget'], errors: [], meta: {} });

    let currentAccessToken = 'stale-access';
    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore({
        getAccessToken: () => currentAccessToken,
        setTokens: async (tokens) => {
          currentAccessToken = tokens.accessToken;
          setTokens(tokens);
        },
      }),
      logger: noopLogger,
    });

    const res = await instance.get('/widgets');
    expect(res.data.data).toEqual(['widget']);
    expect(setTokens).toHaveBeenCalledWith(tokenPair);
    expect(nock.isDone()).toBe(true);
  });

  it('does not attempt a second refresh if the replayed request also 401s', async () => {
    const tokenPair: TokenPair = {
      accessToken: 'refreshed-access',
      refreshToken: 'refreshed-refresh',
      expiresIn: 900,
      tokenType: 'Bearer',
    };

    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(401, { success: false, message: 'expired', data: null, errors: [], meta: {} });
    nock(ORIGIN)
      .post('/api/v1/auth/refresh')
      .reply(200, { success: true, message: 'ok', data: tokenPair, errors: [], meta: {} });
    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(401, { success: false, message: 'still unauthorized', data: null, errors: [], meta: {} });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore(),
      logger: noopLogger,
    });

    await expect(instance.get('/widgets')).rejects.toMatchObject({ status: 401 });
    expect(nock.isDone()).toBe(true);
  });

  it('retries a transient 503 on a GET with backoff and eventually succeeds', async () => {
    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(503, { success: false, message: 'unavailable', data: null, errors: [], meta: {} });
    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(200, { success: true, message: 'ok', data: ['widget'], errors: [], meta: {} });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      logger: noopLogger,
      retry: { baseDelayMs: 1, maxDelayMs: 2 },
    });

    const res = await instance.get('/widgets');
    expect(res.data.data).toEqual(['widget']);
    expect(nock.isDone()).toBe(true);
  });

  it('gives up after exhausting retries and rejects with a normalized SdkError', async () => {
    nock(ORIGIN).get('/api/v1/widgets').times(3).reply(503, {
      success: false,
      message: 'unavailable',
      data: null,
      errors: [],
      meta: {},
    });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      logger: noopLogger,
      retry: { retries: 2, baseDelayMs: 1, maxDelayMs: 2 },
    });

    await expect(instance.get('/widgets')).rejects.toMatchObject({ status: 503, code: 'HTTP_503' });
    expect(nock.isDone()).toBe(true);
  });

  it('does not retry a non-idempotent POST against a retryable status', async () => {
    nock(ORIGIN).post('/api/v1/widgets').reply(503, {
      success: false,
      message: 'unavailable',
      data: null,
      errors: [],
      meta: {},
    });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      logger: noopLogger,
      retry: { baseDelayMs: 1, maxDelayMs: 2 },
    });

    await expect(instance.post('/widgets', {})).rejects.toMatchObject({ status: 503 });
    expect(nock.isDone()).toBe(true);
  });

  it('disables retries entirely when retry: false', async () => {
    nock(ORIGIN).get('/api/v1/widgets').reply(503, {
      success: false,
      message: 'unavailable',
      data: null,
      errors: [],
      meta: {},
    });

    const { instance } = createAxiosClient({ baseURL: ORIGIN, logger: noopLogger, retry: false });
    await expect(instance.get('/widgets')).rejects.toMatchObject({ status: 503 });
    expect(nock.isDone()).toBe(true);
  });

  it('does not refresh on a 401 from the refresh endpoint itself (no infinite loop)', async () => {
    nock(ORIGIN)
      .post('/api/v1/auth/refresh')
      .reply(401, { success: false, message: 'bad refresh token', data: null, errors: [], meta: {} });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore(),
      logger: noopLogger,
    });

    await expect(instance.post('/auth/refresh', { refreshToken: 'x' })).rejects.toMatchObject({ status: 401 });
    expect(nock.isDone()).toBe(true);
  });

  it('does not attempt refresh at all when autoRefresh is false', async () => {
    nock(ORIGIN)
      .get('/api/v1/widgets')
      .reply(401, { success: false, message: 'expired', data: null, errors: [], meta: {} });

    const { instance } = createAxiosClient({
      baseURL: ORIGIN,
      tokenStore: makeTokenStore(),
      logger: noopLogger,
      autoRefresh: false,
    });

    await expect(instance.get('/widgets')).rejects.toMatchObject({ status: 401 });
    expect(nock.isDone()).toBe(true);
  });
});
