'use client';

/**
 * Generic pagination control (doc 12) — total summary, page-size selector
 * (20/50/100), jump-to-page and prev/next, all URL-driven (`?page`, `?size`).
 * Changing size resets to page 1 so a shorter page never strands the reader.
 * Ported verbatim from apps/portal/src/components/shared/list-pagination.tsx.
 */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ListPager } from '@rocketcrm/ui';

export function ListPagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  noun = 'item',
  nounPlural = 'items',
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  /** The page size actually applied by the server (drives the selector's current value). */
  pageSize?: number;
  noun?: string;
  nounPlural?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const apply = (changes: Record<string, string | null>, resetPage = false) => {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) sp.delete(key);
      else sp.set(key, value);
    }
    if (resetPage) sp.delete('page');
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  return (
    <ListPager
      page={page}
      pageSize={pageSize ?? 20}
      totalItems={totalItems}
      totalPages={totalPages}
      noun={noun}
      nounPlural={nounPlural}
      onPageChange={(next) => apply({ page: next <= 1 ? null : String(next) })}
      onPageSizeChange={
        pageSize === undefined
          ? undefined
          : (size) => apply({ size: size === 20 ? null : String(size) }, true)
      }
    />
  );
}
