/**
 * Header helpers — Correlation ID generation and the canonical header names for
 * the tenant hint and correlation id. The request interceptor stamps both on
 * every outbound request.
 */

export const DEFAULT_CORRELATION_HEADER = 'x-correlation-id';
export const DEFAULT_TENANT_HEADER = 'x-tenant-id';

/**
 * Generate a correlation id. Prefers the platform crypto UUID; falls back to a
 * timestamp-free random string (kept deterministic-free without Date for
 * environments that forbid it — randomness is enough to correlate a request).
 */
export function generateCorrelationId(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();

  if (cryptoObj?.getRandomValues) {
    const bytes = cryptoObj.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Last-resort fallback (no crypto available).
  let out = '';
  for (let i = 0; i < 32; i += 1) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

/** Flatten an Axios headers value (AxiosHeaders or plain object) to a string map. */
export function headersToObject(headers: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (headers && typeof (headers as { toJSON?: unknown }).toJSON === 'function') {
    const json = (headers as { toJSON: () => Record<string, unknown> }).toJSON();
    for (const [key, value] of Object.entries(json)) out[key] = String(value);
    return out;
  }
  if (headers && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      out[key] = String(value);
    }
  }
  return out;
}
