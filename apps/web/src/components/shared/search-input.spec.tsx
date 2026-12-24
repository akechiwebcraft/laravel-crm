import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SearchInput } from './search-input';

const replace = jest.fn();
let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/projects',
  useSearchParams: () => currentParams,
}));

describe('SearchInput', () => {
  beforeEach(() => {
    replace.mockReset();
    currentParams = new URLSearchParams();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('debounces typing and writes the search param, resetting page', async () => {
    currentParams = new URLSearchParams('page=3');
    render(<SearchInput />);

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'acme' } });
    expect(replace).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/projects?q=acme'));
  });

  it('removes the param entirely when cleared', async () => {
    currentParams = new URLSearchParams('q=acme');
    render(<SearchInput />);

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '' } });
    jest.advanceTimersByTime(300);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/portal/projects?'));
  });

  it('supports a custom param name and placeholder', () => {
    render(<SearchInput param="query" placeholder="Find a project" />);
    expect(screen.getByLabelText('Find a project')).toBeInTheDocument();
  });
});
