import * as React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type DataTableColumn } from './data-table';

interface Row {
  id: string;
  name: string;
  age: number;
}

const ROWS: Row[] = [
  { id: '1', name: 'Charlie', age: 40 },
  { id: '2', name: 'Ada', age: 25 },
  { id: '3', name: 'Bob', age: 33 },
];

const COLUMNS: DataTableColumn<Row>[] = [
  { key: 'name', header: 'Name', sortable: true },
  { key: 'age', header: 'Age', sortable: true, align: 'right' },
];

function nameColumnCells() {
  // Skip the header row; return the "Name" cell of every body row in order.
  const rows = screen.getAllByRole('row').slice(1);
  return rows.map((row) => within(row).getAllByRole('cell')[0].textContent);
}

describe('DataTable', () => {
  it('renders every row and column in the given order by default (unsorted)', () => {
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} />);
    expect(nameColumnCells()).toEqual(['Charlie', 'Ada', 'Bob']);
  });

  it('cycles a sortable column asc -> desc -> unsorted on repeated header clicks', async () => {
    const user = userEvent.setup();
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} />);
    const nameHeaderButton = screen.getByRole('button', { name: 'Name' });

    await user.click(nameHeaderButton);
    expect(nameColumnCells()).toEqual(['Ada', 'Bob', 'Charlie']);
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'ascending');

    await user.click(nameHeaderButton);
    expect(nameColumnCells()).toEqual(['Charlie', 'Bob', 'Ada']);
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'descending');

    await user.click(nameHeaderButton);
    // Third click clears sorting — back to original row order.
    expect(nameColumnCells()).toEqual(['Charlie', 'Ada', 'Bob']);
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'none');
  });

  it('sorts numerically, not lexically, for numeric columns', async () => {
    const user = userEvent.setup();
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} />);
    await user.click(screen.getByRole('button', { name: 'Age' }));
    const ages = screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[1].textContent);
    expect(ages).toEqual(['25', '33', '40']);
  });

  it('does not render a sort button for a non-sortable column', () => {
    render(
      <DataTable
        columns={[{ key: 'name', header: 'Name' }]}
        data={ROWS}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Name' })).not.toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('renders loadingRows skeleton rows and no data when loading', () => {
    render(<DataTable columns={COLUMNS} data={ROWS} loading loadingRows={3} getRowId={(r) => r.id} />);
    // header row + 3 skeleton rows, no data rows.
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.queryByText('Charlie')).not.toBeInTheDocument();
  });

  it('renders the default empty state when data is empty', () => {
    render(<DataTable columns={COLUMNS} data={[]} />);
    expect(screen.getByText('No results')).toBeInTheDocument();
  });

  it('renders a custom empty state when provided', () => {
    render(<DataTable columns={COLUMNS} data={[]} emptyState={<p>Nothing to see</p>} />);
    expect(screen.getByText('Nothing to see')).toBeInTheDocument();
    expect(screen.queryByText('No results')).not.toBeInTheDocument();
  });

  it('invokes onRowClick when an interactive row is clicked, and rows get tabIndex 0', async () => {
    const user = userEvent.setup();
    const onRowClick = jest.fn();
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} onRowClick={onRowClick} />);
    const firstRow = screen.getAllByRole('row')[1];
    expect(firstRow).toHaveAttribute('tabindex', '0');
    await user.click(firstRow);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('invokes onRowClick on Enter and Space when a row is focused (keyboard activation)', async () => {
    const user = userEvent.setup();
    const onRowClick = jest.fn();
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} onRowClick={onRowClick} />);
    const firstRow = screen.getAllByRole('row')[1];
    firstRow.focus();

    await user.keyboard('{Enter}');
    expect(onRowClick).toHaveBeenCalledTimes(1);

    await user.keyboard(' ');
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });

  it('does not make rows focusable or clickable when onRowClick is not provided', () => {
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} />);
    const firstRow = screen.getAllByRole('row')[1];
    expect(firstRow).not.toHaveAttribute('tabindex');
  });

  it('renders a custom cell via the column cell renderer', () => {
    render(
      <DataTable
        columns={[{ key: 'name', header: 'Name', cell: (row) => <strong>{row.name.toUpperCase()}</strong> }]}
        data={ROWS}
        getRowId={(r) => r.id}
      />,
    );
    expect(screen.getByText('CHARLIE')).toBeInTheDocument();
  });

  it('renders a caption when provided', () => {
    render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} caption="Team roster" />);
    expect(screen.getByText('Team roster')).toBeInTheDocument();
  });

  describe('sortMode="server" (doc 12)', () => {
    it('never reorders `data` itself — trusts the caller\'s order regardless of sortState', async () => {
      const user = userEvent.setup();
      const onSortChange = jest.fn();
      render(
        <DataTable
          columns={COLUMNS}
          data={ROWS}
          getRowId={(r) => r.id}
          sortMode="server"
          sortState={{ key: 'name', direction: 'asc' }}
          onSortChange={onSortChange}
        />,
      );
      // ROWS is Charlie/Ada/Bob — if this were client-sorted asc it would be
      // Ada/Bob/Charlie. Server mode must leave it exactly as given.
      expect(nameColumnCells()).toEqual(['Charlie', 'Ada', 'Bob']);

      await user.click(screen.getByRole('button', { name: 'Name' }));
      // Sort was asc on this column, so a click cycles it to desc — via the
      // callback only; the table itself reorders nothing.
      expect(onSortChange).toHaveBeenCalledWith({ key: 'name', direction: 'desc' });
      expect(nameColumnCells()).toEqual(['Charlie', 'Ada', 'Bob']);
    });

    it('cycles asc -> desc -> null via onSortChange, driven by the controlled sortState', async () => {
      const user = userEvent.setup();
      const onSortChange = jest.fn();
      const { rerender } = render(
        <DataTable columns={COLUMNS} data={ROWS} sortMode="server" sortState={null} onSortChange={onSortChange} />,
      );

      await user.click(screen.getByRole('button', { name: 'Name' }));
      expect(onSortChange).toHaveBeenLastCalledWith({ key: 'name', direction: 'asc' });

      rerender(
        <DataTable
          columns={COLUMNS}
          data={ROWS}
          sortMode="server"
          sortState={{ key: 'name', direction: 'asc' }}
          onSortChange={onSortChange}
        />,
      );
      expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'ascending');

      await user.click(screen.getByRole('button', { name: 'Name' }));
      expect(onSortChange).toHaveBeenLastCalledWith({ key: 'name', direction: 'desc' });

      rerender(
        <DataTable
          columns={COLUMNS}
          data={ROWS}
          sortMode="server"
          sortState={{ key: 'name', direction: 'desc' }}
          onSortChange={onSortChange}
        />,
      );
      expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('aria-sort', 'descending');

      await user.click(screen.getByRole('button', { name: 'Name' }));
      expect(onSortChange).toHaveBeenLastCalledWith(null);
    });
  });

  describe('sortMode="off" (doc 12)', () => {
    it('renders no sort affordance on any column even when column.sortable is true', () => {
      render(<DataTable columns={COLUMNS} data={ROWS} sortMode="off" />);
      expect(screen.queryByRole('button', { name: 'Name' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Age' })).not.toBeInTheDocument();
      expect(screen.getByText('Name')).toBeInTheDocument();
      expect(screen.getAllByRole('columnheader')[0]).not.toHaveAttribute('aria-sort');
    });
  });

  describe('density (doc 12)', () => {
    it('applies compact row/header classes when density="compact"', () => {
      render(<DataTable columns={COLUMNS} data={ROWS} density="compact" getRowId={(r) => r.id} />);
      const firstBodyCell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0];
      expect(firstBodyCell).toHaveClass('py-1.5');
    });

    it('does not apply compact classes by default (comfortable)', () => {
      render(<DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} />);
      const firstBodyCell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0];
      expect(firstBodyCell).not.toHaveClass('py-1.5');
    });
  });
});
