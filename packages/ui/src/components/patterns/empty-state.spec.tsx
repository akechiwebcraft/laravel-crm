import * as React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('renders the title with role="status" for assistive tech', () => {
    render(<EmptyState title="No leads yet" />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('No leads yet');
  });

  it('renders an optional description', () => {
    render(<EmptyState title="No leads yet" description="Create your first lead to get started." />);
    expect(screen.getByText('Create your first lead to get started.')).toBeInTheDocument();
  });

  it('omits the description block when none is given', () => {
    render(<EmptyState title="No leads yet" />);
    expect(screen.queryByText(/get started/i)).not.toBeInTheDocument();
  });

  it('renders the icon only when one is provided, hidden from assistive tech', () => {
    const { container, rerender } = render(<EmptyState title="No leads yet" />);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeInTheDocument();

    rerender(<EmptyState title="No leads yet" icon={<svg data-testid="icon" />} />);
    expect(screen.getByTestId('icon')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('renders an action and it is interactive (the blueprint\'s "always give empty states a CTA" rule)', async () => {
    const user = userEvent.setup();
    const onClick = jest.fn();
    render(
      <EmptyState
        title="No leads yet"
        action={<button onClick={onClick}>Create lead</button>}
      />,
    );
    const action = screen.getByRole('button', { name: 'Create lead' });
    await user.click(action);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('omits the action wrapper when no action is given', () => {
    render(<EmptyState title="No leads yet" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('applies a custom className alongside the size variant classes', () => {
    render(<EmptyState title="No leads yet" className="custom-empty-state" />);
    expect(screen.getByRole('status')).toHaveClass('custom-empty-state');
  });
});
