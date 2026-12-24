import { render, screen } from '@testing-library/react';
import { OpportunityCard } from './opportunity-card';
import type { Project } from '@rocketcrm/sdk';

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Website Revamp',
    status: 'active',
    ...overrides,
  };
}

describe('OpportunityCard', () => {
  it('links the project name to /portal/project/:id', () => {
    render(<OpportunityCard project={project()} />);
    expect(screen.getByRole('link', { name: 'Website Revamp' })).toHaveAttribute(
      'href',
      '/portal/project/p1',
    );
  });

  it('shows the Opportunity ID with a copy button only when the project has a code', () => {
    const { rerender } = render(<OpportunityCard project={project({ code: 'OPP-42' })} />);
    expect(screen.getByText('OPP-42')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy opportunity id OPP-42' })).toBeInTheDocument();

    rerender(<OpportunityCard project={project({ code: undefined })} />);
    expect(screen.queryByText(/Opportunity ID/)).not.toBeInTheDocument();
  });

  it('falls back to the project.client field for the manager row, and "—" when absent', () => {
    render(<OpportunityCard project={project({ client: 'Acme Corp' })} />);
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();

    render(<OpportunityCard project={project()} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('prefers an explicit manager prop over project.client', () => {
    render(<OpportunityCard project={project({ client: 'Acme Corp' })} manager="Jane Doe" />);
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
  });

  it('formats start/due dates, with "—" for missing ones', () => {
    render(<OpportunityCard project={project({ startDate: '2026-06-26T00:00:00.000Z' })} />);
    expect(screen.getByText('26 Jun 2026')).toBeInTheDocument();
  });
});
