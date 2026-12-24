import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AccessibleBoard, type AccessibleBoardColumn } from './accessible-board';

// jsdom has no ResizeObserver; dnd-kit's droppable/sortable rect measurement
// uses it internally. A no-op stub is the standard workaround for testing
// dnd-kit-based components without a real browser.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(global as any).ResizeObserver = ResizeObserverStub;

interface Item {
  id: string;
  name: string;
}

const COLUMNS: AccessibleBoardColumn[] = [
  { key: 'a', label: 'Column A' },
  { key: 'b', label: 'Column B' },
];

function itemsByColumn(): Record<string, Item[]> {
  return {
    a: [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Bravo' }],
    b: [{ id: '3', name: 'Charlie' }],
  };
}

describe('AccessibleBoard (board variant)', () => {
  it('renders items grouped under their columns', () => {
    render(
      <AccessibleBoard<Item>
        columns={COLUMNS}
        itemsByColumn={itemsByColumn()}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Bravo')).toBeInTheDocument();
    expect(screen.getByText('Charlie')).toBeInTheDocument();
    expect(screen.getByText('Column A')).toBeInTheDocument();
    expect(screen.getByText('Column B')).toBeInTheDocument();
  });

  it('shows the empty label for a column with no items', () => {
    render(
      <AccessibleBoard<Item>
        columns={COLUMNS}
        itemsByColumn={{ a: [], b: itemsByColumn().b }}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        emptyLabel="Nothing here"
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('"Move to…" menu is the guaranteed keyboard-accessible cross-column path: selecting a column calls onMove', async () => {
    const user = userEvent.setup();
    const onMove = jest.fn();
    render(
      <AccessibleBoard<Item>
        columns={COLUMNS}
        itemsByColumn={itemsByColumn()}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={onMove}
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );

    // Alpha lives in column A; its move-menu should offer only column B.
    await user.click(screen.getByRole('button', { name: /Move to… — Alpha/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Column B' }));

    expect(onMove).toHaveBeenCalledWith('1', 'b', 1); // appended at the end of B (which already has 1 item)
  });

  it('the move menu never offers the item\'s own column', async () => {
    const user = userEvent.setup();
    render(
      <AccessibleBoard<Item>
        columns={COLUMNS}
        itemsByColumn={itemsByColumn()}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Move to… — Alpha/i }));
    await screen.findByRole('menuitem', { name: 'Column B' });
    expect(screen.queryByRole('menuitem', { name: 'Column A' })).not.toBeInTheDocument();
  });

  it('a 2-arg renderCard receives dnd-kit drag-handle props for a scoped grip element', () => {
    let captured: Record<string, unknown> | undefined;
    render(
      <AccessibleBoard<Item>
        columns={COLUMNS}
        itemsByColumn={itemsByColumn()}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        renderCard={(item, dragHandle) => {
          if (item.id === '1') captured = dragHandle;
          return <span>{item.name}</span>;
        }}
      />,
    );
    expect(captured).toBeDefined();
    expect(captured?.role).toBe('button');
    expect(captured).toHaveProperty('aria-roledescription');
  });
});

describe('AccessibleBoard (list variant)', () => {
  it('renders a single sortable list with no columns chrome and no move menu', () => {
    render(
      <AccessibleBoard<Item>
        variant="list"
        columns={[{ key: 'all', label: 'All' }]}
        itemsByColumn={{ all: [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Bravo' }] }}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Bravo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move to…/i })).not.toBeInTheDocument();
  });

  it('shows the empty label when the list has no items', () => {
    render(
      <AccessibleBoard<Item>
        variant="list"
        columns={[{ key: 'all', label: 'All' }]}
        itemsByColumn={{ all: [] }}
        getItemId={(i) => i.id}
        getItemLabel={(i) => i.name}
        onMove={jest.fn()}
        emptyLabel="No notes"
        renderCard={(item) => <span>{item.name}</span>}
      />,
    );
    expect(screen.getByText('No notes')).toBeInTheDocument();
  });
});
