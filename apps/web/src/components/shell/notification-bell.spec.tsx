import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NotificationBell } from './notification-bell';

const get = jest.fn();
const patch = jest.fn();
jest.mock('@/lib/api-client', () => {
  const actual = jest.requireActual('@/lib/api-client');
  return {
    ...actual,
    api: {
      get: (...args: unknown[]) => get(...args),
      patch: (...args: unknown[]) => patch(...args),
    },
  };
});

function n(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    channel: 'email',
    subject: `Subject ${id}`,
    body: 'Body',
    status: 'SENT',
    readAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('<NotificationBell />', () => {
  beforeEach(() => {
    get.mockReset();
    patch.mockReset();
  });

  it('fetches on mount and shows the unread badge', async () => {
    get.mockResolvedValue({ data: { items: [n('a'), n('b', { readAt: new Date().toISOString() })] } });
    render(<NotificationBell />);

    await waitFor(() => expect(get).toHaveBeenCalledWith('/notifications?pageSize=8'));
    expect(await screen.findByText('1')).toBeInTheDocument();
  });

  it('shows an honest empty state when the endpoint fails, without breaking the shell', async () => {
    get.mockRejectedValue(new Error('unavailable'));
    render(<NotificationBell />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
  });

  it('opens the popover and lists recent notifications', async () => {
    get.mockResolvedValue({ data: { items: [n('a', { subject: 'Invoice due' })] } });
    render(<NotificationBell />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('Invoice due')).toBeInTheDocument();
  });

  it('links "View all notifications" to the ported /portal/notifications page', async () => {
    get.mockResolvedValue({ data: { items: [] } });
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(await screen.findByRole('link', { name: 'View all notifications' })).toHaveAttribute(
      'href',
      '/portal/notifications',
    );
  });

  it('mark-all-read fires one PATCH per unread id (no bulk route exists)', async () => {
    get.mockResolvedValue({ data: { items: [n('a'), n('b')] } });
    patch.mockResolvedValue({});
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(await screen.findByRole('button', { name: /Mark all read/ }));

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch).toHaveBeenCalledWith('/notifications/a/read');
    expect(patch).toHaveBeenCalledWith('/notifications/b/read');
  });
});
