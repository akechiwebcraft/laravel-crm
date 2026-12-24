'use client';

/**
 * Filters `portalNavSections` down to the items the signed-in user is
 * permitted to see, via the same `filterVisibleNavSections` primitive
 * apps/portal's own use-visible-nav.ts uses. Shared by the sidebar and the
 * command palette so they never drift apart.
 *
 * NOT wired to feature flags (`hasFlag`) yet — apps/web has no
 * FlagsProvider/facet cache ported (doc 22's tenant-scoped flag resolution is
 * app-shell work of its own); every source nav item that gated on a flag
 * would need that before it could be added here anyway. Passing `undefined`
 * for `hasFlag` is safe: `filterVisibleNavSections` treats a flagged item as
 * visible when no checker is supplied, and `portalNavSections` currently has
 * no item declaring a `flag` at all, so this is a documented no-op today,
 * not a silent gap.
 */
import * as React from 'react';
import { filterVisibleNavSections } from '@rocketcrm/ui';
import { portalNavSections, type PortalNavSection } from '@/lib/portal-nav';
import { useRbac } from '@/components/providers/use-rbac';

export function useVisibleNav(): PortalNavSection[] {
  const { can } = useRbac();
  return React.useMemo(() => filterVisibleNavSections(portalNavSections, can), [can]);
}
