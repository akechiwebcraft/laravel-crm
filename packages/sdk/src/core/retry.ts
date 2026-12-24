/**
 * Retry policy. Decides whether a failed request should be retried and computes
 * an exponential backoff with full jitter. Used by the response interceptor for
 * transient failures (network errors, timeouts, and retryable 5xx/429).
 */
import type { RetryOptions } from './types';
import { SdkError } from './errors';

export const DEFAULT_RETRY: RetryOptions = {
  retries: 2,
  baseDelayMs: 200,
  maxDelayMs: 2000,
  retryableStatuses: [408, 429, 502, 503, 504],
  retryableMethods: ['get', 'head', 'options', 'put', 'delete'],
};

export function resolveRetryOptions(input: Partial<RetryOptions> | false | undefined): RetryOptions | null {
  if (input === false) return null;
  return { ...DEFAULT_RETRY, ...(input ?? {}) };
}

/** Whether `error` on `method` at `attempt` (1-based) should be retried. */
export function shouldRetry(
  error: SdkError,
  method: string | undefined,
  attempt: number,
  opts: RetryOptions,
): boolean {
  if (attempt > opts.retries) return false;
  const verb = (method ?? 'get').toLowerCase();
  if (!opts.retryableMethods.includes(verb)) return false;

  // Network failures and timeouts are always transient.
  if (error.isNetworkError || error.isTimeout) return true;
  return error.isRetryableStatus(opts.retryableStatuses);
}

/** Exponential backoff (base * 2^(attempt-1)) capped at maxDelayMs, full jitter. */
export function computeBackoff(attempt: number, opts: RetryOptions): number {
  const exponential = opts.baseDelayMs * 2 ** (attempt - 1);
  const capped = Math.min(exponential, opts.maxDelayMs);
  return Math.floor(Math.random() * capped);
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
