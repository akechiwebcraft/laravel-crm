import { render, screen } from '@testing-library/react';
import { TaskList } from './task-list';
import type { Task } from '@rocketcrm/sdk';

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Fix the login bug',
    status: 'todo',
    ...overrides,
  };
}

describe('TaskList', () => {
  it('renders a row per task with its title and key', () => {
    render(<TaskList tasks={[task({ key: 'ENG-12' })]} />);
    expect(screen.getByText('Fix the login bug')).toBeInTheDocument();
    expect(screen.getByText('ENG-12')).toBeInTheDocument();
  });

  it('omits the key line when the task has none', () => {
    render(<TaskList tasks={[task({ key: undefined })]} />);
    expect(screen.queryByText(/ENG-/)).not.toBeInTheDocument();
  });

  it('shows story points only when present (0 is a valid, real value)', () => {
    render(<TaskList tasks={[task({ storyPoints: 0 })]} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('renders no checkboxes or selection affordance — read-only, unlike the source', () => {
    render(<TaskList tasks={[task()]} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('renders nothing (an empty list) for zero tasks', () => {
    const { container } = render(<TaskList tasks={[]} />);
    expect(container.querySelector('li')).not.toBeInTheDocument();
  });
});
