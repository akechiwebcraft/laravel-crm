import { render, screen } from '@testing-library/react';
import { LeadCard } from './lead-card';
import type { Lead } from '@rocketcrm/sdk';

function lead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'l1',
    name: 'Ada Lovelace',
    status: 'new',
    ...overrides,
  };
}

describe('LeadCard', () => {
  it('links the lead name to /portal/leads/:id (not the source\'s bare /leads/:id)', () => {
    render(<LeadCard lead={lead()} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/portal/leads/l1');
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('shows the company row only when present', () => {
    const { rerender } = render(<LeadCard lead={lead({ company: 'Acme Corp' })} />);
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();

    rerender(<LeadCard lead={lead({ company: undefined })} />);
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('shows score only when present', () => {
    render(<LeadCard lead={lead({ score: 82 })} />);
    expect(screen.getByText('Score 82')).toBeInTheDocument();
  });

  it('formats the estimated value with currency', () => {
    render(<LeadCard lead={lead({ value: 45000, currency: 'USD' })} />);
    expect(screen.getByText('$45,000')).toBeInTheDocument();
  });

  it('shows the source line only when present', () => {
    render(<LeadCard lead={lead({ source: 'referral' })} />);
    expect(screen.getByText('via Referral')).toBeInTheDocument();
  });
});
