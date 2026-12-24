'use client';

/**
 * Client RBAC hook — ported verbatim from
 * apps/portal/src/components/providers/use-rbac.ts. Derives permission/role
 * checks from the session principal so guard components and conditional UI
 * share the exact matching logic src/lib/middleware/rbac.ts enforces at the
 * edge and src/server/shared/auth/with-auth.ts re-enforces on every API call.
 */
import * as React from 'react';
import { useSession } from './session-provider';
import { can, canAll, canAny, hasRole, hasAnyRole } from '@/lib/rbac';

export function useRbac() {
  const { user } = useSession();
  const permissions = user.permissions;
  const roles = user.roles;

  return React.useMemo(
    () => ({
      permissions,
      roles,
      can: (permission: string) => can(permissions, permission),
      canAll: (required: readonly string[]) => canAll(permissions, required),
      canAny: (required: readonly string[]) => canAny(permissions, required),
      hasRole: (role: string) => hasRole(roles, role),
      hasAnyRole: (wanted: readonly string[]) => hasAnyRole(roles, wanted),
    }),
    [permissions, roles],
  );
}
