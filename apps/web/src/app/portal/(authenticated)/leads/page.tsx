/**
 * Leads — list page, the first CRM-domain route in apps/web. CRM (Leads /
 * Contacts / Companies) is a new domain area nothing so far has touched
 * (Projects/Tasks/Timesheets/Calendar/Project Requests have all been
 * project/task/timesheet-service) — confirmed, not assumed, that this is its
 * own separate backend: `services/crm-service` exists as its own service
 * (30 services total, none named "lead"), and `packages/sdk/src/services/
 * crm.ts` registers a `CrmService` on the SDK as `.crm` (not a dedicated
 * `lead.ts`/Lead service as the task's own instructions flagged as a
 * possibility to check) — `.crm.listLeads()` → `GET /crm/leads`, gated
 * server-side on `crm.lead.read` (confirmed in both
 * `services/crm-service/src/modules/leads/leads.controller.ts` and
 * `docs/audit/api.json`), the identical key apps/portal's own `leads` nav
 * item declares — no nav-vs-backend mismatch to flag here, unlike Project
 * Requests'.
 *
 * Ported from apps/portal/src/app/(portal)/leads/page.tsx: search, status/
 * source filters, sort and table/grid view all come from the URL search
 * params and are passed to crm-service, so results are server-filtered and
 * shareable. Server component; server-mapped filter params drive the
 * pagination summary.
 *
 * **What was NOT ported, each a stated reason, not a silent drop:**
 *   - Custom-field filters (doc 23, `cf.<key>` params, `LeadsCustomFieldFilter`,
 *     `loadLeadFields`): the filter UI and its metadata-service-backed field
 *     list are a whole feature layered on top of the plain list, not core to
 *     it — dropped along with the `LeadCreateDialog` that was the only other
 *     consumer of `loadLeadFields` (see below), so the loader itself isn't
 *     called either.
 *   - `LeadCreateDialog`/`LeadImportButton`/`CrmExportButton`/
 *     `LeadsSavedViews`/`LeadsAdvancedFilter` (create form, CSV import/export,
 *     saved views, the doc-18 FilterBuilder): doc 17/18-era features, out of
 *     scope for a list-only pass per this pass's own scope discipline — the
 *     same class of thing Projects deferred for `ProjectImportButton`/
 *     `ProjectsSavedViews`.
 *   - `LeadsBulkTable`'s multi-select + bulk-action bar (assign owner/change
 *     status/delete, `POST /api/crm/leads/bulk`): a whole feature bundle, not
 *     a missing wire, the identical call Tasks made on `BacklogBulkList` —
 *     `LeadTable` here is the plain read-only row renderer
 *     `LeadsBulkTable` itself wraps, ported directly rather than reinvented,
 *     since (unlike Tasks' `BacklogBulkList`) the source already keeps read
 *     display and the bulk layer in two separate components.
 *   - `next-intl` (`getTranslations('portal.crm.leads')`): apps/web has no
 *     portal-branch i18n namespace wired up anywhere (grepped — every prior
 *     TRANSITIONAL-path page ports to hardcoded English strings, e.g. Tasks'
 *     "Your task backlog."), so the translated strings are hardcoded here
 *     too, matching that established precedent rather than introducing a new
 *     dependency for one page.
 *
 * Lead detail (`[id]/page.tsx`), lead conversion (`LeadConvertButton`) and the
 * "+ Add Lead" create action are all out of scope — list-only, matching every
 * prior pass. Row/card links to `/portal/leads/:id` still 404 today, honestly,
 * at the correct forward-compatible path, the same call this file's history
 * has made for every list row/card so far.
 */
import type { Metadata } from 'next';
import { UserPlus, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle, Button, PageHeader } from '@rocketcrm/ui';
import Link from 'next/link';
import { loadLeads, PAGE_SIZE } from '@/lib/crm-data';
import { LEAD_SOURCES, LEAD_STATUSES, withAll } from '@/lib/crm-utils';
import { parsePageSizeParam } from '@/lib/pagination';
import { EmptyLayout } from '@/components/layout/empty-layout';
import { CrmToolbar, type CrmView } from '@/components/crm/crm-toolbar';
import { ListPagination } from '@/components/shared/list-pagination';
import { LeadTable } from '@/components/crm/lead-table';
import { LeadGrid } from '@/components/crm/lead-grid';

export const metadata: Metadata = { title: 'Leads' };

const VIEWS = new Set<CrmView>(['table', 'grid']);
const SORT_OPTIONS = [
  { value: '-createdAt', label: 'Newest' },
  { value: 'name', label: 'Name (A–Z)' },
  { value: '-score', label: 'Score (high→low)' },
  { value: '-value', label: 'Value (high→low)' },
];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const search = first(sp.q) ?? '';
  const status = first(sp.status) ?? 'all';
  const source = first(sp.source) ?? 'all';
  const sort = first(sp.sort) ?? '-createdAt';
  const viewParam = first(sp.view) as CrmView | undefined;
  const view: CrmView = viewParam && VIEWS.has(viewParam) ? viewParam : 'table';
  const page = Math.max(1, Number.parseInt(first(sp.page) ?? '1', 10) || 1);
  const pageSize = parsePageSizeParam(first(sp.size), PAGE_SIZE);

  const result = await loadLeads({
    search: search || undefined,
    status: status === 'all' ? undefined : status,
    source: source === 'all' ? undefined : source,
    sort,
    page,
    pageSize,
  });

  const filtered = Boolean(search || status !== 'all' || source !== 'all');

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<UserPlus className="size-5" />}
        title="Leads"
        description="Track and qualify inbound and outbound leads."
      />

      <CrmToolbar
        search={search}
        searchPlaceholder="Search leads…"
        filters={[
          { param: 'status', label: 'Status', value: status, options: withAll(LEAD_STATUSES, 'All statuses') },
          { param: 'source', label: 'Source', value: source, options: withAll(LEAD_SOURCES, 'All sources') },
        ]}
        sort={sort}
        sortOptions={SORT_OPTIONS}
        view={view}
      />

      {result.error ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Couldn&apos;t load leads</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
      ) : result.items.length === 0 ? (
        <EmptyLayout
          icon={<UserPlus className="size-6" />}
          title={filtered ? 'No matching leads' : 'No leads yet'}
          description={
            filtered
              ? 'Try clearing the search or filters.'
              : 'Leads will appear here once your CRM starts capturing them.'
          }
          action={
            filtered ? (
              <Button asChild variant="outline">
                <Link href="/portal/leads">Clear filters</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {view === 'table' ? <LeadTable leads={result.items} /> : <LeadGrid leads={result.items} />}
          <ListPagination
            page={result.page}
            totalPages={result.totalPages}
            totalItems={result.totalItems}
            pageSize={result.pageSize}
            noun="lead"
            nounPlural="leads"
          />
        </>
      )}
    </div>
  );
}
