import { render, screen } from '@testing-library/react';
import { RbacGuard } from './rbac-guard';
import { SessionProvider } from '@/components/providers/session-provider';
import type { SessionUser } from '@/lib/types';

function renderWithSession(user: Partial<SessionUser>, children: React.ReactNode) {
  const sessionUser: SessionUser = {
    userId: 'u1',
    tenantId: 't1',
    email: 'a@b.com',
    branches: ['portal'],
    roles: [],
    permissions: [],
    ...user,
  };
  return render(<SessionProvider user={sessionUser}>{children}</SessionProvider>);
}

describe('RbacGuard', () => {
  it('renders children when the user holds the required permission', () => {
    renderWithSession(
      { permissions: ['crm.lead.create'] },
      <RbacGuard permission="crm.lead.create">
        <button>New lead</button>
      </RbacGuard>,
    );
    expect(screen.getByRole('button', { name: 'New lead' })).toBeInTheDocument();
  });

  it('renders the fallback (default: nothing) when the permission is missing', () => {
    renderWithSession(
      { permissions: [] },
      <RbacGuard permission="crm.lead.create">
        <button>New lead</button>
      </RbacGuard>,
    );
    expect(screen.queryByRole('button', { name: 'New lead' })).not.toBeInTheDocument();
  });

  it('renders a custom fallback when access is denied', () => {
    renderWithSession(
      { permissions: [] },
      <RbacGuard permission="crm.lead.create" fallback={<p>Not allowed</p>}>
        <button>New lead</button>
      </RbacGuard>,
    );
    expect(screen.getByText('Not allowed')).toBeInTheDocument();
  });

  it('matches a wildcard grant (e.g. the owner role\'s "*")', () => {
    renderWithSession(
      { permissions: ['*'] },
      <RbacGuard permission="anything.at.all">
        <span>visible</span>
      </RbacGuard>,
    );
    expect(screen.getByText('visible')).toBeInTheDocument();
  });

  it('allOf requires every listed permission', () => {
    renderWithSession(
      { permissions: ['crm.lead.read'] },
      <RbacGuard allOf={['crm.lead.read', 'crm.lead.delete']}>
        <span>bulk delete</span>
      </RbacGuard>,
    );
    expect(screen.queryByText('bulk delete')).not.toBeInTheDocument();
  });

  it('anyOf requires at least one listed permission', () => {
    renderWithSession(
      { permissions: ['sales.export'] },
      <RbacGuard anyOf={['timesheet.export', 'sales.export']}>
        <span>export</span>
      </RbacGuard>,
    );
    expect(screen.getByText('export')).toBeInTheDocument();
  });

  it('roles requires the user to hold at least one of the listed roles', () => {
    renderWithSession(
      { roles: ['sales-manager'] },
      <RbacGuard roles={['admin', 'sales-manager']}>
        <span>manager tools</span>
      </RbacGuard>,
    );
    expect(screen.getByText('manager tools')).toBeInTheDocument();
  });

  it('renders children with no constraints given (an always-visible passthrough)', () => {
    renderWithSession({}, <RbacGuard>{<span>always here</span>}</RbacGuard>);
    expect(screen.getByText('always here')).toBeInTheDocument();
  });
});
