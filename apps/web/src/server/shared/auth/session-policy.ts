/**
 * Tenant session-policy defaults, shared by POST /api/auth/heartbeat (which
 * enforces them) and the portal layout (which hands them to the idle-warning
 * dialog).
 *
 * The Laravel API keeps no per-tenant session policy, so every workspace gets
 * the defaults the original used for a tenant without a policy row: 30 minutes
 * idle, warned 2 minutes before.
 */
export const DEFAULT_IDLE_TIMEOUT_SECONDS = 1800;
export const DEFAULT_WARNING_SECONDS = 120;

export interface SessionPolicy {
  idleTimeoutSeconds: number;
  warningSeconds: number;
}

export async function getSessionPolicy(_tenantId: string): Promise<SessionPolicy> {
  return {
    idleTimeoutSeconds: DEFAULT_IDLE_TIMEOUT_SECONDS,
    warningSeconds: DEFAULT_WARNING_SECONDS,
  };
}