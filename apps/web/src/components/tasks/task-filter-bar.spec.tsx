import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TaskFilterBar } from './task-filter-bar';
import { readTaskFilters, type TaskFilterState } from './task-filters';

const replace = jest.fn();
let searchParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: (...args: unknown[]) => replace(...args) }),
  usePathname: () => '/portal/tasks',
  useSearchParams: () => searchParams,
}));

function emptyFilters(overrides: Partial<TaskFilterState> = {}): TaskFilterState {
  return {
    q: '',
    assignee: 'all',
    priority: 'all',
    labels: '',
    flags: { overdue: false, blocked: false, watching: false, subtasks: false, archived: false },
    ...overrides,
  };
}

describe('readTaskFilters', () => {
  it('defaults every field when nothing is present in the URL', () => {
    expect(readTaskFilters(() => undefined)).toEqual(emptyFilters());
  });

  it('reads q/assignee/priority/labels and each boolean flag', () => {
    const params = new URLSearchParams({
      q: 'bug',
      assignee: 'me',
      priority: 'high',
      labels: 'frontend,urgent',
      overdue: '1',
      archived: '1',
    });
    const result = readTaskFilters((key) => params.get(key) ?? undefined);
    expect(result).toEqual(
      emptyFilters({
        q: 'bug',
        assignee: 'me',
        priority: 'high',
        labels: 'frontend,urgent',
        flags: { overdue: true, blocked: false, watching: false, subtasks: false, archived: true },
      }),
    );
  });
});

describe('TaskFilterBar', () => {
  beforeEach(() => {
    replace.mockReset();
    searchParams = new URLSearchParams();
  });

  it('shows no filter chips / clear-all when nothing is active', () => {
    render(<TaskFilterBar filters={emptyFilters()} />);
    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
  });

  it('shows a chip per active filter, including a flag, and clears just that one', async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams({ priority: 'high', overdue: '1' });
    render(
      <TaskFilterBar
        filters={emptyFilters({ priority: 'high', flags: { ...emptyFilters().flags, overdue: true } })}
      />,
    );

    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('Overdue only')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove filter High' }));
    expect(replace).toHaveBeenCalledWith('/portal/tasks?overdue=1', { scroll: false });
  });

  it('"Clear all" removes every filter param at once (and the page param, like every other mutation)', async () => {
    const user = userEvent.setup();
    searchParams = new URLSearchParams({ q: 'bug', priority: 'high', page: '2' });
    render(<TaskFilterBar filters={emptyFilters({ q: 'bug', priority: 'high' })} />);

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(replace).toHaveBeenCalledWith('/portal/tasks', { scroll: false });
  });

  it('debounces search input into a `q` param update', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup({ delay: null });
    render(<TaskFilterBar filters={emptyFilters()} />);

    await user.type(screen.getByLabelText('Search tasks'), 'bug');
    expect(replace).not.toHaveBeenCalled();

    jest.advanceTimersByTime(350);
    expect(replace).toHaveBeenCalledWith('/portal/tasks?q=bug', { scroll: false });
    jest.useRealTimers();
  });
});
