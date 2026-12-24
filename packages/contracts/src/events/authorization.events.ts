import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

/**
 * Emitted whenever a user's effective grants may have changed: role assigned/
 * unassigned (userId set) or a role's permission set mutated (userId null =
 * tenant-wide). `permVersion` is the new effective version consumers compare
 * against cached grants (identity re-mints, guards re-fetch).
 */
export interface GrantsChangedPayload {
  tenantId: string;
  /** Null for tenant-wide changes (e.g. a role's permissions were edited). */
  userId: string | null;
  permVersion: number;
  reason:
    | 'role.assigned'
    | 'role.unassigned'
    | 'role.permissions_changed'
    | 'role.deleted'
    | 'override.granted'
    | 'override.revoked'
    | 'delegation.created'
    | 'delegation.revoked'
    | 'access_request.approved';
}

/** Authorization decision log emitted by `@rocketcrm/authz` guards. */
export interface AccessDecisionPayload {
  tenantId: string;
  userId: string;
  /** Permission keys the route required. */
  permissions: string[];
  method: string;
  path: string;
  decision: 'allow' | 'deny';
  reason:
    | 'granted'
    | 'ownership'
    | 'missing_permission'
    | 'tenant_mismatch'
    | 'missing_identity'
    | 'unannotated_route'
    | 'internal_auth_failed';
}

export type GrantsChangedEvent = IntegrationEvent<
  typeof EventName.GrantsChanged,
  GrantsChangedPayload
>;
export type AccessDeniedEvent = IntegrationEvent<
  typeof EventName.AccessDenied,
  AccessDecisionPayload
>;
export type AccessGrantedEvent = IntegrationEvent<
  typeof EventName.AccessGranted,
  AccessDecisionPayload
>;
