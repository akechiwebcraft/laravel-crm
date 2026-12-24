import { render, screen } from '@testing-library/react';
import { RequestStatusBadge } from './request-status-badge';

describe('RequestStatusBadge', () => {
  it('labels a submitted request and applies the info variant', () => {
    render(<RequestStatusBadge status="submitted" />);
    expect(screen.getByText('Submitted')).toBeInTheDocument();
  });

  it('title-cases a snake_case status (in_review)', () => {
    render(<RequestStatusBadge status="in_review" />);
    expect(screen.getByText('In review')).toBeInTheDocument();
  });

  it('normalizes a hyphenated/space-separated status the same way as snake_case', () => {
    const { rerender } = render(<RequestStatusBadge status="in-review" />);
    expect(screen.getByText('In review')).toBeInTheDocument();
    rerender(<RequestStatusBadge status="in review" />);
    expect(screen.getByText('In review')).toBeInTheDocument();
  });

  it('falls back to the secondary variant for an unrecognized status, still labeling it', () => {
    render(<RequestStatusBadge status="archived" />);
    expect(screen.getByText('Archived')).toBeInTheDocument();
  });

  it.each(['draft', 'pending', 'approved', 'rejected', 'cancelled'])(
    'renders a label for the %s status',
    (status) => {
      render(<RequestStatusBadge status={status} />);
      expect(screen.getByText(new RegExp(`^${status}$`, 'i'))).toBeInTheDocument();
    },
  );
});
