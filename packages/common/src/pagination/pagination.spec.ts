import {
  buildPaginationMeta,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  normalizePagination,
} from './pagination';

describe('normalizePagination', () => {
  it('applies defaults when nothing is provided', () => {
    expect(normalizePagination()).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      skip: 0,
      take: DEFAULT_PAGE_SIZE,
    });
  });

  it('computes skip from page and pageSize', () => {
    expect(normalizePagination({ page: 3, pageSize: 10 })).toEqual({
      page: 3,
      pageSize: 10,
      skip: 20,
      take: 10,
    });
  });

  it('clamps page to a minimum of 1', () => {
    expect(normalizePagination({ page: -5 }).page).toBe(1);
  });

  it('caps pageSize at MAX_PAGE_SIZE', () => {
    expect(normalizePagination({ pageSize: 9999 }).pageSize).toBe(MAX_PAGE_SIZE);
  });
});

describe('buildPaginationMeta', () => {
  it('derives totalPages and navigation flags', () => {
    expect(buildPaginationMeta(45, 2, 20)).toEqual({
      page: 2,
      pageSize: 20,
      totalItems: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  it('handles the first page with no previous', () => {
    const meta = buildPaginationMeta(5, 1, 20);
    expect(meta.hasPreviousPage).toBe(false);
    expect(meta.hasNextPage).toBe(false);
    expect(meta.totalPages).toBe(1);
  });
});
