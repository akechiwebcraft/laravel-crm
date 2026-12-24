import { render, screen } from '@testing-library/react';
import { BacklogView } from './backlog-view';
import type { Sprint, Task } from '@rocketcrm/sdk';

function sprint(overrides: Partial<Sprint> = {}): Sprint {
  return { id: 's1', name: 'Sprint 4', status: 'active', ...overrides };
}

function task(overrides: Partial<Task> = {}): Task {
  return { id: 't1', title: 'Fix the login bug', status: 'todo', ...overrides };
}

describe('BacklogView', () => {
  it('shows an active/planned sprint as a summary card', () => {
    render(<BacklogView sprints={[sprint()]} tasks={[]} hasFilters={false} />);
    expect(screen.getByText('Sprint 4')).toBeInTheDocument();
  });

  it('excludes completed sprints from the summary', () => {
    render(<BacklogView sprints={[sprint({ status: 'completed', name: 'Sprint 3' })]} tasks={[]} hasFilters={false} />);
    expect(screen.queryByText('Sprint 3')).not.toBeInTheDocument();
  });

  it('shows "Backlog is empty" (not the filtered message) with no active filters', () => {
    render(<BacklogView sprints={[]} tasks={[]} hasFilters={false} />);
    expect(screen.getByText('Backlog is empty')).toBeInTheDocument();
  });

  it('shows the filtered empty message when a filter is active', () => {
    render(<BacklogView sprints={[]} tasks={[]} hasFilters />);
    expect(screen.getByText('No tasks match these filters')).toBeInTheDocument();
  });

  it('renders the task list when tasks are present', () => {
    render(<BacklogView sprints={[]} tasks={[task()]} hasFilters={false} />);
    expect(screen.getByText('Fix the login bug')).toBeInTheDocument();
  });
});
