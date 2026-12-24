/**
 * Tasks — the backlog list, resolving `todays-tasks.tsx`'s dashboard-widget
 * link (fixed to the correct forward-compatible `/portal/tasks` path two
 * passes ago, 404ing until now). Ported from
 * apps/portal/src/app/(portal)/tasks/page.tsx: server component driven by the
 * doc-30 W6 filter params. Task-service is on the TRANSITIONAL gateway/SDK
 * path (see `src/lib/task-data.ts`'s own comment) — confirmed, not assumed,
 * by directory listing before writing anything here.
 *
 * **Scope: read-only Backlog list only** — the source page's primary view is
 * Kanban (`view=board`, the default), with Board / Backlog / Epics as a
 * segmented control. This pass ports the LIST alternate (`view=backlog`)
 * only, matching the read-only, list-only discipline every prior pass in
 * this table has followed for its own domain:
 *   - The Board (Kanban) and Epics views are NOT ported. Board needs the
 *     doc-14 `AccessibleBoard` drag-and-drop pattern and a `/tasks/move`
 *     write path; Epics is its own aggregate view. Neither is a "missing
 *     wire" — both are whole surfaces this pass doesn't build. The view
 *     switcher itself (`TasksToolbar`'s Board/Backlog/Epics tabs) is
 *     therefore left out entirely too — same call the Projects pass made in
 *     dropping `ProjectsTabs` rather than ship two more disguised dead links
 *     for tabs whose destinations don't exist here.
 *   - The backlog list's own multi-select + bulk-action bar (doc 30 W6's
 *     `BacklogBulkList`) is dropped — a whole feature (permission-gated
 *     status/priority/sprint/delete bar, a server dry-run confirm dialog,
 *     `/api/tasks/bulk`), not a missing wire, matching Projects' exclusion of
 *     `ProjectsBulkGrid`. `TaskFilterBar`'s search/assignee/priority/labels/
 *     flags ARE kept (it's the source's core filter surface, not a bulk-bar
 *     add-on — see that component's own comment), as are `loadSprints`'s
 *     summary cards.
 *   - `TasksSavedViews` and `TaskImportButton`/`CrmExportButton` (doc 30 W6
 *     saved views / CSV import / CSV export) are left out — whole features
 *     doc 30 added later, exactly the class of thing Projects deferred for
 *     `ProjectsSavedViews`/`ProjectImportButton`.
 *   - No real pagination: the source's own Backlog view never paginated
 *     either (`loadTasks({ scope: 'backlog', pageSize: 200, ...filterQuery })`
 *     with no `page` param) — matched exactly rather than inventing a pager
 *     the source itself doesn't have.
 *   - Task detail, create/edit, recurrence editing, comments/attachments/
 *     subtasks: all out of scope. `Task.recurrence` isn't even fetchable here
 *     — the SDK model's own comment says "on task detail only — list rows do
 *     not carry it" — so there is nothing to render a recurrence indicator
 *     from on this list, real or otherwise; none was added.
 *   - The backlog rows have no title link to a detail page even in
 *     apps/portal's own source (see `task-list.tsx`'s comment) — so unlike
 *     Projects/OpportunityCard, there's no "correct but still-404ing" link to
 *     carry over here.
 */
import type { Metadata } from 'next';
import { ListTodo } from 'lucide-react';
import { PageHeader } from '@rocketcrm/ui';
import { loadTasks, loadSprints } from '@/lib/task-data';
import type { TaskQuery } from '@rocketcrm/sdk';
import { TaskFilterBar } from '@/components/tasks/task-filter-bar';
// Pure parser, imported from the non-client module: this page is a server
// component, and calling a client module's export from the server throws.
import { readTaskFilters } from '@/components/tasks/task-filters';
import { BacklogView } from '@/components/tasks/backlog-view';

export const metadata: Metadata = { title: 'Tasks' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const filters = readTaskFilters((key) => first(sp[key]));

  // Only filters task-service actually implements are forwarded — every one
  // of these maps to a real branch of `ListTasksQueryDto`/`findAll`.
  const filterQuery: TaskQuery = {
    ...(filters.q ? { search: filters.q } : {}),
    ...(filters.assignee !== 'all' ? { assigneeId: filters.assignee } : {}),
    ...(filters.priority !== 'all' ? { priority: filters.priority } : {}),
    ...(filters.labels ? { labels: filters.labels } : {}),
    ...(filters.flags.overdue ? { overdue: true } : {}),
    ...(filters.flags.blocked ? { blocked: true } : {}),
    ...(filters.flags.watching ? { watcherId: 'me' } : {}),
    ...(filters.flags.subtasks ? { includeSubtasks: true } : {}),
    ...(filters.flags.archived ? { archived: true } : {}),
  };
  const hasFilters = Object.keys(filterQuery).length > 0;

  const [sprints, tasks] = await Promise.all([
    loadSprints(),
    loadTasks({ scope: 'backlog', pageSize: 200, ...filterQuery }),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<ListTodo className="size-5" />}
        title="Tasks"
        description="Your task backlog."
      />

      <TaskFilterBar filters={filters} />

      <BacklogView sprints={sprints} tasks={tasks} hasFilters={hasFilters} />
    </div>
  );
}
