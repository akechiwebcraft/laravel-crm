import { render, screen, fireEvent } from '@testing-library/react';
import { parseSortParam, serializeSortState, useServerSort } from './list-controls';

describe('parseSortParam', () => {
  it('parses a descending sort ("-field")', () => {
    expect(parseSortParam('-score')).toEqual({ key: 'score', direction: 'desc' });
  });

  it('parses an ascending sort (bare field)', () => {
    expect(parseSortParam('name')).toEqual({ key: 'name', direction: 'asc' });
  });

  it('returns null for missing/empty input', () => {
    expect(parseSortParam(null)).toBeNull();
    expect(parseSortParam(undefined)).toBeNull();
    expect(parseSortParam('')).toBeNull();
    expect(parseSortParam('-')).toBeNull();
  });
});

describe('serializeSortState', () => {
  it('prefixes descending with "-"', () => {
    expect(serializeSortState({ key: 'value', direction: 'desc' })).toBe('-value');
  });

  it('leaves ascending bare', () => {
    expect(serializeSortState({ key: 'name', direction: 'asc' })).toBe('name');
  });

  it('returns null for a null state (cleared sort)', () => {
    expect(serializeSortState(null)).toBeNull();
  });
});

const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/leads',
  useSearchParams: () => currentParams,
}));

function SortProbe() {
  const { sortState, onSortChange } = useServerSort();
  return (
    <button type="button" onClick={() => onSortChange({ key: 'score', direction: 'desc' })}>
      {sortState ? `${sortState.key}:${sortState.direction}` : 'unsorted'}
    </button>
  );
}

describe('useServerSort', () => {
  beforeEach(() => {
    replace.mockReset();
    currentParams = new URLSearchParams();
  });

  it('reads the current ?sort= param as a DataTableSortState', () => {
    currentParams = new URLSearchParams('sort=-value');
    render(<SortProbe />);
    expect(screen.getByRole('button')).toHaveTextContent('value:desc');
  });

  it('writes the next sort state to the URL and resets page', () => {
    currentParams = new URLSearchParams('page=3');
    render(<SortProbe />);
    fireEvent.click(screen.getByRole('button'));
    expect(replace).toHaveBeenCalledWith('/portal/leads?sort=-score', { scroll: false });
  });
});
