import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { WeekEditor } from './week-editor';
import type { TimesheetEntry } from '@rocketcrm/sdk';

const post = jest.fn();
jest.mock('@/lib/api-client', () => {
  const actual = jest.requireActual('@/lib/api-client');
  return {
    ...actual,
    api: { post: (...args: unknown[]) => post(...args) },
  };
});

const refresh = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const days = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];

const entries: TimesheetEntry[] = [
  { id: 'e1', date: '2026-09-28', hours: 4, taskName: 'Development', note: 'Existing entry' },
];

describe('WeekEditor', () => {
  beforeEach(() => {
    post.mockReset();
    refresh.mockReset();
  });

  it('seeds one row per weekday, pre-filled from any existing entries', () => {
    render(<WeekEditor days={days} entries={entries} targetHours={40} />);
    // Weekend is hidden by default; only the 5 weekday rows show.
    expect(screen.getByText('28-09-2026')).toBeInTheDocument();
    expect(screen.getByText('Existing entry')).toBeInTheDocument();
    expect(screen.queryByText('03-10-2026')).not.toBeInTheDocument();
  });

  it('reveals the weekend rows on demand', () => {
    render(<WeekEditor days={days} entries={[]} targetHours={40} />);
    fireEvent.click(screen.getByRole('button', { name: /add weekend timesheet/i }));
    expect(screen.getByText('03-10-2026')).toBeInTheDocument();
    expect(screen.getByText('04-10-2026')).toBeInTheDocument();
  });

  it('disables Submit for Approval when total logged time is zero', () => {
    render(<WeekEditor days={days} entries={[]} targetHours={40} />);
    expect(screen.getByRole('button', { name: /submit for approval/i })).toBeDisabled();
  });

  it('posts a draft payload to /timesheets and shows a success message', async () => {
    post.mockResolvedValue({ data: null });
    render(<WeekEditor days={days} entries={entries} projectId="p1" targetHours={40} />);

    fireEvent.click(screen.getByRole('button', { name: /save as draft/i }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const [path, payload] = post.mock.calls[0];
    expect(path).toBe('/timesheets');
    expect(payload).toMatchObject({
      periodStart: '2026-09-28',
      periodEnd: '2026-10-04',
      projectId: 'p1',
      status: 'draft',
    });
    expect(payload.entries).toEqual(
      expect.arrayContaining([expect.objectContaining({ date: '2026-09-28', hours: 4 })]),
    );
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it('shows an inline error message when the save fails', async () => {
    post.mockRejectedValue(new Error('network down'));
    render(<WeekEditor days={days} entries={entries} targetHours={40} />);

    fireEvent.click(screen.getByRole('button', { name: /save as draft/i }));

    expect(await screen.findByText('Could not save the timesheet.')).toBeInTheDocument();
  });
});
