/**
 * Route → required-permission table, keyed by branch. This is the merged
 * app's single source of truth for RBAC route gating (src/lib/middleware/rbac.ts)
 * — SCAFFOLD ONLY as of collapse-plan Phase 0/1 for admin/app: neither branch
 * has a ported route yet, so their tables stay empty (no route requires a
 * permission beyond being authenticated for that branch).
 *
 * `portal` gained its first real entry (`/projects`) alongside the Projects
 * list page (docs/MASTER_PROGRESS.md's latest entry) — dashboard/notifications/
 * notes stay unlisted because none of them are permission-gated in the source
 * (apps/portal/src/lib/navigation.ts declares no `permission` for `/dashboard`,
 * and its `extraRoutes`/`notes` entries for notifications/notes likewise omit
 * one), so an empty table for those three is accurate, not a placeholder.
 * `/timesheets` gained the same kind of rule alongside the Timesheets page —
 * also genuinely gated in the source (`timesheet.read`). `/tasks` gained the
 * same kind of rule alongside the Tasks backlog list — also genuinely gated
 * in the source (`task.read`). `/project-requests` gained the same kind of
 * rule alongside the Project Requests list — genuinely gated in the source,
 * but on `project.request`, not `project.read` (see `portal-nav.ts`'s
 * comment on that entry for the source's own nav/backend permission
 * mismatch this copies faithfully rather than resolves). `/calendar` gained
 * the same kind of rule alongside the Timesheets Calendar page — also
 * genuinely gated in the source, on `timesheet.read` (the same key as
 * `/timesheets`, since it's the Timesheets domain's own calendar view, see
 * `portal-nav.ts`'s comment on that entry). `/leads` gained the same kind of
 * rule alongside the Leads list page — the first rule for the new CRM domain
 * area, genuinely gated in the source on `crm.lead.read`, which (unlike
 * `/project-requests`) also matches the real backend endpoint's own gate
 * (see `portal-nav.ts`'s comment on that entry).
 *
 * Fill this in per collapse-plan Phase 3, one route at a time, as each of
 * portal's/admin's/customer's real navSections/route tables gets ported —
 * do not invent permission keys here; copy them from the source app's own
 * navigation.ts (portal/admin) or lib/navigation.ts (customer).
 */
import type { AppBranch } from './types';

interface RouteRule {
  /** Path prefix within the branch, e.g. '/crm' for '/portal/crm/...'. */
  prefix: string;
  permission: string;
}

const ROUTE_RULES: Record<AppBranch, RouteRule[]> = {
  portal: [
    // Copied from apps/portal/src/lib/navigation.ts's `projects` nav item.
    { prefix: '/projects', permission: 'project.read' },
    // Copied from apps/portal/src/lib/navigation.ts's `timesheets` nav item.
    { prefix: '/timesheets', permission: 'timesheet.read' },
    // Copied from apps/portal/src/lib/navigation.ts's `tasks` nav item.
    { prefix: '/tasks', permission: 'task.read' },
    // Copied from apps/portal/src/lib/navigation.ts's `project-requests` nav
    // item.
    { prefix: '/project-requests', permission: 'project.request' },
    // Copied from apps/portal/src/lib/navigation.ts's `calendar` nav item.
    { prefix: '/calendar', permission: 'timesheet.read' },
    // Copied from apps/portal/src/lib/navigation.ts's `leads` nav item —
    // first rule for the CRM domain.
    { prefix: '/leads', permission: 'crm.lead.read' },
  ],
  admin: [],
  app: [],
};

/** Strip the branch prefix ('/portal', '/admin', '/app') off a pathname. */
export function branchOf(pathname: string): AppBranch | null {
  if (pathname === '/portal' || pathname.startsWith('/portal/')) return 'portal';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  if (pathname === '/app' || pathname.startsWith('/app/')) return 'app';
  return null;
}

/** The permission required to view `pathname`, or undefined if unguarded. */
export function permissionForPath(pathname: string): string | undefined {
  const branch = branchOf(pathname);
  if (!branch) return undefined;
  const rules = ROUTE_RULES[branch];
  // Longest-prefix match wins, matching the source apps' convention. The
  // match itself must land on a path boundary (exact, or followed by '/') —
  // a bare `startsWith` would let prefix '/projects' also match a sibling
  // route like '/portal/projectsomething'. This table was empty until this
  // pass (every branch had zero rules), so the missing boundary check was
  // dormant and untested; it's fixed here, the first time a real rule can
  // actually be matched against, rather than left for whoever adds the next
  // route whose name happens to share a prefix.
  const match = rules
    .filter((r) => {
      const full = `/${branch}${r.prefix}`;
      return pathname === full || pathname.startsWith(`${full}/`);
    })
    .sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return match?.permission;
}
