import { render, screen } from '@testing-library/react';
import { ProjectsToolbarRow } from './projects-toolbar-row';

const replace = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/portal/projects',
  useSearchParams: () => new URLSearchParams(),
}));

describe('ProjectsToolbarRow', () => {
  it('shows the total count and the three segments, with Current active', () => {
    render(
      <ProjectsToolbarRow
        totalItems={7}
        page={1}
        totalPages={1}
        pageSize={12}
        basePath="/portal/projects"
        segment="current"
      />,
    );

    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent('Total Projects');
    expect(heading).toHaveTextContent('(7)');

    const current = screen.getByRole('link', { name: 'Current' });
    expect(current).toHaveAttribute('href', '/portal/projects');
    expect(current).toHaveAttribute('aria-current', 'page');

    const pending = screen.getByRole('link', { name: 'Pending for Closure' });
    expect(pending).toHaveAttribute('href', '/portal/projects?segment=pending');
    expect(pending).not.toHaveAttribute('aria-current');
  });

  it('marks the Past segment active and links Current back to the bare basePath', () => {
    render(
      <ProjectsToolbarRow
        totalItems={2}
        page={1}
        totalPages={1}
        pageSize={12}
        basePath="/portal/projects"
        segment="past"
      />,
    );
    expect(screen.getByRole('link', { name: 'Past' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Current' })).toHaveAttribute('href', '/portal/projects');
  });
});
