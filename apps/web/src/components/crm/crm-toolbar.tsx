'use client';

/**
 * Generic CRM list toolbar — a debounced search box, any number of Select
 * filters, an optional sort Select and an optional table/grid view toggle.
 * Everything is reflected in the URL search params so the server list page is
 * the single source of truth; changing search/filters/sort resets pagination.
 *
 * This is the shared piece the Contacts/Companies passes will reuse (the
 * source's own component is already generic across all three CRM entities),
 * so it lives here in the shared `components/crm` location rather than
 * duplicated inline into the Leads page.
 *
 * Adapted from apps/portal/src/components/crm/crm-toolbar.tsx with one
 * deliberate trim: the trailing `DensityToggle` is dropped. In the source it
 * reads/writes `useDensity`/`useSetDensity` from `lib/preferences.ts` — a
 * whole doc-12 localStorage-backed preference system (shared with the
 * Settings › Preferences panel) that nothing in apps/web has ported, and no
 * prior TRANSITIONAL-path pass has needed (Projects/Tasks/Timesheets all
 * render their own plain card/list views with no density concept at all).
 * Adding it here would mean porting that whole system for one toggle button
 * — a whole feature, not a missing wire, the same class of thing this file's
 * history keeps deferring elsewhere (bulk actions, saved views, CSV import).
 * Search/filters/sort/view-toggle — the actual core list controls this pass
 * is scoped to — are otherwise unchanged from the source.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, LayoutGrid, Table as TableIcon } from 'lucide-react';
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@rocketcrm/ui';
import type { OptionDef } from '@/lib/crm-utils';

export type CrmView = 'table' | 'grid';

export interface ToolbarFilter {
  /** URL search-param key (e.g. "status", "source", "type"). */
  param: string;
  /** Accessible label / placeholder ("Status", "Source"…). */
  label: string;
  value: string;
  /** Options including an `all` sentinel (use `withAll`). */
  options: OptionDef[];
  widthClass?: string;
}

const VIEWS: { value: CrmView; icon: typeof TableIcon; label: string }[] = [
  { value: 'table', icon: TableIcon, label: 'Table view' },
  { value: 'grid', icon: LayoutGrid, label: 'Grid view' },
];

export function CrmToolbar({
  search,
  searchPlaceholder = 'Search…',
  filters = [],
  sort,
  sortOptions,
  view,
}: {
  search: string;
  searchPlaceholder?: string;
  filters?: ToolbarFilter[];
  sort?: string;
  sortOptions?: OptionDef[];
  view?: CrmView;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [term, setTerm] = React.useState(search);

  const apply = React.useCallback(
    (changes: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '' || value === 'all') next.delete(key);
        else next.set(key, value);
      }
      if (resetPage) next.delete('page');
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  React.useEffect(() => {
    const id = setTimeout(() => {
      if (term !== search) apply({ q: term || null });
    }, 350);
    return () => clearTimeout(id);
  }, [term, search, apply]);

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="relative w-full lg:max-w-xs">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="pl-8"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {filters.map((filter) => (
          <Select key={filter.param} value={filter.value} onValueChange={(value) => apply({ [filter.param]: value })}>
            <SelectTrigger className={filter.widthClass ?? 'w-40'} aria-label={`Filter by ${filter.label.toLowerCase()}`}>
              <SelectValue placeholder={filter.label} />
            </SelectTrigger>
            <SelectContent>
              {filter.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}

        {sortOptions && sort !== undefined && (
          <Select value={sort} onValueChange={(value) => apply({ sort: value })}>
            <SelectTrigger className="w-44" aria-label="Sort">
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {view !== undefined && (
          <div role="group" aria-label="View" className="inline-flex rounded-md border p-0.5">
            {VIEWS.map(({ value, icon: Icon, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => apply({ view: value }, false)}
                aria-label={label}
                aria-pressed={view === value}
                className={cn(
                  'flex size-7 items-center justify-center rounded transition-colors',
                  view === value ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
                )}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
