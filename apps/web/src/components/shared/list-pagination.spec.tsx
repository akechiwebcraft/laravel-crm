import { render, screen, fireEvent } from '@testing-library/react';
import { ListPagination } from './list-pagination';

const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/projects',
  useSearchParams: () => currentParams,
}));

describe('ListPagination', () => {
  beforeEach(() => {
    replace.mockReset();
    currentParams = new URLSearchParams();
  });

  it('renders the total summary for the given page/pageSize/totalItems', () => {
    render(<ListPagination page={1} totalPages={3} totalItems={25} pageSize={12} noun="project" nounPlural="projects" />);
    expect(screen.getByText('1–12 of 25 projects')).toBeInTheDocument();
  });

  it('advances to the next page via router.replace, without scroll', () => {
    render(<ListPagination page={1} totalPages={3} totalItems={25} pageSize={12} />);
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(replace).toHaveBeenCalledWith('/portal/projects?page=2', { scroll: false });
  });

  it('omits the page param entirely when returning to page 1', () => {
    currentParams = new URLSearchParams('page=2');
    render(<ListPagination page={2} totalPages={3} totalItems={25} pageSize={12} />);
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(replace).toHaveBeenCalledWith('/portal/projects?', { scroll: false });
  });
});
