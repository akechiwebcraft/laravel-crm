import { render, screen, fireEvent } from '@testing-library/react';
import { OnboardingWidget } from './onboarding-widget';
import { SessionProvider } from '@/components/providers/session-provider';
import { resetOnboarding } from '@/lib/onboarding';
import type { SessionUser } from '@/lib/types';

let currentParams = new URLSearchParams();
jest.mock('next/navigation', () => ({
  useSearchParams: () => currentParams,
}));

function renderWidget(user: Partial<SessionUser> = {}) {
  const sessionUser: SessionUser = {
    userId: 'u1',
    tenantId: 't1',
    email: 'ada@example.com',
    branches: ['portal'],
    roles: [],
    permissions: [],
    ...user,
  };
  return render(
    <SessionProvider user={sessionUser}>
      <OnboardingWidget />
    </SessionProvider>,
  );
}

describe('OnboardingWidget', () => {
  beforeEach(() => {
    currentParams = new URLSearchParams();
    window.localStorage.clear();
  });

  it('renders the checklist for a first-time (not yet dismissed) visitor', () => {
    renderWidget();
    expect(screen.getByText(/Welcome, ada/)).toBeInTheDocument();
    expect(screen.getByText('Complete your profile')).toBeInTheDocument();
    expect(screen.getByText('Try Cmd-K search')).toBeInTheDocument();
  });

  it('renders nothing once dismissed', () => {
    renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss checklist' }));
    expect(screen.queryByText('Complete your profile')).not.toBeInTheDocument();
  });

  it('stays dismissed on a later mount (persisted via localStorage)', () => {
    const { unmount } = renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss checklist' }));
    unmount();

    renderWidget();
    expect(screen.queryByText('Complete your profile')).not.toBeInTheDocument();
  });

  it('re-opens with ?welcome=1 even if previously dismissed', () => {
    resetOnboarding();
    const { unmount } = renderWidget();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss checklist' }));
    unmount();

    currentParams = new URLSearchParams('welcome=1');
    renderWidget();
    expect(screen.getByText('Complete your profile')).toBeInTheDocument();
  });

  it('marks "Complete your profile" done when the session already has a name', () => {
    renderWidget({ firstName: 'Ada', lastName: 'Lovelace' });
    const progress = screen.getByRole('progressbar');
    expect(progress).toHaveAttribute('aria-valuenow', '1');
  });

  it('marks "Try Cmd-K search" done once selected, without navigating anywhere', () => {
    renderWidget();
    fireEvent.click(screen.getByText('Try Cmd-K search'));
    const progress = screen.getByRole('progressbar');
    expect(progress).toHaveAttribute('aria-valuenow', '1');
  });

  it('does not render the dropped "Explore your modules" item (no ported module pages exist yet)', () => {
    renderWidget({ permissions: ['crm.lead.read', 'project.read', 'timesheet.read'] });
    expect(screen.queryByText(/Explore your modules/)).not.toBeInTheDocument();
  });
});
