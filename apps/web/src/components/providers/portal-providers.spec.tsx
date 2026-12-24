import { render, act } from '@testing-library/react';
import { PortalProviders } from './portal-providers';
import type { SessionUser } from '@/lib/types';

const refresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const post = jest.fn();
jest.mock('@/lib/api-client', () => ({
  api: { post: (...args: unknown[]) => post(...args) },
  BASE_PATH: '/akechi-crm',
}));

// Capture the props @rocketcrm/ui's real SessionExpiryWatcher would drive
// its timers off of, without needing to fast-forward its internal fake
// timers — this pass is about wiring the (previously never-called)
// heartbeat route to this callback correctly, not re-testing the watcher
// component itself (see its own spec in packages/ui, if any).
let capturedProps: {
  onHeartbeat: (opts: { activity: boolean }) => Promise<boolean>;
  onExpire: () => void;
  idleTimeoutSeconds: number;
  warningSeconds: number;
} | null = null;

jest.mock('@rocketcrm/ui', () => {
  const actual = jest.requireActual('@rocketcrm/ui');
  return {
    ...actual,
    SessionExpiryWatcher: (props: typeof capturedProps) => {
      capturedProps = props;
      return null;
    },
  };
});

const user: SessionUser = {
  userId: 'u1',
  tenantId: 't1',
  email: 'a@b.com',
  branches: ['portal'],
  roles: [],
  permissions: [],
  permVersion: 3,
};

describe('PortalProviders', () => {
  const originalAssign = window.location.assign;

  beforeEach(() => {
    post.mockReset();
    refresh.mockClear();
    capturedProps = null;
    Object.defineProperty(window, 'location', {
      value: { ...window.location, assign: jest.fn() },
      writable: true,
    });
    // jsdom has no matchMedia implementation; @rocketcrm/ui's ThemeProvider
    // (composed here) reads it to resolve the "system" default theme.
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: { ...window.location, assign: originalAssign }, writable: true });
  });

  function renderProviders() {
    render(
      <PortalProviders user={user} sessionPolicy={{ idleTimeoutSeconds: 1800, warningSeconds: 120 }}>
        <div>content</div>
      </PortalProviders>,
    );
  }

  it('passes the resolved session policy straight through to SessionExpiryWatcher', () => {
    renderProviders();
    expect(capturedProps).toMatchObject({ idleTimeoutSeconds: 1800, warningSeconds: 120 });
  });

  it('onHeartbeat calls the real /api/auth/heartbeat route and reports the session as alive', async () => {
    post.mockResolvedValue({ success: true, data: { idleTimeoutSeconds: 1800, warningSeconds: 120, permissionsChanged: false } });
    renderProviders();

    let alive: boolean | undefined;
    await act(async () => {
      alive = await capturedProps!.onHeartbeat({ activity: true });
    });

    expect(post).toHaveBeenCalledWith('/auth/heartbeat', { activity: true });
    expect(alive).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes the router when the heartbeat reports permVersion drift', async () => {
    post.mockResolvedValue({ success: true, data: { idleTimeoutSeconds: 1800, warningSeconds: 120, permissionsChanged: true } });
    renderProviders();

    await act(async () => {
      await capturedProps!.onHeartbeat({ activity: false });
    });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('onHeartbeat reports the session as no longer valid when the route rejects (e.g. SESSION_IDLE)', async () => {
    post.mockRejectedValue(new Error('401 SESSION_IDLE'));
    renderProviders();

    let alive: boolean | undefined;
    await act(async () => {
      alive = await capturedProps!.onHeartbeat({ activity: false });
    });

    expect(alive).toBe(false);
  });

  it('onExpire hard-navigates to /portal/login with an idle reason', () => {
    renderProviders();
    act(() => capturedProps!.onExpire());
    expect(window.location.assign).toHaveBeenCalledWith('/akechi-crm/portal/login?reason=idle');
  });
});
