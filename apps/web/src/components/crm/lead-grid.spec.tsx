import { render, screen } from '@testing-library/react';
import { LeadGrid } from './lead-grid';
import type { Lead } from '@rocketcrm/sdk';

describe('LeadGrid', () => {
  it('renders one card per lead', () => {
    render(
      <LeadGrid
        leads={[
          { id: 'l1', name: 'Ada Lovelace', status: 'new' },
          { id: 'l2', name: 'Grace Hopper', status: 'qualified' },
        ] as Lead[]}
      />,
    );
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
  });

  it('renders nothing for zero leads', () => {
    const { container } = render(<LeadGrid leads={[]} />);
    expect(container.querySelectorAll('a').length).toBe(0);
  });
});
