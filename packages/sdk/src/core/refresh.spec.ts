import axios from 'axios';
import { RefreshTokenHandler } from './refresh';
import { noopLogger } from './logger';
import type { TokenPair, TokenStore } from './types';

function makeTokenStore(initial: { access?: string; refresh?: string } = {}): TokenStore & {
  setTokens: jest.Mock;
  clear: jest.Mock;
} {
  let refreshToken = initial.refresh ?? 'refresh-token';
  return {
    getAccessToken: () => initial.access,
    getRefreshToken: () => refreshToken,
    setTokens: jest.fn(async (tokens: TokenPair) => {
      refreshToken = tokens.refreshToken;
    }),
    clear: jest.fn(async () => {
      refreshToken = undefined as unknown as string;
    }),
  };
}

const TOKEN_PAIR: TokenPair = {
  accessToken: 'new-access',
  refreshToken: 'new-refresh',
  expiresIn: 900,
  tokenType: 'Bearer',
};

describe('RefreshTokenHandler', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns false without calling the network when there is no refresh token', async () => {
    const postSpy = jest.spyOn(axios, 'post');
    const tokenStore: TokenStore = {
      getAccessToken: () => undefined,
      getRefreshToken: () => undefined,
      setTokens: jest.fn(),
      clear: jest.fn(),
    };
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    await expect(handler.refresh()).resolves.toBe(false);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('posts the refresh token and stores the new pair on success', async () => {
    const tokenStore = makeTokenStore();
    jest.spyOn(axios, 'post').mockResolvedValue({
      data: { success: true, message: 'ok', data: TOKEN_PAIR, errors: [], meta: {} },
    });
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    await expect(handler.refresh()).resolves.toBe(true);
    expect(tokenStore.setTokens).toHaveBeenCalledWith(TOKEN_PAIR);
    expect(axios.post).toHaveBeenCalledWith(
      'http://gw/api/v1/auth/refresh',
      { refreshToken: 'refresh-token' },
      expect.objectContaining({ timeout: 5000 }),
    );
  });

  it('clears the token store when the server rejects the refresh (success: false)', async () => {
    const tokenStore = makeTokenStore();
    jest.spyOn(axios, 'post').mockResolvedValue({
      data: { success: false, message: 'invalid refresh token', data: null, errors: [], meta: {} },
    });
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    await expect(handler.refresh()).resolves.toBe(false);
    expect(tokenStore.clear).toHaveBeenCalled();
    expect(tokenStore.setTokens).not.toHaveBeenCalled();
  });

  it('clears the token store when the network call throws', async () => {
    const tokenStore = makeTokenStore();
    jest.spyOn(axios, 'post').mockRejectedValue(new Error('ECONNREFUSED'));
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    await expect(handler.refresh()).resolves.toBe(false);
    expect(tokenStore.clear).toHaveBeenCalled();
  });

  it('single-flights concurrent refresh calls into exactly one network request', async () => {
    const tokenStore = makeTokenStore();
    let resolvePost!: (value: unknown) => void;
    const postSpy = jest.spyOn(axios, 'post').mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }) as ReturnType<typeof axios.post>,
    );
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    const first = handler.refresh();
    const second = handler.refresh();
    // Let doRefresh's synchronous prefix (before its first real await on the
    // network call) run to completion across a couple of microtask ticks.
    await new Promise((resolve) => setImmediate(resolve));
    expect(postSpy).toHaveBeenCalledTimes(1);

    resolvePost({ data: { success: true, message: 'ok', data: TOKEN_PAIR, errors: [], meta: {} } });
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it('allows a fresh refresh after the in-flight one settles', async () => {
    const tokenStore = makeTokenStore();
    const postSpy = jest
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { success: true, message: 'ok', data: TOKEN_PAIR, errors: [], meta: {} } });
    const handler = new RefreshTokenHandler({
      refreshUrl: 'http://gw/api/v1/auth/refresh',
      tokenStore,
      logger: noopLogger,
      timeoutMs: 5000,
    });

    await handler.refresh();
    await handler.refresh();
    expect(postSpy).toHaveBeenCalledTimes(2);
  });
});
