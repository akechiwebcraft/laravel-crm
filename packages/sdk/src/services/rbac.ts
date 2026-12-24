/**
 * RBAC Service client — roles, the permission catalog, per-user role
 * assignments, per-user overrides/delegations, access requests, org units,
 * and permission checks. Maps to the gateway `authorization` upstream
 * (`/authorization`, `/roles`, `/permissions`, `/permission-groups`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  AccessRequest,
  EffectiveGrant,
  OrgUnit,
  OrgUnitType,
  OverrideEffect,
  Permission,
  PermissionCheckRequest,
  PermissionCheckResult,
  PermissionDelegation,
  PermissionGroup,
  PermissionOverride,
  Role,
  RoleAssignment,
  RoleDiff,
} from './models';

export class RbacService {
  constructor(private readonly client: ApiClient) {}

  // ── Authorization checks ──
  check(body: PermissionCheckRequest): Promise<ApiResponse<PermissionCheckResult>> {
    return this.client.post<PermissionCheckResult>('/authorization/check', body);
  }

  /** Effective roles + permissions for a user. */
  getUserAuthorization(
    userId: string,
  ): Promise<ApiResponse<{ roles: { id: string; slug: string; name: string }[]; permissions: string[]; permVersion: number }>> {
    return this.client.get(`/authorization/users/${encodeURIComponent(userId)}`);
  }

  /** Resolved grants with provenance (role/override/delegation) — doc 06. */
  getEffectiveGrants(userId: string): Promise<ApiResponse<{ userId: string; grants: EffectiveGrant[] }>> {
    return this.client.get(`/authorization/users/${encodeURIComponent(userId)}/effective`);
  }

  getUserPermissions(userId: string): Promise<ApiResponse<{ userId: string; permissions: string[] }>> {
    return this.client.get(`/authorization/users/${encodeURIComponent(userId)}/permissions`);
  }

  getUserRoles(userId: string): Promise<ApiResponse<RoleAssignment[]>> {
    return this.client.get<RoleAssignment[]>(`/authorization/users/${encodeURIComponent(userId)}/roles`);
  }

  assignRole(userId: string, roleId: string): Promise<ApiResponse<void>> {
    return this.client.post<void>(`/authorization/users/${encodeURIComponent(userId)}/roles`, { roleId });
  }

  removeRole(userId: string, roleId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(
      `/authorization/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`,
    );
  }

  // ── Roles ──
  listRoles(): Promise<ApiResponse<Role[]>> {
    return this.client.get<Role[]>('/roles');
  }

  getRole(id: string): Promise<ApiResponse<Role>> {
    return this.client.get<Role>(`/roles/${encodeURIComponent(id)}`);
  }

  createRole(body: {
    name: string;
    slug: string;
    description?: string;
    permissionKeys?: string[];
  }): Promise<ApiResponse<Role>> {
    return this.client.post<Role>('/roles', body);
  }

  updateRole(id: string, patch: { name?: string; description?: string }): Promise<ApiResponse<Role>> {
    return this.client.patch<Role>(`/roles/${encodeURIComponent(id)}`, patch);
  }

  setRolePermissions(id: string, permissionKeys: string[]): Promise<ApiResponse<Role>> {
    return this.client.put<Role>(`/roles/${encodeURIComponent(id)}/permissions`, { permissionKeys });
  }

  removeRoleDefinition(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/roles/${encodeURIComponent(id)}`);
  }

  cloneRole(
    id: string,
    body: { name: string; slug: string; description?: string },
  ): Promise<ApiResponse<Role>> {
    return this.client.post<Role>(`/roles/${encodeURIComponent(id)}/clone`, body);
  }

  diffRoles(id: string, against: string): Promise<ApiResponse<RoleDiff>> {
    return this.client.get<RoleDiff>(
      `/roles/${encodeURIComponent(id)}/diff?against=${encodeURIComponent(against)}`,
    );
  }

  listRoleAssignments(
    id: string,
  ): Promise<ApiResponse<{ userId: string; scopeType: string; assignedAt: string }[]>> {
    return this.client.get(`/roles/${encodeURIComponent(id)}/assignments`);
  }

  // ── Permission catalog ──
  listPermissions(): Promise<ApiResponse<Permission[]>> {
    return this.client.get<Permission[]>('/permissions');
  }

  listPermissionGroups(): Promise<ApiResponse<PermissionGroup[]>> {
    return this.client.get<PermissionGroup[]>('/permission-groups');
  }

  // ── Per-user overrides (doc 06) ──
  listOverrides(userId: string): Promise<ApiResponse<PermissionOverride[]>> {
    return this.client.get<PermissionOverride[]>(
      `/authorization/users/${encodeURIComponent(userId)}/overrides`,
    );
  }

  createOverride(
    userId: string,
    body: { permissionKey: string; effect: OverrideEffect; expiresAt?: string; reason?: string },
  ): Promise<ApiResponse<PermissionOverride>> {
    return this.client.post<PermissionOverride>(
      `/authorization/users/${encodeURIComponent(userId)}/overrides`,
      body,
    );
  }

  revokeOverride(userId: string, overrideId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(
      `/authorization/users/${encodeURIComponent(userId)}/overrides/${encodeURIComponent(overrideId)}`,
    );
  }

  // ── Delegations (doc 06) ──
  listDelegations(userId: string): Promise<ApiResponse<PermissionDelegation[]>> {
    return this.client.get<PermissionDelegation[]>(
      `/authorization/users/${encodeURIComponent(userId)}/delegations`,
    );
  }

  createDelegation(body: {
    fromUserId: string;
    toUserId: string;
    permissionKey?: string;
    startsAt: string;
    endsAt: string;
  }): Promise<ApiResponse<PermissionDelegation>> {
    return this.client.post<PermissionDelegation>('/authorization/delegations', body);
  }

  revokeDelegation(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/authorization/delegations/${encodeURIComponent(id)}`);
  }

  // ── Access requests (doc 06) ──
  listPendingAccessRequests(): Promise<ApiResponse<AccessRequest[]>> {
    return this.client.get<AccessRequest[]>('/authorization/access-requests/pending');
  }

  listAccessRequestsForUser(userId: string): Promise<ApiResponse<AccessRequest[]>> {
    return this.client.get<AccessRequest[]>(
      `/authorization/users/${encodeURIComponent(userId)}/access-requests`,
    );
  }

  createAccessRequest(body: {
    userId: string;
    permissionKey: string;
    reason?: string;
  }): Promise<ApiResponse<AccessRequest>> {
    return this.client.post<AccessRequest>('/authorization/access-requests', body);
  }

  approveAccessRequest(id: string, expiresAt?: string): Promise<ApiResponse<AccessRequest>> {
    return this.client.post<AccessRequest>(`/authorization/access-requests/${encodeURIComponent(id)}/approve`, {
      expiresAt,
    });
  }

  rejectAccessRequest(id: string, reason?: string): Promise<ApiResponse<AccessRequest>> {
    return this.client.post<AccessRequest>(`/authorization/access-requests/${encodeURIComponent(id)}/reject`, {
      reason,
    });
  }

  // ── Org units (doc 06 — schema-only ahead of the doc 29 chart UI) ──
  listOrgUnits(): Promise<ApiResponse<OrgUnit[]>> {
    return this.client.get<OrgUnit[]>('/authorization/org-units');
  }

  createOrgUnit(body: { name: string; type: OrgUnitType; parentId?: string }): Promise<ApiResponse<OrgUnit>> {
    return this.client.post<OrgUnit>('/authorization/org-units', body);
  }
}
