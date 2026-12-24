/** Header used to propagate a correlation id across services. */
export const CORRELATION_ID_HEADER = 'x-correlation-id';

/** Header used to propagate the resolved tenant id between gateway and services. */
export const TENANT_ID_HEADER = 'x-tenant-id';

/** Header carrying the authenticated user id (set by the gateway after JWT validation). */
export const USER_ID_HEADER = 'x-user-id';

/**
 * Header carrying the shared service-to-service secret (doc 05 network
 * isolation). The gateway stamps it on every proxied request; services
 * reject requests missing/mismatching it once `INTERNAL_AUTH_SECRET` is set.
 */
export const INTERNAL_AUTH_HEADER = 'x-internal-auth';

/**
 * Doc 20 (History/restore) — an optional client-supplied header carrying the
 * audit-log-entry id a restore mutation is composed from. Threaded through
 * `RequestContext` exactly like `x-correlation-id` so it reaches whatever
 * audit-facing event payload the owning service already emits for that
 * mutation, without changing every service method's signature.
 */
export const RESTORE_OF_HEADER = 'x-restore-of';

/**
 * Set by workflow-service's HTTP action executor on **internal** calls, naming
 * the instance acting. Doc 24's cutover guard reads it to tell "a workflow is
 * settling this record itself" apart from "a human is settling it behind the
 * workflow's back" — without it, freezing the legacy approve route would also
 * freeze the workflow's own approve action and deadlock the instance.
 *
 * Only meaningful alongside `INTERNAL_AUTH_HEADER`, which `InternalAuthMiddleware`
 * validates; the gateway never forwards it from a browser.
 */
export const WORKFLOW_ACTOR_HEADER = 'x-workflow-actor';

/**
 * Paths that must stay reachable without service-to-service auth or a user
 * permission grant — probes and scrapers (doc 05 `InternalAuthMiddleware`;
 * doc 09 `PermissionsGuard` bypass for `/metrics`, network-restricted to the
 * scraper instead, per the Prometheus scrape NetworkPolicy allowance).
 */
export const OBSERVABILITY_EXEMPT_PATH_PATTERN = /\/(health|metrics)(\/|$)/;

/** Stable machine-readable error codes used across the platform. */
export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  MFA_REQUIRED: 'MFA_REQUIRED',
  MFA_INVALID: 'MFA_INVALID',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  INTERNAL_AUTH_REQUIRED: 'INTERNAL_AUTH_REQUIRED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];
