import { getSessionPolicy, DEFAULT_IDLE_TIMEOUT_SECONDS, DEFAULT_WARNING_SECONDS } from './session-policy';

describe('getSessionPolicy', () => {
  it('returns the platform defaults (the Laravel API keeps no per-tenant policy)', async () => {
    await expect(getSessionPolicy('t1')).resolves.toEqual({
      idleTimeoutSeconds: DEFAULT_IDLE_TIMEOUT_SECONDS,
      warningSeconds: DEFAULT_WARNING_SECONDS,
    });
    expect(DEFAULT_IDLE_TIMEOUT_SECONDS).toBe(1800);
    expect(DEFAULT_WARNING_SECONDS).toBe(120);
  });
});