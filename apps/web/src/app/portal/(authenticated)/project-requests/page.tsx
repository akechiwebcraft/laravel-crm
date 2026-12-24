/**
 * Project Requests — the Internal Projects Request intake queue: "Total
 * Projects (n)" toolbar with search/pager and the request card grid. Ported
 * from apps/portal/src/app/(portal)/project-requests/page.tsx. Server
 * component; filters live in URL search params.
 *
 * Same TRANSITIONAL gateway/SDK path as Projects/Timesheets/Tasks (see
 * src/lib/project-requests-data.ts's own comment) — confirmed, not assumed,
 * that this is a project-service sub-resource (`project-requests`), not a
 * separate service or a task-service concept.
 *
 * This is the page `pending-approvals.tsx`'s dashboard widget has linked to
 * since two passes ago (`/portal/project-requests`, previously 404ing) —
 * that widget itself reads a *different*, narrower endpoint
 * (`/project-requests/approvals/pending`, the pending-only subset), and this
 * page's own "Review" destination is intentionally the module's full list,
 * not a re-fetch of the same narrow query.
 *
 * Relationship to `/actions` (doc 13's unified approvals inbox, not ported
 * to apps/web — no `/portal/actions` route exists here) checked, not
 * assumed: `actions-data.ts`'s `loadActionsInbox` aggregates the
 * *pending-only* subset of project requests (plus timesheets/deals/WBS/
 * leave/workflow) into one cross-module queue with inline approve/reject,
 * sourced from the same `/project-requests/approvals/pending` endpoint the
 * dashboard widget uses. This page is the module's own browse-everything
 * view (`GET /project-requests`, every status, searchable, paginated) that
 * `/actions`' per-row "Open" link and this dashboard widget both point at —
 * the module-specific list the inbox delegates to, not a second copy of the
 * inbox itself. Since neither `/actions` nor this page's own detail route
 * exists in apps/web yet, no inline approve/reject was built here either;
 * see below.
 *
 * Deliberately scoped to a read-only list, each omission stated rather than
 * silently dropped:
 *   - `ProjectsTabs` (Client Projects / Internal Projects / Internal
 *     Projects Request) is left out entirely, matching the Projects page's
 *     own call: Internal Projects (`/portal/internal-projects`) still has no
 *     ported page, so including the shared tab bar would still carry one
 *     disguised dead link even now that two of its three destinations are
 *     real. Revisit once Internal Projects ports too.
 *   - The "+ Request Project" action is dropped, not wired to a 404: its
 *     target, the source's `new/page.tsx`, is a real two-step
 *     (Project Details / Key Stakeholder Details) form component
 *     (`RequestProjectForm`), not a trivial wire-through — a whole feature,
 *     out of scope for a list-only pass per this pass's own instructions.
 *   - There is no inline approve/reject action on this page to defer in the
 *     first place: read from the source first, not assumed — the source's
 *     own list page (`(portal)/project-requests/page.tsx`) renders only
 *     `RequestCard`, which links to the `[id]` detail route; the decision
 *     buttons live there (124 lines: approval flow + status-history table)
 *     and, separately, inline in `/actions`. Neither exists in apps/web, so
 *     this page carries no write path at all, unlike Timesheets' Save/
 *     Submit actions.
 *   - Request detail (`[id]/page.tsx`) is out of scope for the same reason —
 *     `RequestCard`'s title link 404s today, honestly, at the correct
 *     forward-compatible `/portal/project-requests/:id` path.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertCircle, FilePlus2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle, Button } from '@rocketcrm/ui';
import { loadProjectRequests, PAGE_SIZE } from '@/lib/project-requests-data';
import { EmptyLayout } from '@/components/layout/empty-layout';
import { SearchInput } from '@/components/shared/search-input';
import { ListPagination } from '@/components/shared/list-pagination';
import { RequestCard } from '@/components/requests/request-card';

export const metadata: Metadata = { title: 'Internal Projects Request' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProjectRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const search = first(sp.q) ?? '';
  const page = Math.max(1, Number.parseInt(first(sp.page) ?? '1', 10) || 1);

  const result = await loadProjectRequests({
    search: search || undefined,
    sort: '-createdAt',
    page,
    pageSize: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">
          Total Projects&ensp;<span className="font-bold">({result.totalItems})</span>
        </h2>
        <div className="mx-auto w-full max-w-sm">
          <SearchInput placeholder="Search" />
        </div>
        <div className="ml-auto">
          <ListPagination
            page={result.page}
            totalPages={result.totalPages}
            totalItems={result.totalItems}
            pageSize={result.pageSize}
            noun="request"
            nounPlural="requests"
          />
        </div>
      </div>

      {result.error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Couldn&apos;t load requests</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : result.items.length === 0 ? (
        <EmptyLayout
          icon={<FilePlus2 className="size-6" />}
          title="No Data Found"
          description={search !== '' ? 'Try clearing the search.' : undefined}
          action={
            search !== '' ? (
              <Button asChild variant="outline">
                <Link href="/portal/project-requests">Clear search</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {result.items.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </div>
      )}
    </div>
  );
}
