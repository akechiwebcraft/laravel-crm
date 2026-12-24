/**
 * Offset-pagination helpers shared by every direct-DB domain in src/server/**.
 *
 * A local, dependency-free port of `@rocketcrm/common`'s pagination helpers
 * (`packages/common/src/pagination/pagination.ts`). Kept as a small local
 * copy rather than importing `@rocketcrm/common` directly, since that
 * package's barrel (`packages/common/src/index.ts`) also re-exports
 * NestJS-coupled modules (middleware, interceptors, a `Module`) that this
 * NestJS-free server layer has no business depending on. The algorithm here
 * is byte-for-byte the same as the original, so a page of results from this
 * app matches what the same query returned through the gateway.
 */
export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface NormalizedPagination {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Clamp/normalize raw pagination input into safe DB skip/take values. */
export function normalizePagination(params: PaginationParams = {}): NormalizedPagination {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const rawSize = Math.floor(params.pageSize ?? DEFAULT_PAGE_SIZE);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, rawSize));
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function buildPaginationMeta(
  totalItems: number,
  page: number,
  pageSize: number,
): PaginationMeta {
  const totalPages = pageSize > 0 ? Math.ceil(totalItems / pageSize) : 0;
  return {
    page,
    pageSize,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}
