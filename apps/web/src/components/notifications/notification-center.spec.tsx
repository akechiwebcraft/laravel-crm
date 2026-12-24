import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NotificationCenter } from './notification-center';
import type { Notification } from '@/lib/types';

const patch = jest.fn();
jest.mock('@/lib/api-client', () => ({
  api: { patch: (...args: unknown[]) => patch(...args) },
}));

const NOW = new Date('2026-09-29T12:00:00.000Z').getTime();

function n(overrides: Partial<Notification>): Notification {
  return {
    id: 'n1',
    channel: 'email',
    subject: 'Subject',
    body: 'Body',
    status: 'SENT',
    readAt: null,
    createdAt: new Date(NOW - 60_000).toISOString(),
    ...overrides,
  };
}

describe('<NotificationCenter />', () => {
  beforeEach(() => patch.mockReset());

  it('shows the honest empty state when there are no notifications at all', () => {
    render(<NotificationCenter initial={[]} now={NOW} />);
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  });

  it('groups items by date and renders them', () => {
    render(<NotificationCenter initial={[n({ id: 'n1', subject: 'Today item' })]} now={NOW} />);
    expect(screen.getByText('Today')).toBeInTheDocument();
    expect(screen.getByText('Today item')).toBeInTheDocument();
  });

  it('shows the unread count badge on the Unread tab', () => {
    render(
      <NotificationCenter
        initial={[n({ id: 'a', readAt: null }), n({ id: 'b', readAt: new Date(NOW).toISOString() })]}
        now={NOW}
      />,
    );
    const unreadTab = screen.getByRole('tab', { name: /Unread/ });
    expect(unreadTab).toHaveTextContent('1');
  });

  it('filters down to only unread items on the Unread tab', () => {
    render(
      <NotificationCenter
        initial={[
          n({ id: 'a', subject: 'Unread one', readAt: null }),
          n({ id: 'b', subject: 'Already read', readAt: new Date(NOW).toISOString() }),
        ]}
        now={NOW}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Unread/ }));
    expect(screen.getByText('Unread one')).toBeInTheDocument();
    expect(screen.queryByText('Already read')).not.toBeInTheDocument();
  });

  it('filters by search text across subject and body', () => {
    render(
      <NotificationCenter
        initial={[n({ id: 'a', subject: 'Invoice ready' }), n({ id: 'b', subject: 'Deploy finished' })]}
        now={NOW}
      />,
    );
    fireEvent.change(screen.getByLabelText('Search notifications'), { target: { value: 'invoice' } });
    expect(screen.getByText('Invoice ready')).toBeInTheDocument();
    expect(screen.queryByText('Deploy finished')).not.toBeInTheDocument();
  });

  it('marks a single notification read optimistically, hitting the real per-id route', async () => {
    patch.mockResolvedValue({});
    render(<NotificationCenter initial={[n({ id: 'n1', readAt: null })]} now={NOW} />);

    fireEvent.click(screen.getByRole('button', { name: /Mark read/ }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/notifications/n1/read'));
    expect(screen.queryByRole('button', { name: /Mark read/ })).not.toBeInTheDocument();
  });

  it('rolls back a single mark-read on failure', async () => {
    patch.mockRejectedValue(new Error('network'));
    render(<NotificationCenter initial={[n({ id: 'n1', readAt: null })]} now={NOW} />);

    fireEvent.click(screen.getByRole('button', { name: /Mark read/ }));

    await waitFor(() => expect(patch).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: /Mark read/ })).toBeInTheDocument();
  });

  it('mark-all-read fires one PATCH per unread id in parallel (no bulk /read-all route exists)', async () => {
    patch.mockResolvedValue({});
    render(
      <NotificationCenter
        initial={[n({ id: 'a', readAt: null }), n({ id: 'b', readAt: null }), n({ id: 'c', readAt: new Date(NOW).toISOString() })]}
        now={NOW}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Mark all read/ }));

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2));
    expect(patch).toHaveBeenCalledWith('/notifications/a/read');
    expect(patch).toHaveBeenCalledWith('/notifications/b/read');
  });

  it('disables mark-all-read once everything is already read', () => {
    render(<NotificationCenter initial={[n({ id: 'a', readAt: new Date(NOW).toISOString() })]} now={NOW} />);
    expect(screen.getByRole('button', { name: /Mark all read/ })).toBeDisabled();
  });
});
