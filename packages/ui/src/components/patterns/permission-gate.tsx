/**
 * Shared RBAC render-gating primitives (doc 15 — graduated from portal/admin's
 * byte-identical local `RbacGuard`/`useVisibleNav` implementations). PURE
 * RENDER GATING ONLY — never a security boundary. Every app still resolves
 * its own `can`/`canAll`/`canAny`/`hasAnyRole` from its session (session
 * shape and provider differ per app), so consumers pass those in; this
 * package owns only the shared matching/filtering logic and JSX.
 */
import * as React from "react";

export interface PermissionCheckers {
  can: (permission: string) => boolean;
  canAll?: (required: readonly string[]) => boolean;
  canAny?: (required: readonly string[]) => boolean;
  hasAnyRole?: (roles: readonly string[]) => boolean;
}

export interface PermissionGateProps extends PermissionCheckers {
  children: React.ReactNode;
  /** A single permission that must be granted. */
  permission?: string;
  /** All of these permissions must be granted. */
  allOf?: readonly string[];
  /** At least one of these permissions must be granted. */
  anyOf?: readonly string[];
  /** At least one of these roles must be held. */
  roles?: readonly string[];
  /** Rendered when access is denied. Defaults to nothing. */
  fallback?: React.ReactNode;
}

/**
 * Declarative RBAC gate for *parts of a page*. Renders its children only when
 * the caller-supplied checkers grant the required permissions/roles;
 * otherwise renders `fallback` (nothing by default). Use for conditional UI —
 * hiding a button or panel — not for whole-route protection.
 *
 *   <PermissionGate can={rbac.can} permission="sales.create"><NewDealButton /></PermissionGate>
 */
export function PermissionGate({
  children,
  can,
  canAll,
  canAny,
  hasAnyRole,
  permission,
  allOf,
  anyOf,
  roles,
  fallback = null,
}: PermissionGateProps) {
  const allowed =
    (permission ? can(permission) : true) &&
    (allOf ? (canAll ? canAll(allOf) : allOf.every(can)) : true) &&
    (anyOf ? (canAny ? canAny(anyOf) : anyOf.some(can)) : true) &&
    (roles ? (hasAnyRole ? hasAnyRole(roles) : true) : true);

  return <>{allowed ? children : fallback}</>;
}

export interface NavItemLike {
  permission?: string;
  flag?: string;
}

export interface NavSectionLike<TItem extends NavItemLike> {
  items: TItem[];
}

/**
 * Filters navigation sections down to the items the checker grants, dropping
 * any section left with zero visible items. Shared by every surface that
 * renders nav from the same config (sidebar, mobile nav, rail, command
 * palette) so they never drift apart.
 *
 * Doc 22: also filters by feature flag when a `hasFlag` checker is provided.
 */
export function filterVisibleNavSections<TSection extends NavSectionLike<TItem>, TItem extends NavItemLike>(
  sections: TSection[],
  can: (permission: string) => boolean,
  hasFlag?: (flag: string) => boolean,
): TSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (item.permission && !can(item.permission)) return false;
        if (item.flag && hasFlag && !hasFlag(item.flag)) return false;
        return true;
      }),
    }))
    .filter((section) => section.items.length > 0);
}
