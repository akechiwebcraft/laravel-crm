import { render, screen, fireEvent } from '@testing-library/react';
import { QuickActions } from './quick-actions';
import { SessionProvider } from '@/components/providers/session-provider';
import { CommandPaletteProvider, usePalette } from '@/components/providers/command-palette-provider';
import type { SessionUser } from '@/lib/types';

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const user: SessionUser = {
  userId: 'u1',
  tenantId: 't1',
  email: 'a@b.com',
  branches: ['portal'],
  roles: [],
  permissions: [],
};

function PaletteState() {
  const { open } = usePalette();
  return <span>{open ? 'palette-open' : 'palette-closed'}</span>;
}

function renderQuickActions() {
  return render(
    <SessionProvider user={user}>
      <CommandPaletteProvider>
        <QuickActions />
        <PaletteState />
      </CommandPaletteProvider>
    </SessionProvider>,
  );
}

describe('QuickActions', () => {
  beforeEach(() => push.mockClear());

  it('renders exactly the Search action — the other four (new-project/log-time/new-request/add-employee) are deferred: their target pages do not exist in apps/web yet', () => {
    renderQuickActions();
    expect(screen.getByRole('button', { name: /Search/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /New project/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Log time/ })).not.toBeInTheDocument();
  });

  it('opens the command palette instead of navigating', () => {
    renderQuickActions();
    expect(screen.getByText('palette-closed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Search/ }));
    expect(screen.getByText('palette-open')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
