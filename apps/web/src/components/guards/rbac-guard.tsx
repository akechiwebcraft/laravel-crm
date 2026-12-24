'use client';

/**
 * Declarative RBAC gate for *parts of a page* — renders children only when
 * the signed-in user satisfies the required permissions/roles. Use this for
 * conditional UI (hiding a button or panel), not for whole-route protection
 * (src/lib/middleware/rbac.ts + src/proxy.ts handle that).
 *
 * The actual gating logic/JSX lives in `@rocketcrm/ui`'s `PermissionGate`
 * (doc 15 — graduated because portal's and admin's copies were byte-
 * identical); this is the ~5-line adapter each app keeps to resolve its own
 * `useRbac()` session hook into the checker functions `PermissionGate`
 * expects — ported verbatim from
 * apps/portal/src/components/guards/rbac-guard.tsx (admin's copy is the
 * same).
 */
import { PermissionGate, type PermissionGateProps } from '@rocketcrm/ui';
import { useRbac } from '@/components/providers/use-rbac';

export type RbacGuardProps = Omit<PermissionGateProps, 'can' | 'canAll' | 'canAny' | 'hasAnyRole'>;

export function RbacGuard(props: RbacGuardProps) {
  const rbac = useRbac();
  return (
    <PermissionGate
      {...props}
      can={rbac.can}
      canAll={rbac.canAll}
      canAny={rbac.canAny}
      hasAnyRole={rbac.hasAnyRole}
    />
  );
}
