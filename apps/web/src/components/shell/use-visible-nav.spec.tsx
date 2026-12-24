import { render, screen } from '@testing-library/react';
import { useVisibleNav } from './use-visible-nav';
import { SessionProvider } from '@/components/providers/session-provider';
import type { SessionUser } from '@/lib/types';

function baseUser(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    userId: 'u1',
    tenantId: 't1',
    email: 'a@b.com',
    branches: ['portal'],
    roles: [],
    permissions: [],
    ...overrides,
  };
}

function NavList() {
  const sections = useVisibleNav();
  return (
    <ul>
      {sections.flatMap((s) => s.items).map((item) => (
        <li key={item.key}>{item.label}</li>
      ))}
    </ul>
  );
}

describe('useVisibleNav', () => {
  it('shows the (permission-less) Dashboard item to any authenticated user', () => {
    render(
      <SessionProvider user={baseUser()}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });

  it('shows the same item to a user holding no permissions at all', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    // Dashboard/Notifications/Notes declare no `permission`, so all three
    // must survive filterVisibleNavSections regardless of the held
    // permission set — this is the guard against one of them silently
    // gaining a permission requirement nothing grants by default. (Projects/
    // Timesheets/Tasks/Project Requests/Calendar are deliberately excluded
    // from this assertion — see the dedicated permission-gating tests below;
    // they're the items that are supposed to disappear here.)
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('Sticky Notes')).toBeInTheDocument();
    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
    expect(screen.queryByText('My Timesheets')).not.toBeInTheDocument();
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument();
    expect(screen.queryByText('Project Requests')).not.toBeInTheDocument();
    expect(screen.queryByText('Timesheets Calendar')).not.toBeInTheDocument();
  });

  it('shows Notifications and Notes — both real, permission-less /portal pages', () => {
    render(
      <SessionProvider user={baseUser()}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Notifications')).toBeInTheDocument();
    expect(screen.getByText('Sticky Notes')).toBeInTheDocument();
  });

  it('hides Projects from a user without project.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
  });

  it('shows Projects to a user holding project.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['project.read'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Projects')).toBeInTheDocument();
  });

  it('shows Projects to a user holding the project.* wildcard', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['project.*'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Projects')).toBeInTheDocument();
  });

  it('hides Timesheets from a user without timesheet.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('My Timesheets')).not.toBeInTheDocument();
  });

  it('shows Timesheets to a user holding timesheet.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['timesheet.read'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('My Timesheets')).toBeInTheDocument();
  });

  it('shows Timesheets to a user holding the timesheet.* wildcard', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['timesheet.*'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('My Timesheets')).toBeInTheDocument();
  });

  it('hides the Timesheets Calendar from a user without timesheet.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('Timesheets Calendar')).not.toBeInTheDocument();
  });

  it('shows the Timesheets Calendar to a user holding timesheet.read (the same key as Timesheets)', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['timesheet.read'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Timesheets Calendar')).toBeInTheDocument();
  });

  it('shows the Timesheets Calendar to a user holding the timesheet.* wildcard', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['timesheet.*'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Timesheets Calendar')).toBeInTheDocument();
  });

  it('hides Tasks from a user without task.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('Tasks')).not.toBeInTheDocument();
  });

  it('shows Tasks to a user holding task.read', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['task.read'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Tasks')).toBeInTheDocument();
  });

  it('shows Tasks to a user holding the task.* wildcard', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['task.*'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Tasks')).toBeInTheDocument();
  });

  it('hides Project Requests from a user without project.request', () => {
    render(
      <SessionProvider user={baseUser({ permissions: [] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('Project Requests')).not.toBeInTheDocument();
  });

  it('hides Project Requests from a user holding only project.read (a different key)', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['project.read'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.queryByText('Project Requests')).not.toBeInTheDocument();
  });

  it('shows Project Requests to a user holding project.request', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['project.request'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Project Requests')).toBeInTheDocument();
  });

  it('shows Project Requests to a user holding the project.* wildcard', () => {
    render(
      <SessionProvider user={baseUser({ permissions: ['project.*'] })}>
        <NavList />
      </SessionProvider>,
    );
    expect(screen.getByText('Project Requests')).toBeInTheDocument();
  });
});
