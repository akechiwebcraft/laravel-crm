/**
 * Portal branch navigation data — the sidebar/command-palette's single source
 * of truth for what's in the shell, filtered per-user by
 * `@rocketcrm/ui`'s `filterVisibleNavSections` (same primitive
 * apps/portal's own `use-visible-nav.ts` uses).
 *
 * DELIBERATELY MINIMAL, not a stub: this table lists exactly the routes that
 * really exist under /portal today (dashboard, notifications, notes,
 * projects — see docs/MASTER_PROGRESS.md's dated entries). It is
 * intentionally NOT a copy of apps/portal/src/lib/navigation.ts's full
 * navSections — that table links to ~30 modules (CRM, Sales, Projects,
 * Timesheets, Employees, …) that have no ported page here yet, and linking to
 * them would be a dead end disguised as a real nav item. Add an entry here
 * exactly when its target page is actually ported (collapse-plan Phase 3),
 * copying the permission key from the source app's own navigation.ts — same
 * rule src/lib/navigation.ts's `ROUTE_RULES` comment states for the
 * route-permission table this feeds off of. `notifications` and `notes` copy
 * the source's answer of "no permission" verbatim (apps/portal/src/lib/
 * navigation.ts's `extraRoutes` entry and `notes` nav item respectively
 * neither declare one — every authenticated portal user can see their own
 * notifications/notes). Unlike the source, `notifications` is listed here as
 * a real sidebar item, not only reachable via the header bell: apps/web's
 * sidebar was, until that pass, the only nav surface at all.
 *
 * `projects` is different from all three: apps/portal/src/lib/navigation.ts's
 * `projects` nav item (and its `/project` detail extraRoute) both declare
 * `permission: 'project.read'` — genuinely gated in the source, unlike
 * notifications/notes — so this is the first entry here that actually
 * exercises `filterVisibleNavSections`' permission check rather than always
 * passing. `src/lib/navigation.ts`'s `ROUTE_RULES.portal` gained the matching
 * server-side rule (edge-enforced by src/lib/middleware/rbac.ts) so hiding
 * the sidebar link and actually blocking the route stay in sync; see that
 * file's comment.
 *
 * `timesheets` is gated the same way, copied from apps/portal/src/lib/
 * navigation.ts's `timesheets` nav item (`permission: 'timesheet.read'`) —
 * checked, not assumed, given Notifications/Notes' ungated precedent.
 *
 * `tasks` (the backlog list, `/portal/tasks`) follows the identical shape:
 * copied verbatim from apps/portal/src/lib/navigation.ts's `tasks` nav item
 * (`permission: 'task.read'`), genuinely gated in the source — checked, not
 * assumed.
 *
 * `project-requests` is gated on `project.request`, NOT `project.read` —
 * checked, not assumed, and genuinely different from `projects`' gate above:
 * apps/portal/src/lib/navigation.ts declares its own `project-requests` nav
 * item with `permission: 'project.request'`, a distinct catalog key from
 * `projects`' `project.read` (the same file already draws this exact
 * distinction elsewhere, e.g. `payroll` vs. `payslips` — two entries because
 * the permissions genuinely differ). Worth noting, not "fixing": the list
 * page's own backing call, `GET /project-requests`, is gated server-side on
 * `project.read` (`docs/audit/api.json`), not `project.request` — so a
 * caller with `project.request` but not `project.read` would see this nav
 * item yet have its data call rejected downstream, and one with `project.read`
 * but not `project.request` wouldn't see the link at all. Copied verbatim
 * from the source's real nav gate regardless, matching every prior pass's
 * rule (copy the source app's own answer, don't substitute a guessed one) —
 * the mismatch is between the source's nav and its own backend, not
 * something this port introduced or should paper over.
 *
 * `calendar` (the Timesheets Calendar month grid, `/portal/calendar`) is
 * gated on `timesheet.read` — the same key as `timesheets` itself, copied
 * verbatim from apps/portal/src/lib/navigation.ts's own `calendar` nav item
 * (label "Timesheets Calendar"), checked rather than assumed: this page
 * really is a Timesheets-domain view (per-day fill/approval status derived
 * from timesheet entries), not a general-purpose calendar, so sharing
 * Timesheets' gate is the real source answer, not a guess.
 *
 * `leads` is the first entry from a new domain area: CRM (Leads/Contacts/
 * Companies), confirmed to be its own separate backend (`services/
 * crm-service`, distinct from every project/task/timesheet-service route
 * above) — see `src/lib/crm-data.ts`'s own comment. Gated on `crm.lead.read`,
 * copied verbatim from apps/portal/src/lib/navigation.ts's own `leads` nav
 * item, and — unlike Project Requests' nav-vs-backend mismatch — this one
 * genuinely agrees with the real endpoint's own gate (`GET /crm/leads`,
 * confirmed in `services/crm-service/src/modules/leads/leads.controller.ts`
 * and `docs/audit/api.json`, both `crm.lead.read`). The CRM Overview page
 * (`/crm`, apps/portal's own module landing) is deliberately NOT added here:
 * it pulls in its own KPI tiles/lead-funnel/activity-feed summary widgets
 * (confirmed by reading `apps/portal/src/app/(portal)/crm/page.tsx`, not
 * assumed to be a trivial tab-link page) — a separate future increment once
 * Contacts/Companies exist for it to summarize, not a wire this pass can
 * close.
 */
