import { render, screen } from '@testing-library/react';
import { TaskStatusBadge, TaskPriority, TaskTypeIcon } from './task-badges';

describe('TaskStatusBadge', () => {
  it('title-cases a snake_case status', () => {
    render(<TaskStatusBadge status="in_review" />);
    expect(screen.getByText('In review')).toBeInTheDocument();
  });

  it('falls back to a secondary-styled badge for an unrecognized status', () => {
    render(<TaskStatusBadge status="weird_status" />);
    expect(screen.getByText('Weird status')).toBeInTheDocument();
  });
});

describe('TaskPriority', () => {
  it('renders nothing when no priority is given', () => {
    const { container } = render(<TaskPriority />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the priority label when withLabel is set', () => {
    render(<TaskPriority priority="high" withLabel />);
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('titles the icon-only form with the priority for a11y', () => {
    render(<TaskPriority priority="urgent" />);
    expect(screen.getByTitle('Urgent priority')).toBeInTheDocument();
  });

  // Regression for the fixed bug documented in task-badges.tsx: `urgent` is
  // task-service's real highest priority value and must resolve to its own
  // entry, not silently fall through to the `medium` default.
  it('recognizes "urgent" as its own priority, not the medium fallback', () => {
    render(<TaskPriority priority="urgent" withLabel />);
    expect(screen.getByText('Urgent')).toBeInTheDocument();
    expect(screen.queryByText('Medium')).not.toBeInTheDocument();
  });

  it('falls back to medium styling only for a genuinely unrecognized value', () => {
    render(<TaskPriority priority="not-a-real-priority" withLabel />);
    expect(screen.getByText('Medium')).toBeInTheDocument();
  });
});

describe('TaskTypeIcon', () => {
  it('renders an icon for a known type without throwing', () => {
    const { container } = render(<TaskTypeIcon type="bug" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('falls back to the task icon for an unknown/missing type', () => {
    const { container } = render(<TaskTypeIcon />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });
});
