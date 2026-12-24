/**
 * Refresh Token Handler — rotates the access token using the refresh token when
 * a request comes back 401. Concurrent 401s share a single in-flight refresh
 * (single-flight), so a burst of requests triggers exactly one refresh call.
 *
 * It uses a BARE axios call (no SDK interceptors) to avoid recursion and to
 * keep the stale Authorization header off the refresh request.
 */
import axios from 'axios';
import type { ApiResponse, Logger, TokenPair, TokenStore } from './types';

export class RefreshTokenHandler {
  private inFlight: Promise<boolean> | null = null;

  constructor(
    private readonly opts: {
      /** Fully-qualified refresh endpoint, e.g. http://gw:8080/api/v1/auth/refresh. */
      refreshUrl: string;
      tokenStore: TokenStore;
      logger: Logger;
      timeoutMs: number;
    },
  ) {}

  /** Refresh the token pair. De-duplicates concurrent callers. Returns success. */
  refresh(): Promise<boolean> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.doRefresh().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async doRefresh(): Promise<boolean> {
    const { tokenStore, logger, refreshUrl, timeoutMs } = this.opts;
    const refreshToken = await tokenStore.getRefreshToken();
    if (!refreshToken) {
      logger.debug('refresh skipped: no refresh token');
      return false;
    }

    try {
      const res = await axios.post<ApiResponse<TokenPair>>(
        refreshUrl,
        { refreshToken },
        { timeout: timeoutMs, headers: { 'content-type': 'application/json' } },
      );
      const tokens = res.data?.data;
      if (!res.data?.success || !tokens) {
        logger.warn('refresh failed: upstream rejected');
        await tokenStore.clear?.();
        return false;
      }
      await tokenStore.setTokens(tokens);
      logger.debug('access token refreshed');
      return true;
    } catch (err) {
      logger.warn('refresh failed', { error: (err as Error).message });
      await tokenStore.clear?.();
      return false;
    }
  }
}
