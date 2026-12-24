/**
 * Updated for the direct-DB cutover. The widget used to take a raw gateway
 * path plus an untyped `map()` and these cases drove that mapper through
 * `loadList`; the mapping now lives in `loadRecentProjects`, so the widget's
 * own tests cover what it is still responsible for — rendering the rows and
 * its static action link.
 *
 * The old "falls back to /portal/projects when a row has no id" case is gone
 * with the thing it guarded: rows come from `prisma.project.findMany` now, and
 * a project row always has a primary key. Keeping it would have meant
 * asserting a branch that can no longer be reached.
 */
import { render, screen } from '@testing-library/react';
import { RecentProjects } from './recent-projects';

const loadRecentProjects = jest.fn();
jest.mock('@/lib/dashboard-data', () => ({
  loadRecentProjects: (...args: unknown[]) => loadRecentProjects(...args),
}));

describe('RecentProjects', () => {
  beforeEach(() => {
    loadRecentProjects.mockReset();
  });

  it('renders the empty state when there are no recent projects', async () => {
    loadRecentProjects.mockResolvedValue([]);

    render(await RecentProjects());

    expect(screen.getByText('No recent projects')).toBeInTheDocument();
  });

  it('links each row to /portal/project/:id — not the bare /project/:id the source app uses', async () => {
    loadRecentProjects.mockResolvedValue([
      { id: 'p1', title: 'Website Revamp', subtitle: 'Acme', meta: 'ACTIVE', href: '/portal/project/p1' },
    ]);

    render(await RecentProjects());

    expect(screen.getByRole('link', { name: /Website Revamp/ })).toHaveAttribute(
      'href',
      '/portal/project/p1',
    );
  });

  it('the "All projects" action always points at /portal/projects', async () => {
    loadRecentProjects.mockResolvedValue([]);

    render(await RecentProjects());

    expect(screen.getByRole('link', { name: 'All projects' })).toHaveAttribute(
      'href',
      '/portal/projects',
    );
  });

  it('asks for six rows', async () => {
    loadRecentProjects.mockResolvedValue([]);

    await RecentProjects();

    expect(loadRecentProjects).toHaveBeenCalledWith(6);
  });
});
