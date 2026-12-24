/**
 * Projects — the Client Projects list. Ported from
 * apps/portal/src/app/(portal)/projects/page.tsx: "Total Projects (n)"
 * toolbar with search, pager, sort and the Current / Pending for Closure /
 * Past segmented control, and the opportunity card grid. Server component;
 * filters live in URL search params.
 *
 * This is the first apps/web page built on the TRANSITIONAL gateway/SDK path
 * (see src/lib/projects-data.ts's own comment, and src/lib/env.ts's
 * `serverEnv.gatewayUrl` comment) — the Projects domain still lives entirely
 * in project-service, not yet ported into `@rocketcrm/db`.
 *
 * Deliberately scoped to a read-only list, matching this pass
 * (docs/MASTER_PROGRESS.md's latest entry). Left out, each for a stated
 * reason rather than silently dropped:
 *   - The Client / Internal / Requests tab bar (`ProjectsTabs` in the
 *     source): Internal Projects and Project Requests have no ported page
 *     here, so including the tab bar would add two more disguised dead links
 *     — exactly the class of bug this file's history keeps flagging. Once
 *     `/portal/internal-projects` and/or `/portal/project-requests` are
 *     ported, restore it with `active="client"`.
 *   - Bulk actions/selection (doc 17 — `ProjectsBulkGrid`'s multi-select and
 *     status/priority/archive/delete bar), CSV import (`ProjectImportButton`)
 *     and saved views (`ProjectsSavedViews`, doc 18): none of these are a
 *     missing wire, they're whole features doc 17/18 added later — the grid
 *     below is the source's plain card grid without the bulk-selection layer
 *     `ProjectsBulkGrid` adds on top of it.
 *   - Status badge / progress bar on each card: `Project.status`/`.progress`
 *     exist on the SDK model, but apps/portal's own `OpportunityCard` (the
 *     actual "core list view", confirmed by reading it, not assumed) never
 *     renders either — status is represented only via the Current/Pending/
 *     Past segmented filter, not a per-card badge. Matched to the real
 *     source exactly rather than embellished.
 *   - Project detail, create/edit, kanban, task views: out of scope for this
 *     pass (list-only) — see `opportunity-card.tsx`'s own comment for why its
 *     title link 404s today at the correct forward-compatible path.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { FolderKanban, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle, Button } from '@rocketcrm/ui';
import { loadProjects, PAGE_SIZE } from '@/lib/projects-data';
import { EmptyLayout } from '@/components/layout/empty-layout';
import { ProjectsToolbarRow } from '@/components/projects/projects-toolbar-row';
import {
  segmentStatus,
  PROJECT_SEGMENTS,
  type ProjectSegment,
} from '@/components/projects/project-segments';
import { OpportunityCard } from '@/components/projects/opportunity-card';

export const metadata: Metadata = { title: 'Projects' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const search = first(sp.q) ?? '';
  const segmentParam = first(sp.segment) as ProjectSegment | undefined;
  const segment: ProjectSegment = PROJECT_SEGMENTS.some((entry) => entry.key === segmentParam)
    ? segmentParam!
    : 'current';
  const sort = first(sp.sort) ?? '-updatedAt';
  const page = Math.max(1, Number.parseInt(first(sp.page) ?? '1', 10) || 1);

  const result = await loadProjects({
    search: search || undefined,
    status: segmentStatus(segment),
    sort,
    page,
    pageSize: PAGE_SIZE,
  });

  const filtered = search !== '' || segment !== 'current';

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
      <ProjectsToolbarRow
        totalItems={result.totalItems}
        page={result.page}
        totalPages={result.totalPages}
        pageSize={result.pageSize}
        basePath="/portal/projects"
        segment={segment}
      />

      {result.error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Couldn&apos;t load projects</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : result.items.length === 0 ? (
        <EmptyLayout
          icon={<FolderKanban className="size-6" />}
          title={filtered ? 'No matching projects' : 'No Data Found'}
          description={
            filtered
              ? 'Try clearing the search or choosing another view.'
              : 'Client projects will appear here once the project service is connected.'
          }
          action={
            filtered ? (
              // A real <Link>, not the source's raw <a href="/projects"> —
              // apps/portal has no basePath to worry about, but apps/web's
              // next.config.mjs sets `basePath: '/akechi-crm'`, which only
              // <Link>/useRouter() fold in automatically. A bare <a> here
              // would be the same class of bug the second and third
              // 2026-09-29 passes each found and fixed elsewhere
              // (window.location.assign, unprefixed widget hrefs) — caught
              // this time before it shipped, not after.
              <Button asChild variant="outline">
                <Link href="/portal/projects">Clear filters</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {result.items.map((project) => (
            <OpportunityCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}
