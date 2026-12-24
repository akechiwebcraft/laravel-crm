import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type DataTableColumn } from './data-table';

interface Row {
  id: string;
  name: string;
}

const ROWS: Row[] = [
  { id: '1', name: 'Charlie' },
  { id: '2', name: 'Ada' },
  { id: '3', name: 'Bob' },
];

const COLUMNS: DataTableColumn<Row>[] = [{ key: 'name', header: 'Name' }];

function Harness({ initial = [] as string[] }) {
  const [selected, setSelected] = React.useState<string[]>(initial);
  return (
    <>
      <span data-testid="selected">{selected.join(',')}</span>
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        getRowId={(r) => r.id}
        selectable
        selectedIds={selected}
        onSelectionChange={setSelected}
      />
    </>
  );
}

describe('DataTable selection model', () => {
  it('renders a leading checkbox column with a header + one per row', () => {
    render(<Harness />);
    // header select-all + 3 row checkboxes
    expect(screen.getByRole('checkbox', { name: /select all rows on this page/i })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { name: /select row/i })).toHaveLength(3);
  });

  it('toggles a single row', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getAllByRole('checkbox', { name: /select row/i })[1]);
    expect(screen.getByTestId('selected')).toHaveTextContent('2');
  });

  it('header checkbox selects the whole page, then clears it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const header = screen.getByRole('checkbox', { name: /select all rows on this page/i });
    await user.click(header);
    expect(screen.getByTestId('selected')).toHaveTextContent('1,2,3');
    await user.click(header);
    expect(screen.getByTestId('selected')).toHaveTextContent('');
  });

  it('header checkbox is tri-state (indeterminate) with a partial selection', () => {
    render(<Harness initial={['2']} />);
    const header = screen.getByRole('checkbox', { name: /select all rows on this page/i });
    expect(header).toHaveAttribute('data-state', 'indeterminate');
  });

  it('header checkbox is checked when the full page is selected', () => {
    render(<Harness initial={['1', '2', '3']} />);
    const header = screen.getByRole('checkbox', { name: /select all rows on this page/i });
    expect(header).toHaveAttribute('data-state', 'checked');
  });
});
