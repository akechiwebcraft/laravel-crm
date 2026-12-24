import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SessionProvider, useSession } from './session-provider';
import type { SessionUser } from '@/lib/types';

const post = jest.fn().mockResolvedValue({ success: true, data: { loggedOut: true } });
jest.mock('@/lib/api-client', () => ({
  api: { post: (...args: unknown[]) => post(...args) },
  BASE_PATH: '/akechi-crm',
}));

const user: SessionUser = {
  userId: 'u1',
  tenantId: 't1',
  email: 'ada@example.com',
  firstName: 'Ada',
  branches: ['portal'],
  roles: ['member'],
  permissions: ['crm.lead.read'],
};

function Consumer() {
  const { user, logout } = useSession();
  return (
    <div>
      <span>{user.email}</span>
      <button onClick={() => void logout()}>Sign out</button>
    </div>
  );
}

describe('SessionProvider / useSession', () => {
  const originalAssign = window.location.assign;

  beforeEach(() => {
    post.mockClear();
    // jsdom doesn't implement navigation — stub it so logout's hard redirect is observable.
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign: jest.fn() },
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: { ...window.location, assign: originalAssign }, writable: true });
  });

  it('exposes the hydrated session user to descendants', () => {
    render(
      <SessionProvider user={user}>
        <Consumer />
      </SessionProvider>,
    );
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
  });

  it('throws when useSession is called outside a <SessionProvider>', () => {
    const Bare = () => {
      useSession();
      return null;
    };
    // Suppress React's expected error-boundary console noise for this one assertion.
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Bare />)).toThrow('useSession must be used within a <SessionProvider>');
    spy.mockRestore();
  });

  it('logout posts to /auth/logout and hard-navigates to /portal/login', async () => {
    render(
      <SessionProvider user={user}>
        <Consumer />
      </SessionProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/logout'));
    expect(window.location.assign).toHaveBeenCalledWith('/akechi-crm/portal/login');
  });

  it('still redirects to /portal/login when the logout call fails', async () => {
    post.mockRejectedValueOnce(new Error('network error'));
    render(
      <SessionProvider user={user}>
        <Consumer />
      </SessionProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith('/akechi-crm/portal/login'));
  });
});
