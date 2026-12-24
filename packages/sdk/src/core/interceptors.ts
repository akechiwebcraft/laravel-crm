/**
 * Interceptor wiring. Attaches the request + response interceptors that give
 * the SDK its cross-cutting behavior:
 *   request  → Correlation ID, Tenant Header, Authorization (from TokenStore), logging
 *   response → logging; refresh-on-401 + replay; transient retry with backoff;
 *              and normalization of every failure into an SdkError.
 */
import type {
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';
import type { Logger, RetryOptions, TokenStore } from './types';
import { normalizeError } from './errors';
import { generateCorrelationId } from './headers';
import { RefreshTokenHandler } from './refresh';
import { computeBackoff, delay, shouldRetry } from './retry';

export interface InterceptorContext {
  tokenStore?: TokenStore;
  getTenantId?: () => Promise<string | undefined> | string | undefined;
  tenantHeader: string;
  getCorrelationId?: () => Promise<string | undefined> | string | undefined;
  correlationHeader: string;
  logger: Logger;
  autoRefresh: boolean;
  retry: RetryOptions | null;
  refresh: RefreshTokenHandler;
}

/** Per-request bookkeeping carried on the Axios config across retries. */
type TrackedConfig = InternalAxiosRequestConfig & {
  __retryCount?: number;
  __didRefresh?: boolean;
  __correlationId?: string;
};

function isRefreshEndpoint(url: string | undefined): boolean {
  return Boolean(url && url.includes('/auth/refresh'));
}

export function attachInterceptors(instance: AxiosInstance, ctx: InterceptorContext): void {
  // ── Request ──────────────────────────────────────────────────────────────
  instance.interceptors.request.use(async (config) => {
    const cfg = config as TrackedConfig;

    const correlationId =
      cfg.__correlationId ?? (await ctx.getCorrelationId?.()) ?? generateCorrelationId();
    cfg.__correlationId = correlationId;
    cfg.headers.set(ctx.correlationHeader, correlationId);

    const tenantId = await ctx.getTenantId?.();
    if (tenantId) cfg.headers.set(ctx.tenantHeader, tenantId);

    const accessToken = await ctx.tokenStore?.getAccessToken();
    if (accessToken) cfg.headers.set('authorization', `Bearer ${accessToken}`);

    ctx.logger.debug('→ request', {
      method: cfg.method,
      url: cfg.url,
      correlationId,
    });
    return cfg;
  });

  // ── Response ─────────────────────────────────────────────────────────────
  instance.interceptors.response.use(
    (response) => {
      const cfg = response.config as TrackedConfig;
      ctx.logger.debug('← response', {
        status: response.status,
        url: cfg.url,
        correlationId: cfg.__correlationId,
      });
      return response;
    },
    async (error) => {
      const cfg = (error?.config ?? {}) as TrackedConfig;
      const normalized = normalizeError(error);

      // 1. Refresh-on-401, once, then replay the original request.
      if (
        ctx.autoRefresh &&
        normalized.status === 401 &&
        !cfg.__didRefresh &&
        !isRefreshEndpoint(cfg.url)
      ) {
        cfg.__didRefresh = true;
        const refreshed = await ctx.refresh.refresh();
        if (refreshed) {
          ctx.logger.debug('retrying after token refresh', { url: cfg.url });
          return instance.request(cfg);
        }
      }

      // 2. Transient retry with exponential backoff.
      if (ctx.retry) {
        const attempt = (cfg.__retryCount ?? 0) + 1;
        if (shouldRetry(normalized, cfg.method, attempt, ctx.retry)) {
          cfg.__retryCount = attempt;
          const wait = computeBackoff(attempt, ctx.retry);
          ctx.logger.warn('retrying request', {
            url: cfg.url,
            attempt,
            waitMs: wait,
            status: normalized.status,
          });
          await delay(wait);
          return instance.request(cfg);
        }
      }

      ctx.logger.error('request failed', {
        url: cfg.url,
        status: normalized.status,
        code: normalized.code,
        correlationId: normalized.correlationId,
      });
      return Promise.reject(normalized);
    },
  );
}
