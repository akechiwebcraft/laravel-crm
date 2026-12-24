import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CrmToolbar } from './crm-toolbar';
import { LEAD_STATUSES, withAll } from '@/lib/crm-utils';

const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/leads',
  useSearchParams: () => currentParams,
}));

describe('CrmToolbar', () => {
  beforeEach(() => {
    replace.mockReset();
    currentParams = new URLSearchParams();
  });

  it('debounces the search box and writes ?q=, resetting page', async () => {
    jest.useFakeTimers();
    currentParams = new URLSearchParams('page=3');
    render(<CrmToolbar search="" searchPlaceholder="Search leads…" />);

    fireEvent.change(screen.getByLabelText('Search leads…'), { target: { value: 'acme' } });
    expect(replace).not.toHaveBeenCalled();

    jest.advanceTimersByTime(350);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/leads?q=acme', { scroll: false }));
    jest.useRealTimers();
  });

  it('applies a status filter selection to the URL, resetting page', async () => {
    render(
      <CrmToolbar
        search=""
        filters={[
          { param: 'status', label: 'Status', value: 'all', options: withAll(LEAD_STATUSES, 'All statuses') },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by status' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Qualified' }));

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/portal/leads?status=qualified', { scroll: false }),
    );
  });

  it('omits the "all" sentinel from the URL entirely', async () => {
    currentParams = new URLSearchParams('status=qualified');
    render(
      <CrmToolbar
        search=""
        filters={[
          { param: 'status', label: 'Status', value: 'qualified', options: withAll(LEAD_STATUSES, 'All statuses') },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by status' }));
    fireEvent.click(await screen.findByRole('option', { name: 'All statuses' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/leads?', { scroll: false }));
  });

  it('writes the chosen sort option to the URL', async () => {
    render(
      <CrmToolbar
        search=""
        sort="-createdAt"
        sortOptions={[
          { value: '-createdAt', label: 'Newest' },
          { value: 'name', label: 'Name (A–Z)' },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Sort' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Name (A–Z)' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/leads?sort=name', { scroll: false }));
  });

  it('toggles the table/grid view without resetting the page', async () => {
    render(<CrmToolbar search="" view="table" />);

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/leads?view=grid', { scroll: false }));
  });

  it('marks the active view button with aria-pressed', () => {
    render(<CrmToolbar search="" view="table" />);
    expect(screen.getByRole('button', { name: 'Table view' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders no density toggle — dropped along with lib/preferences.ts, see this file\'s own comment', () => {
    render(<CrmToolbar search="" view="table" />);
    expect(screen.queryByRole('button', { name: /density/i })).not.toBeInTheDocument();
  });

  it('omits filters/sort/view entirely when not given (used by future Contacts/Companies passes too)', () => {
    render(<CrmToolbar search="" />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'View' })).not.toBeInTheDocument();
  });
});
