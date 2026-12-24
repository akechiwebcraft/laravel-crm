'use client';

/**
 * Leads table view — sortable DataTable; clicking a row opens the lead.
 *
 * Adapted from apps/portal/src/components/crm/lead-table.tsx with the
 * multi-select layer removed: the source component's `selectable`/
 * `selectedIds`/`onSelectionChange` props exist only for `LeadsBulkTable`
 * (doc 17's bulk-action bar) to drive — a whole feature this pass doesn't
 * port (see the Leads page's own comment), so those props and the leading
 * checkbox column are dropped entirely rather than carried over unused.
 * `useDensity` (`lib/preferences.ts`) is dropped for the same reason
 * `CrmToolbar` drops its `DensityToggle` — see that file's comment; `density`
 * is an optional `DataTable` prop that defaults to 'comfortable', so omitting
 * it changes nothing about the table's actual behavior.
 *
 * The row-click target, `/portal/leads/:id`, still 404s today, honestly, at
 * the correct forward-compatible path — the Lead detail page ([id]/page.tsx)
 * is out of scope for this list-only pass, the same "still 404s, but at the
 * right path" call this file's history has made for every list row/card so
 * far (Projects' `OpportunityCard`, Project Requests' `RequestCard`).
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { DataTable, type DataTableColumn } from '@rocketcrm/ui';
import type { Lead } from '@rocketcrm/sdk';
import { formatCurrency, statusLabel } from '@/lib/format';
import { scoreTone } from '@/lib/crm-utils';
import { useServerSort } from '@/lib/list-controls';
import { CrmStatusBadge } from './crm-status-badge';

export function LeadTable({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const { sortState, onSortChange } = useServerSort();

  // Sortable flags mirror crm-service's leads SORTABLE allowlist exactly
  // (services/crm-service/src/modules/leads/leads.service.ts: name, createdAt,
  // updatedAt, score, value) — a column the server can't order by must never
  // claim to sort (doc 12), verified against the real backend, not assumed.
  const columns = React.useMemo<DataTableColumn<Lead>[]>(
    () => [
      {
        key: 'name',
        header: 'Lead',
        sortable: true,
        cell: (l) => (
          <div className="flex flex-col">
            <span className="font-medium">{l.name}</span>
            {(l.company || l.email) && (
              <span className="text-xs text-muted-foreground">{l.company ?? l.email}</span>
            )}
          </div>
        ),
      },
      { key: 'status', header: 'Status', cell: (l) => <CrmStatusBadge status={l.status} /> },
      {
        key: 'source',
        header: 'Source',
        cell: (l) => (l.source ? statusLabel(l.source) : '—'),
      },
      {
        key: 'score',
        header: 'Score',
        sortable: true,
        align: 'right',
        cell: (l) =>
          typeof l.score === 'number' ? (
            <span className="inline-flex items-center gap-2">
              <span className={`size-2 rounded-full ${scoreTone(l.score)}`} aria-hidden="true" />
              <span className="tabular-nums">{l.score}</span>
            </span>
          ) : (
            '—'
          ),
      },
      {
        key: 'value',
        header: 'Value',
        sortable: true,
        align: 'right',
        cell: (l) => formatCurrency(l.value, l.currency),
      },
      { key: 'ownerName', header: 'Owner', cell: (l) => l.ownerName ?? '—' },
    ],
    [],
  );

  return (
    <DataTable
      columns={columns}
      data={leads}
      getRowId={(l) => l.id}
      onRowClick={(l) => router.push(`/portal/leads/${encodeURIComponent(l.id)}`)}
      sortMode="server"
      sortState={sortState}
      onSortChange={onSortChange}
    />
  );
}
