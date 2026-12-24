import { render, screen } from '@testing-library/react';
import { CrmStatusBadge } from './crm-status-badge';

describe('CrmStatusBadge', () => {
  it('renders nothing for an undefined status', () => {
    const { container } = render(<CrmStatusBadge status={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders a title-cased label for a known lead status', () => {
    render(<CrmStatusBadge status="unqualified" />);
    expect(screen.getByText('Unqualified')).toBeInTheDocument();
  });

  it('falls back to a neutral variant for an unknown status rather than throwing', () => {
    render(<CrmStatusBadge status="some_future_status" />);
    expect(screen.getByText('Some future status')).toBeInTheDocument();
  });
});
