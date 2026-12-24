/**
 * Specs for the shared bulk-action machinery. The behaviour worth pinning is
 * the safety rail: the confirm dialog must show the *server's* dry-run count,
 * not the number of rows the page happens to have selected, and a
 * select-all-matching run must send the filter rather than the page ids.
 */
import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useBulkActions, type BulkActionSpec } from './use-bulk-actions';

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { toast } = require('sonner') as { toast: Record<string, jest.Mock> };

const ACTIONS: BulkActionSpec[] = [
  {
    key: 'change-status',
    label: 'Change status',
    permission: 'demo.update',
    fields: [
      { key: 'status', label: 'New status', type: 'select', options: [{ value: 'active', label: 'Active' }] },
    ],
  },
  { key: 'delete', label: 'Delete', permission: 'demo.delete', destructive: true },
];

function Harness({
  can,
  onDone,
  totalItems = 50,
}: {
  can?: (permission: string) => boolean;
  onDone?: () => void;
  totalItems?: number;
}) {
  const { selectedIds, onSelectionChange, bar, dialog } = useBulkActions({
    endpoint: '/api/demo/bulk',
    entityLabel: 'widget',
    filter: { status: 'open' },
    totalItems,
    actions: ACTIONS,
    can,
    onDone,
  });
  return (
    <div>
      <button onClick={() => onSelectionChange(['a', 'b'])}>select two</button>
      <span data-testid="count">{selectedIds.length}</span>
      {bar}
      {dialog}
    </div>
  );
}

function mockFetch(responses: Record<string, unknown>[]) {
  const calls: { url: string; body: unknown }[] = [];
  let i = 0;
  global.fetch = jest.fn(async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    const data = responses[Math.min(i++, responses.length - 1)];
    return { ok: true, json: async () => ({ data }) } as unknown as Response;
  }) as unknown as typeof fetch;
  return calls;
}

describe('useBulkActions', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the server dry-run count, not the local selection size', async () => {
    // The page has 2 rows selected but the server resolves 37 — the dialog
    // must say 37, or a user confirms a far larger operation than they think.
    mockFetch([{ matched: 37 }]);
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /change status/i }));

    await waitFor(() => expect(screen.getByText('37', { exact: false })).toBeInTheDocument());
  });

  it('dry-runs before every action, including non-destructive ones', async () => {
    const calls = mockFetch([{ matched: 2 }]);
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /change status/i }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].url).toBe('/api/demo/bulk?dryRun=1');
  });

  it('sends explicit ids for a page selection and the filter for select-all-matching', async () => {
    const calls = mockFetch([{ matched: 2 }, { succeeded: 2, failed: 0 }]);
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /change status/i }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ ids: ['a', 'b'] });
    expect(calls[0].body).not.toHaveProperty('filter');

    await user.click(screen.getByRole('button', { name: /^Confirm$/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].body).toMatchObject({ ids: ['a', 'b'], params: { status: 'active' } });
  });

  it('switches the run to the filter once select-all-matching is chosen', async () => {
    const calls = mockFetch([{ matched: 50 }]);
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /select all 50/i }));
    await user.click(screen.getByRole('button', { name: /delete/i }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ filter: { status: 'open' } });
    expect(calls[0].body).not.toHaveProperty('ids');
  });

  it('hides actions the caller lacks permission for', async () => {
    mockFetch([{ matched: 2 }]);
    const user = userEvent.setup();
    render(<Harness can={(p) => p !== 'demo.delete'} />);

    await user.click(screen.getByText('select two'));
    expect(screen.getByRole('button', { name: /change status/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('reports partial failure as a warning rather than success', async () => {
    mockFetch([{ matched: 2 }, { succeeded: 1, failed: 1 }]);
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /change status/i }));
    await waitFor(() => screen.getByRole('button', { name: /^Confirm$/ }));
    await user.click(screen.getByRole('button', { name: /^Confirm$/ }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('clears the selection and calls onDone after a successful run', async () => {
    mockFetch([{ matched: 2 }, { succeeded: 2, failed: 0 }]);
    const onDone = jest.fn();
    const user = userEvent.setup();
    render(<Harness onDone={onDone} />);

    await user.click(screen.getByText('select two'));
    expect(screen.getByTestId('count')).toHaveTextContent('2');
    await user.click(screen.getByRole('button', { name: /change status/i }));
    await waitFor(() => screen.getByRole('button', { name: /^Confirm$/ }));
    await user.click(screen.getByRole('button', { name: /^Confirm$/ }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('surfaces a failed dry-run instead of opening the dialog', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 500 }) as unknown as Response) as unknown as typeof fetch;
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('select two'));
    await user.click(screen.getByRole('button', { name: /change status/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /^Confirm$/ })).not.toBeInTheDocument();
  });
});
