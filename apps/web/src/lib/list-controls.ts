'use client';

/**
 * URL-driven list controls (doc 12). Header sort on a server-paginated table
 * must re-query the server — never client-sort the loaded page — so this
 * hook translates between the DataTable's 3-way `sortState` and the shared
 * `?sort=-field` URL convention (same one `CrmToolbar` writes: `-` prefix =
 * descending, absent = ascending, missing = unsorted).
 *
 * Ported verbatim from apps/portal/src/lib/list-controls.ts — only
 * `parseSortParam`/`serializeSortState`/`useServerSort` are carried over; the
 * source file has no other exports this pass needs.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { DataTableSortState } from '@rocketcrm/ui';

export function parseSortParam(sort: string | null | undefined): DataTableSortState | null {
  if (!sort) return null;
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  if (!key) return null;
  return { key, direction: desc ? 'desc' : 'asc' };
}

export function serializeSortState(state: DataTableSortState | null): string | null {
  if (!state) return null;
  return state.direction === 'desc' ? `-${state.key}` : state.key;
}

function useApplyParams() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return React.useCallback(
    (changes: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      if (resetPage) next.delete('page');
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );
}

/** Reads/writes the `?sort=` param as a DataTable server sort. */
export function useServerSort(): {
  sortState: DataTableSortState | null;
  onSortChange: (next: DataTableSortState | null) => void;
} {
  const params = useSearchParams();
  const apply = useApplyParams();
  const sortState = parseSortParam(params.get('sort'));
  const onSortChange = React.useCallback(
    (next: DataTableSortState | null) => apply({ sort: serializeSortState(next) }),
    [apply],
  );
  return { sortState, onSortChange };
}
