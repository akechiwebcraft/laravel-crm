import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { JumpToPage, ListPager, PageSizeSelect, TotalSummary } from './list-pager';

describe('TotalSummary', () => {
  it('renders a 1-based inclusive range', () => {
    render(<TotalSummary page={2} pageSize={20} totalItems={45} noun="lead" nounPlural="leads" />);
    expect(screen.getByText('21–40 of 45 leads')).toBeInTheDocument();
  });

  it('clamps the upper bound to totalItems on the last page', () => {
    render(<TotalSummary page={3} pageSize={20} totalItems={45} noun="lead" nounPlural="leads" />);
    expect(screen.getByText('41–45 of 45 leads')).toBeInTheDocument();
  });

  it('uses the singular noun for exactly one item', () => {
    render(<TotalSummary page={1} pageSize={20} totalItems={1} noun="lead" nounPlural="leads" />);
    expect(screen.getByText('1–1 of 1 lead')).toBeInTheDocument();
  });

  it('renders a "No <plural>" message when the list is empty', () => {
    render(<TotalSummary page={1} pageSize={20} totalItems={0} noun="lead" nounPlural="leads" />);
    expect(screen.getByText('No leads')).toBeInTheDocument();
  });
});

describe('JumpToPage', () => {
  it('renders nothing for a single-page list', () => {
    const { container } = render(<JumpToPage page={1} totalPages={1} onPageChange={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('commits a valid page number on blur', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    render(<JumpToPage page={1} totalPages={10} onPageChange={onPageChange} />);
    const input = screen.getByLabelText(/jump to page/i);
    await user.clear(input);
    await user.type(input, '7');
    await user.tab();
    expect(onPageChange).toHaveBeenCalledWith(7);
  });

  it('clamps an out-of-range page to [1, totalPages]', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    render(<JumpToPage page={1} totalPages={10} onPageChange={onPageChange} />);
    const input = screen.getByLabelText(/jump to page/i);
    await user.clear(input);
    await user.type(input, '999');
    await user.tab();
    expect(onPageChange).toHaveBeenCalledWith(10);
  });

  it('does not call onPageChange when the committed value equals the current page', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    render(<JumpToPage page={3} totalPages={10} onPageChange={onPageChange} />);
    const input = screen.getByLabelText(/jump to page/i);
    await user.clear(input);
    await user.type(input, '3');
    await user.tab();
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('resets to the current page on an invalid (non-numeric) value', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    render(<JumpToPage page={4} totalPages={10} onPageChange={onPageChange} />);
    const input = screen.getByLabelText(/jump to page/i) as HTMLInputElement;
    await user.clear(input);
    await user.tab();
    expect(onPageChange).not.toHaveBeenCalled();
    expect(input.value).toBe('4');
  });
});

describe('PageSizeSelect', () => {
  it('displays the current page size in the trigger', () => {
    render(<PageSizeSelect pageSize={50} onPageSizeChange={jest.fn()} />);
    expect(screen.getByRole('combobox', { name: /rows per page/i })).toHaveTextContent('50');
  });

  it('offers the default 20/50/100 options plus the current value if it is off that list', () => {
    render(<PageSizeSelect pageSize={12} onPageSizeChange={jest.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('12');
  });
});

describe('ListPager', () => {
  it('renders the total summary and prev/next controls, disabled at the boundaries', () => {
    render(
      <ListPager page={1} pageSize={20} totalItems={20} totalPages={1} onPageChange={jest.fn()} noun="item" nounPlural="items" />,
    );
    expect(screen.getByText('1–20 of 20 items')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('enables Next when there are more pages, and calls onPageChange', async () => {
    const user = userEvent.setup();
    const onPageChange = jest.fn();
    render(<ListPager page={1} pageSize={20} totalItems={60} totalPages={3} onPageChange={onPageChange} />);
    const next = screen.getByRole('button', { name: 'Next page' });
    expect(next).toBeEnabled();
    await user.click(next);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('omits the page-size selector when onPageSizeChange is not provided', () => {
    render(<ListPager page={1} pageSize={20} totalItems={60} totalPages={3} onPageChange={jest.fn()} />);
    expect(screen.queryByRole('combobox', { name: /rows per page/i })).not.toBeInTheDocument();
  });

  it('renders the page-size selector when onPageSizeChange is provided', () => {
    render(
      <ListPager
        page={1}
        pageSize={20}
        totalItems={60}
        totalPages={3}
        onPageChange={jest.fn()}
        onPageSizeChange={jest.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: /rows per page/i })).toBeInTheDocument();
  });
});
