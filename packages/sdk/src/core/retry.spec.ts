import { computeBackoff, DEFAULT_RETRY, delay, resolveRetryOptions, shouldRetry } from './retry';
import { SdkError } from './errors';

describe('resolveRetryOptions', () => {
  it('returns null when retry is disabled with false', () => {
    expect(resolveRetryOptions(false)).toBeNull();
  });

  it('returns the defaults when no overrides are given', () => {
    expect(resolveRetryOptions(undefined)).toEqual(DEFAULT_RETRY);
  });

  it('merges partial overrides onto the defaults', () => {
    const resolved = resolveRetryOptions({ retries: 5 });
    expect(resolved).toEqual({ ...DEFAULT_RETRY, retries: 5 });
  });
});

describe('shouldRetry', () => {
  const opts = DEFAULT_RETRY;

  it('retries a network error on an idempotent method', () => {
    const err = new SdkError('network down', { isNetworkError: true });
    expect(shouldRetry(err, 'get', 1, opts)).toBe(true);
  });

  it('retries a timeout regardless of status', () => {
    const err = new SdkError('timed out', { isTimeout: true, status: 0 });
    expect(shouldRetry(err, 'get', 1, opts)).toBe(true);
  });

  it('retries a retryable status (503) on an idempotent method', () => {
    const err = new SdkError('unavailable', { status: 503 });
    expect(shouldRetry(err, 'delete', 1, opts)).toBe(true);
  });

  it('does not retry a non-retryable status (404)', () => {
    const err = new SdkError('not found', { status: 404 });
    expect(shouldRetry(err, 'get', 1, opts)).toBe(false);
  });

  it('does not retry a non-idempotent method (post) even for a retryable status', () => {
    const err = new SdkError('unavailable', { status: 503 });
    expect(shouldRetry(err, 'post', 1, opts)).toBe(false);
  });

  it('treats a missing method as get (idempotent)', () => {
    const err = new SdkError('unavailable', { status: 503 });
    expect(shouldRetry(err, undefined, 1, opts)).toBe(true);
  });

  it('is case-insensitive on the method', () => {
    const err = new SdkError('unavailable', { status: 503 });
    expect(shouldRetry(err, 'GET', 1, opts)).toBe(true);
  });

  it('stops once attempt exceeds the configured retry count', () => {
    const err = new SdkError('unavailable', { status: 503 });
    expect(shouldRetry(err, 'get', opts.retries + 1, opts)).toBe(false);
    expect(shouldRetry(err, 'get', opts.retries, opts)).toBe(true);
  });
});

describe('computeBackoff', () => {
  it('grows exponentially in expectation, capped at maxDelayMs, with jitter in [0, cap)', () => {
    const opts = { ...DEFAULT_RETRY, baseDelayMs: 100, maxDelayMs: 1000 };
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const expectedCap = Math.min(opts.baseDelayMs * 2 ** (attempt - 1), opts.maxDelayMs);
      for (let i = 0; i < 20; i += 1) {
        const wait = computeBackoff(attempt, opts);
        expect(wait).toBeGreaterThanOrEqual(0);
        expect(wait).toBeLessThan(expectedCap || 1);
      }
    }
  });

  it('never exceeds maxDelayMs even at a very high attempt count', () => {
    const opts = { ...DEFAULT_RETRY, baseDelayMs: 200, maxDelayMs: 2000 };
    for (let i = 0; i < 20; i += 1) {
      expect(computeBackoff(10, opts)).toBeLessThan(opts.maxDelayMs);
    }
  });
});

describe('delay', () => {
  it('resolves after roughly the given delay', async () => {
    jest.useFakeTimers();
    const promise = delay(500);
    jest.advanceTimersByTime(500);
    await expect(promise).resolves.toBeUndefined();
    jest.useRealTimers();
  });
});
