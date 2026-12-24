/**
 * Axios Client — builds the configured AxiosInstance that is the SDK's single
 * point of network I/O (nothing else in the codebase should call fetch/axios
 * directly). It wires the base URL, timeout, default headers, the refresh
 * handler and all interceptors.
 */
import axios, { type AxiosInstance } from 'axios';
import type { SdkConfig } from './types';
import { DEFAULT_CORRELATION_HEADER, DEFAULT_TENANT_HEADER } from './headers';
import { createConsoleLogger } from './logger';
import { RefreshTokenHandler } from './refresh';
import { resolveRetryOptions } from './retry';
import { attachInterceptors } from './interceptors';

export interface AxiosClient {
  instance: AxiosInstance;
  refresh: RefreshTokenHandler;
  baseURL: string;
}

const DEFAULT_API_PREFIX = '/api/v1';
const DEFAULT_TIMEOUT_MS = 15_000;

/** Create the configured Axios instance + its refresh handler. */
export function createAxiosClient(config: SdkConfig): AxiosClient {
  const origin = config.baseURL.replace(/\/$/, '');
  const apiPrefix = config.apiPrefix ?? DEFAULT_API_PREFIX;
  const baseURL = `${origin}${apiPrefix}`;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const logger = config.logger ?? createConsoleLogger('warn');

  const instance = axios.create({
    baseURL,
    timeout: timeoutMs,
    headers: { 'content-type': 'application/json', ...config.defaultHeaders },
    // The SDK normalizes/relays non-2xx itself; default Axios throwing is fine
    // because the response interceptor converts it to an SdkError.
  });

  const refresh = new RefreshTokenHandler({
    refreshUrl: `${baseURL}/auth/refresh`,
    tokenStore: config.tokenStore ?? {
      getAccessToken: () => undefined,
      getRefreshToken: () => undefined,
      setTokens: () => undefined,
    },
    logger,
    timeoutMs,
  });

  attachInterceptors(instance, {
    tokenStore: config.tokenStore,
    getTenantId: config.getTenantId,
    tenantHeader: config.tenantHeader ?? DEFAULT_TENANT_HEADER,
    getCorrelationId: config.getCorrelationId,
    correlationHeader: config.correlationHeader ?? DEFAULT_CORRELATION_HEADER,
    logger,
    autoRefresh: config.autoRefresh ?? true,
    retry: resolveRetryOptions(config.retry),
    refresh,
  });

  return { instance, refresh, baseURL };
}
