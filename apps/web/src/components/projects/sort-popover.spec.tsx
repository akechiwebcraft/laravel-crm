import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SortPopover } from './sort-popover';

const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/projects',
  useSearchParams: () => currentParams,
}));

describe('SortPopover', () => {
  beforeEach(() => {
    replace.mockReset();
    currentParams = new URLSearchParams();
  });

  it('writes the chosen sort key to the URL and resets page', async () => {
    render(<SortPopover />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort projects' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Name A–Z' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/projects?sort=name'));
  });

  it('removes the sort param entirely when the default is re-chosen', async () => {
    currentParams = new URLSearchParams('sort=name');
    render(<SortPopover />);
    fireEvent.click(screen.getByRole('button', { name: 'Sort projects' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Recently updated' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/projects?'));
  });
});