import {
  Bell,
  CalendarCheck2,
  CalendarClock,
  FilePlus2,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  StickyNote,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';

export interface PortalNavItem {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Catalog permission key required to see this item — omit if none. */
  permission?: string;
}

export interface PortalNavSection {
  label?: string;
  items: PortalNavItem[];
}

export const portalNavSections: PortalNavSection[] = [
  {
    items: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        href: '/portal/dashboard',
        icon: LayoutDashboard,
        // No permission gate — every authenticated portal user lands here.
      },
      {
        key: 'notifications',
        label: 'Notifications',
        href: '/portal/notifications',
        icon: Bell,
        // No permission gate, matching apps/portal/src/lib/navigation.ts's
        // `extraRoutes` entry for the same path.
      },
      {
        key: 'notes',
        label: 'Sticky Notes',
        href: '/portal/notes',
        icon: StickyNote,
        // No permission gate, matching apps/portal/src/lib/navigation.ts's
        // `notes` nav item.
      },
      {
        key: 'projects',
        label: 'Projects',
        href: '/portal/projects',
        icon: FolderKanban,
        // Copied verbatim from apps/portal/src/lib/navigation.ts's `projects`
        // nav item — the first permission-gated entry in this table.
        permission: 'project.read',
      },
      {
        key: 'timesheets',
        label: 'My Timesheets',
        href: '/portal/timesheets',
        icon: CalendarClock,
        // Copied verbatim from apps/portal/src/lib/navigation.ts's
        // `timesheets` nav item.
        permission: 'timesheet.read',
      },
      {
        key: 'calendar',
        label: 'Timesheets Calendar',
        href: '/portal/calendar',
        icon: CalendarCheck2,
        // Copied verbatim from apps/portal/src/lib/navigation.ts's
        // `calendar` nav item — same gate as `timesheets` above, see this
        // file's header comment for why that's the real answer, not a
        // guess.
        permission: 'timesheet.read',
      },
      {
        key: 'tasks',
        label: 'Tasks',
        href: '/portal/tasks',
        icon: ListTodo,
        // Copied verbatim from apps/portal/src/lib/navigation.ts's `tasks`
        // nav item.
        permission: 'task.read',
      },
      {
        key: 'project-requests',
        label: 'Project Requests',
        href: '/portal/project-requests',
        icon: FilePlus2,
        // Copied verbatim from apps/portal/src/lib/navigation.ts's
        // `project-requests` nav item — see this file's header comment for
        // why this is `project.request`, not `project.read`.
        permission: 'project.request',
      },
      {
        key: 'leads',
        label: 'Leads',
        href: '/portal/leads',
        icon: UserPlus,
        // First CRM-domain entry — copied verbatim from apps/portal/src/lib/
        // navigation.ts's `leads` nav item. See this file's header comment
        // for why `crm.lead.read` is genuinely the real gate here (both nav
        // and backend agree, unlike Project Requests' mismatch above).
        permission: 'crm.lead.read',
      },
    ],
  },
];
