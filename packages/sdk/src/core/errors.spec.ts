import axios from 'axios';
import { normalizeError, SdkError } from './errors';

function makeAxiosError(overrides: Record<string, unknown> = {}) {
  const err = new axios.AxiosError('Request failed with status code 404', 'ERR_BAD_REQUEST');
  Object.assign(err, overrides);
  return err;
}

describe('SdkError', () => {
  it('defaults status/code/errors when no init is given', () => {
    const err = new SdkError('boom');
    expect(err.status).toBe(0);
    expect(err.code).toBe('SDK_ERROR');
    expect(err.errors).toEqual([]);
    expect(err.isNetworkError).toBe(false);
    expect(err.isTimeout).toBe(false);
    expect(err.name).toBe('SdkError');
  });

  it('attaches a cause when provided', () => {
    const cause = new Error('inner');
    const err = new SdkError('boom', { cause });
    expect((err as { cause?: unknown }).cause).toBe(cause);
  });

  describe('isRetryableStatus', () => {
    it('is true only when status is in the given set and > 0', () => {
      const err = new SdkError('boom', { status: 503 });
      expect(err.isRetryableStatus([502, 503, 504])).toBe(true);
      expect(err.isRetryableStatus([400])).toBe(false);
    });

    it('is false for a network error (status 0)', () => {
      const err = new SdkError('boom', { status: 0, isNetworkError: true });
      expect(err.isRetryableStatus([0])).toBe(false);
    });
  });
});

describe('normalizeError', () => {
  it('passes an existing SdkError through unchanged', () => {
    const original = new SdkError('already normalized');
    expect(normalizeError(original)).toBe(original);
  });

  it('wraps a network failure (no response) as a network error', () => {
    const axErr = makeAxiosError({ message: 'connect ECONNREFUSED', response: undefined });
    const result = normalizeError(axErr);
    expect(result).toBeInstanceOf(SdkError);
    expect(result.status).toBe(0);
    expect(result.code).toBe('NETWORK_ERROR');
    expect(result.isNetworkError).toBe(true);
    expect(result.isTimeout).toBe(false);
  });

  it('wraps a timeout (ECONNABORTED) as a timeout error, not a network error', () => {
    const axErr = makeAxiosError({ code: 'ECONNABORTED', response: undefined });
    const result = normalizeError(axErr);
    expect(result.code).toBe('TIMEOUT');
    expect(result.isTimeout).toBe(true);
    expect(result.isNetworkError).toBe(false);
  });

  it('extracts the first error item, status, and correlation id from an envelope response', () => {
    const axErr = makeAxiosError({
      response: {
        status: 422,
        headers: { 'x-correlation-id': 'header-correlation' },
        data: {
          success: false,
          message: 'Validation failed',
          data: null,
          errors: [{ code: 'REQUIRED', message: 'email is required', field: 'email' }],
          meta: { correlationId: 'envelope-correlation' },
        },
      },
    });
    const result = normalizeError(axErr);
    expect(result.status).toBe(422);
    expect(result.code).toBe('REQUIRED');
    expect(result.message).toBe('email is required');
    expect(result.errors).toEqual([{ code: 'REQUIRED', message: 'email is required', field: 'email' }]);
    // envelope meta.correlationId takes precedence over the response header
    expect(result.correlationId).toBe('envelope-correlation');
    expect(result.response).toEqual({
      status: 422,
      data: axErr.response!.data,
      headers: { 'x-correlation-id': 'header-correlation' },
    });
  });

  it('falls back to the response header correlation id when the envelope omits one', () => {
    const axErr = makeAxiosError({
      response: {
        status: 500,
        headers: { 'x-correlation-id': 'header-only' },
        data: { success: false, message: 'Internal error', data: null, errors: [], meta: {} },
      },
    });
    expect(normalizeError(axErr).correlationId).toBe('header-only');
  });

  it('falls back to a synthetic HTTP_<status> code and generic message when the envelope has no errors/message', () => {
    const axErr = makeAxiosError({
      response: { status: 500, headers: {}, data: null },
    });
    const result = normalizeError(axErr);
    expect(result.code).toBe('HTTP_500');
    expect(result.message).toBe('Request failed with status 500');
  });

  it('wraps a plain Error as an SdkError preserving its message', () => {
    const result = normalizeError(new Error('plain failure'));
    expect(result).toBeInstanceOf(SdkError);
    expect(result.message).toBe('plain failure');
  });

  it('wraps a non-Error throw as an "Unknown error"', () => {
    const result = normalizeError('just a string');
    expect(result.message).toBe('Unknown error');
  });
});
