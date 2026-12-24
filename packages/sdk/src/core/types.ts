/**
 * Shared SDK types: the API envelope every gateway endpoint returns, the token
 * model, and the pluggable hooks (token store, tenant/correlation providers,
 * logger) that adapt the SDK to its host runtime.
 */

export interface ApiErrorItem {
  code: string;
  message: string;
  field?: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

/** Keyset pagination metadata (doc 12) — audit logs and notifications, where
 * offset pagination degrades under live inserts at depth. */
export interface CursorMeta {
  /** Opaque cursor to fetch the next (older) page, or null at the end. */
  nextCursor: string | null;
  /** Whether another page exists after this one. */
  hasMore: boolean;
  /** Page size actually applied (post-clamp). */
  limit: number;
}

export interface ResponseMeta {
  correlationId?: string;
  timestamp?: string;
  pagination?: PaginationMeta;
  /** Present instead of `pagination` when the request used cursor mode. */
  cursor?: CursorMeta;
  [key: string]: unknown;
}

/** The standard envelope every gateway endpoint returns. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T | null;
  errors: ApiErrorItem[];
  meta: ResponseMeta;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
  /** Grant version at mint time (doc 08) — BFFs use it to detect role drift. */
  permVersion?: number;
}

/**
 * Pluggable credential storage. The SDK reads the access token to authenticate
 * each request, the refresh token to rotate on a 401, and writes the new pair
 * back after a successful refresh. The host (e.g. the portal BFF) backs this
 * with httpOnly cookies; a CLI might back it with a file. All methods may be
 * sync or async.
 */
export interface TokenStore {
  getAccessToken(): Promise<string | undefined> | string | undefined;
  getRefreshToken(): Promise<string | undefined> | string | undefined;
  setTokens(tokens: TokenPair): Promise<void> | void;
  clear?(): Promise<void> | void;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface RetryOptions {
  /** Max retry attempts after the initial try (default 2). */
  retries: number;
  /** Base backoff in ms; grows exponentially with jitter (default 200). */
  baseDelayMs: number;
  /** Cap on a single backoff delay (default 2000). */
  maxDelayMs: number;
  /** HTTP statuses that are safe to retry (default 408, 429, 502, 503, 504). */
  retryableStatuses: number[];
  /** Methods safe to retry (default idempotent verbs). */
  retryableMethods: string[];
}

export interface SdkConfig {
  /** Gateway origin, e.g. http://localhost:8080. `/api/v1` is appended. */
  baseURL: string;
  /** Path prefix appended to baseURL for all typed calls (default /api/v1). */
  apiPrefix?: string;
  /** Per-request request timeout in ms (default 15000). */
  timeoutMs?: number;
  tokenStore?: TokenStore;
  /** Resolve the active tenant id/slug to stamp as the tenant header. */
  getTenantId?: () => Promise<string | undefined> | string | undefined;
  /** Header name for the tenant hint (default x-tenant-id). */
  tenantHeader?: string;
  /**
   * Provide a correlation id to stamp on each request (so logs across services
   * can be tied together). When omitted the SDK generates one per request.
   */
  getCorrelationId?: () => Promise<string | undefined> | string | undefined;
  /** Header name for the correlation id (default x-correlation-id). */
  correlationHeader?: string;
  logger?: Logger;
  /** Set false to disable automatic refresh-on-401 (default true). */
  autoRefresh?: boolean;
  /** Retry tuning, or false to disable retries (default enabled). */
  retry?: Partial<RetryOptions> | false;
  /** Extra default headers applied to every request. */
  defaultHeaders?: Record<string, string>;
}
