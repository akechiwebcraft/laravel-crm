/**
 * Error Handler — normalizes every failure (HTTP error response, network
 * failure, timeout, or non-Axios throw) into a single {@link SdkError} so
 * callers never have to reason about Axios internals. The error preserves the
 * API envelope's error items, the status, and the correlation id for tracing,
 * plus the raw response so a transparent proxy can relay it verbatim.
 */
import axios, { type AxiosError } from 'axios';
import type { ApiErrorItem, ApiResponse } from './types';
import { headersToObject } from './headers';

export interface RawResponse {
  status: number;
  data: unknown;
  headers: Record<string, string>;
}

export class SdkError extends Error {
  /** HTTP status, or 0 for a network/timeout failure. */
  readonly status: number;
  /** Machine code from the API envelope, or a synthetic one. */
  readonly code: string;
  /** Field-level error items from the API envelope. */
  readonly errors: ApiErrorItem[];
  readonly correlationId?: string;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  /** The raw upstream response, when there was one (for proxy relay). */
  readonly response?: RawResponse;

  constructor(
    message: string,
    init: {
      status?: number;
      code?: string;
      errors?: ApiErrorItem[];
      correlationId?: string;
      isNetworkError?: boolean;
      isTimeout?: boolean;
      response?: RawResponse;
      cause?: unknown;
    } = {},
  ) {
    super(message);
    this.name = 'SdkError';
    this.status = init.status ?? 0;
    this.code = init.code ?? 'SDK_ERROR';
    this.errors = init.errors ?? [];
    this.correlationId = init.correlationId;
    this.isNetworkError = init.isNetworkError ?? false;
    this.isTimeout = init.isTimeout ?? false;
    this.response = init.response;
    if (init.cause !== undefined) (this as { cause?: unknown }).cause = init.cause;
  }

  /** True when the failure is worth retrying for a given status set. */
  isRetryableStatus(statuses: number[]): boolean {
    return this.status > 0 && statuses.includes(this.status);
  }
}

/** Convert any thrown value into a normalized {@link SdkError}. */
export function normalizeError(err: unknown): SdkError {
  if (err instanceof SdkError) return err;

  if (axios.isAxiosError(err)) {
    const axErr = err as AxiosError<Partial<ApiResponse>>;
    const isTimeout = axErr.code === 'ECONNABORTED' || axErr.code === 'ETIMEDOUT';
    const res = axErr.response;

    if (!res) {
      return new SdkError(axErr.message || 'Network request failed', {
        status: 0,
        code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        isNetworkError: !isTimeout,
        isTimeout,
        cause: err,
      });
    }

    const body = res.data;
    const headers = headersToObject(res.headers);
    const firstError = body?.errors?.[0];
    return new SdkError(
      firstError?.message || body?.message || `Request failed with status ${res.status}`,
      {
        status: res.status,
        code: firstError?.code || `HTTP_${res.status}`,
        errors: body?.errors ?? [],
        correlationId: body?.meta?.correlationId ?? headers['x-correlation-id'],
        response: { status: res.status, data: body, headers },
        cause: err,
      },
    );
  }

  if (err instanceof Error) {
    return new SdkError(err.message, { cause: err });
  }
  return new SdkError('Unknown error', { cause: err });
}
