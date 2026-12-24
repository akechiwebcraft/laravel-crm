import { render, screen } from '@testing-library/react';
import { ProjectsRail } from './projects-rail';

const projects = [
  { id: 'p1', name: 'Alpha' },
  { id: 'p2', name: 'Beta' },
];

describe('ProjectsRail', () => {
  it('shows an empty state when there are no projects', () => {
    render(<ProjectsRail projects={[]} basePath="/portal/timesheets" />);
    expect(screen.getByText('No projects yet.')).toBeInTheDocument();
  });

  it('renders one link per project, building the href from basePath + param', () => {
    render(<ProjectsRail projects={projects} activeId="p1" basePath="/portal/timesheets" />);
    const alpha = screen.getByRole('link', { name: 'Alpha' });
    const beta = screen.getByRole('link', { name: 'Beta' });
    expect(alpha).toHaveAttribute('href', '/portal/timesheets?project=p1');
    expect(beta).toHaveAttribute('href', '/portal/timesheets?project=p2');
  });

  it('marks the active project with aria-current', () => {
    render(<ProjectsRail projects={projects} activeId="p2" basePath="/portal/timesheets" />);
    expect(screen.getByRole('link', { name: 'Alpha' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Beta' })).toHaveAttribute('aria-current', 'true');
  });

  it('preserves otherParams (e.g. the active tab) in the generated href', () => {
    render(
      <ProjectsRail
        projects={projects}
        activeId="p1"
        basePath="/portal/timesheets"
        otherParams={{ status: 'submitted' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Alpha' })).toHaveAttribute(
      'href',
      '/portal/timesheets?status=submitted&project=p1',
    );
  });
});
