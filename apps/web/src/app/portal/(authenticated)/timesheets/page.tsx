/**
 * My Timesheets — Projectile layout. Left: the shared "Projects Name" rail.
 * Right: status tabs (Not Submitted / Pending For Approval / Approved /
 * Rejected) with the weekly entry editor on the first tab and read-only weekly
 * accordions on the rest. All data flows through the SDK Timesheet Service
 * (TRANSITIONAL path — see `src/lib/timesheet-data.ts`'s own comment);
 * tolerant empty states until the backend is reachable.
 *
 * Ported from apps/portal/src/app/(portal)/timesheets/page.tsx as the
 * self-service "my own current/recent weeks" view `my-timesheet.tsx`'s
 * dashboard widget already links to — NOT the manager-approval inbox (that's
 * the unified `/actions` approvals surface doc 24/30 already built, per
 * MASTER_PROGRESS; nothing here duplicates it).
 *
 * Two source components are deliberately NOT included this pass, each its
 * own small-to-medium feature rather than a trivial wire-through:
 *   - `BackdatedRequest` (requesting to log time against a closed/past
 *     period): a full two-tab dialog (create + status-history) that needs
 *     its own gateway-proxied endpoints (`POST`/`GET /timesheets/
 *     backdated-requests`) — real, standalone scope, deferred like doc 17's
 *     CSV import/saved views were for Projects.
 *   - `TimesheetStatusBadge`: ported nowhere, not just deferred — grep shows
 *     apps/portal's own page/week-editor/week-accordions never actually
 *     import or render it either. It's dead code in the source itself, so
 *     there's nothing to match at parity; adding it here would be
 *     embellishing past what the real page does, the same call the Projects
 *     pass made about `OpportunityCard`'s unused status badge/progress bar.
 * `ExportButton` (CSV export) IS included — a genuinely trivial wire-through,
 * needing no new endpoint, just the `entries` this page already loads.
 *
 * Every internal link is prefixed `/portal` (this branch's real mount point)
 * where the source uses a bare root path — same fix class as the Projects/
 * Notifications passes' dashboard-widget hrefs.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { UnderlineTabs } from '@rocketcrm/ui';
import { loadEntries, loadTimesheets, loadTimesheetSummary } from '@/lib/timesheet-data';
import { loadProjects } from '@/lib/projects-data';
import { parseISODate, toISODate, weekRange } from '@/lib/dates';
import { ProjectsRail } from '@/components/shared/projects-rail';
import { WeekEditor } from '@/components/timesheet/week-editor';
import { WeekAccordions } from '@/components/timesheet/week-accordions';
import { ExportButton } from '@/components/timesheet/export-button';

export const metadata: Metadata = { title: 'My Timesheets' };

const TABS = [
  { key: 'notsubmitted', label: 'Not Submitted' },
  { key: 'submitted', label: 'Pending For Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function TimesheetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const status = TABS.some((tab) => tab.key === first(sp.status)) ? first(sp.status)! : 'notsubmitted';
  const projectParam = first(sp.project);

  const today = toISODate(new Date());
  const anchor = parseISODate(first(sp.date), new Date(`${today}T00:00:00.000Z`));
  const week = weekRange(anchor);

  const [projectsResult, entries, timesheets, summary] = await Promise.all([
    loadProjects({ pageSize: 50 }),
    status === 'notsubmitted' ? loadEntries({ from: week.start, to: week.end }) : Promise.resolve([]),
    status === 'notsubmitted'
      ? Promise.resolve([])
      : loadTimesheets({ status, pageSize: 24 }),
    loadTimesheetSummary({ from: week.start, to: week.end }),
  ]);

  const projects = projectsResult.items.map((project) => ({ id: project.id, name: project.name }));
  const activeProject = projectParam ?? projects[0]?.id;
  const activeProjectName = projects.find((project) => project.id === activeProject)?.name;

  const tabHref = (key: string) =>
    `/portal/timesheets?status=${key}${activeProject ? `&project=${activeProject}` : ''}`;

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <ProjectsRail
        projects={projects}
        activeId={activeProject}
        basePath="/portal/timesheets"
        otherParams={{ status }}
      />

      <section className="min-w-0 flex-1 overflow-hidden rounded-xl border bg-card shadow-sm">
        {/* Tabs + actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pr-3">
          <UnderlineTabs
            as={Link}
            className="border-b-0 px-4"
            activeKey={status}
            items={TABS.map((tab) => ({ key: tab.key, label: tab.label, href: tabHref(tab.key) }))}
          />
          <div className="flex items-center gap-2 py-2">
            <ExportButton entries={entries} filename={`timesheet-${week.start}.csv`} iconOnly />
          </div>
        </div>

        {status === 'notsubmitted' ? (
          <WeekEditor
            days={week.days}
            entries={entries}
            projectId={activeProject}
            projectName={activeProjectName}
            targetHours={summary?.targetHours ?? 40}
          />
        ) : (
          <WeekAccordions
            timesheets={timesheets}
            targetHours={summary?.targetHours ?? 40}
            emptyLabel={
              status === 'submitted'
                ? 'No timesheets pending approval.'
                : status === 'approved'
                  ? 'No approved timesheets yet.'
                  : 'No rejected timesheets.'
            }
          />
        )}
      </section>
    </div>
  );
}
