import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { VirtualList } from './virtual-list';

const ITEMS = Array.from({ length: 1000 }, (_, i) => ({ id: i, label: `Row ${i}` }));

describe('VirtualList', () => {
  it('renders only a windowed slice of a 1000-row list, not all of it', () => {
    render(
      <VirtualList
        items={ITEMS}
        rowHeight={40}
        height={200}
        overscan={0}
        getKey={(item) => item.id}
        renderRow={(item) => <span>{item.label}</span>}
      />,
    );
    // viewport 200px / 40px rows = 5 visible rows, no overscan.
    expect(screen.getByText('Row 0')).toBeInTheDocument();
    expect(screen.getByText('Row 4')).toBeInTheDocument();
    expect(screen.queryByText('Row 5')).not.toBeInTheDocument();
    expect(screen.queryByText('Row 999')).not.toBeInTheDocument();
  });

  it('renders a different window after scrolling', () => {
    render(
      <VirtualList
        items={ITEMS}
        rowHeight={40}
        height={200}
        overscan={0}
        getKey={(item) => item.id}
        renderRow={(item) => <span>{item.label}</span>}
      />,
    );
    const scrollContainer = screen.getByRole('list');
    fireEvent.scroll(scrollContainer, { target: { scrollTop: 4000 } });

    // 4000/40 = row 100 is the first visible row now.
    expect(screen.getByText('Row 100')).toBeInTheDocument();
    expect(screen.queryByText('Row 0')).not.toBeInTheDocument();
  });

  it('applies top/bottom spacer padding so total scroll height is preserved', () => {
    render(
      <VirtualList
        items={ITEMS}
        rowHeight={40}
        height={200}
        overscan={0}
        getKey={(item) => item.id}
        renderRow={(item) => <span>{item.label}</span>}
      />,
    );
    const scrollContainer = screen.getByRole('list');
    const spacer = scrollContainer.firstElementChild as HTMLElement;
    expect(spacer.style.paddingTop).toBe('0px');
    // 1000 rows - 5 visible = 995 rows below, at 40px each.
    expect(spacer.style.paddingBottom).toBe('39800px');
  });

  it('renders no rows for an empty items array without throwing', () => {
    render(<VirtualList items={[]} rowHeight={40} height={200} renderRow={() => <span>row</span>} />);
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.queryByText('row')).not.toBeInTheDocument();
  });
});
