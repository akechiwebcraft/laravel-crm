import { render, screen } from '@testing-library/react';
import { RequestCard } from './request-card';
import type { ProjectRequest } from '@rocketcrm/sdk';

function request(overrides: Partial<ProjectRequest> = {}): ProjectRequest {
  return {
    id: 'r1',
    title: 'New Intranet Portal',
    status: 'submitted',
    createdAt: '2026-06-26T00:00:00.000Z',
    ...overrides,
  };
}

describe('RequestCard', () => {
  it('links the whole card to /portal/project-requests/:id', () => {
    render(<RequestCard request={request()} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/portal/project-requests/r1');
  });

  it('shows the title and status badge', () => {
    render(<RequestCard request={request({ status: 'approved' })} />);
    expect(screen.getByText('New Intranet Portal')).toBeInTheDocument();
    expect(screen.getByText('Approved')).toBeInTheDocument();
  });

  it('shows "Requested by" only when requestedBy is present', () => {
    const { rerender } = render(<RequestCard request={request({ requestedBy: 'Priya Shah' })} />);
    expect(screen.getByText('Requested by Priya Shah')).toBeInTheDocument();

    rerender(<RequestCard request={request({ requestedBy: undefined })} />);
    expect(screen.queryByText(/Requested by/)).not.toBeInTheDocument();
  });

  it('shows the department only when present', () => {
    const { rerender } = render(<RequestCard request={request({ department: 'Engineering' })} />);
    expect(screen.getByText('Engineering')).toBeInTheDocument();

    rerender(<RequestCard request={request({ department: undefined })} />);
    expect(screen.queryByText('Engineering')).not.toBeInTheDocument();
  });

  it('formats the created date', () => {
    render(<RequestCard request={request()} />);
    expect(screen.getByText('26 Jun 2026')).toBeInTheDocument();
  });

  it('shows a formatted budget only when it is a number', () => {
    const { rerender } = render(<RequestCard request={request({ budget: 45000, currency: 'USD' })} />);
    expect(screen.getByText('$45,000')).toBeInTheDocument();

    rerender(<RequestCard request={request({ budget: undefined })} />);
    expect(screen.queryByText(/^\$/)).not.toBeInTheDocument();
  });

  it('truncates the description to two lines but still renders it when present', () => {
    render(<RequestCard request={request({ description: 'A short description.' })} />);
    expect(screen.getByText('A short description.')).toBeInTheDocument();
  });
});
