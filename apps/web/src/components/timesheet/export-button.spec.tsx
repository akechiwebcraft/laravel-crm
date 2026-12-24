import { render, screen, fireEvent } from '@testing-library/react';
import { ExportButton } from './export-button';
import type { TimesheetEntry } from '@rocketcrm/sdk';

const entries: TimesheetEntry[] = [
  { id: 'e1', date: '2026-09-28', hours: 4, projectName: 'Alpha', taskName: 'Dev', note: 'a, "quoted" note' },
];

describe('ExportButton', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = jest.fn(() => 'blob:mock');
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('is disabled when there are no entries', () => {
    render(<ExportButton entries={[]} />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('is enabled and triggers a CSV blob download when entries exist', () => {
    render(<ExportButton entries={entries} filename="week.csv" />);
    const button = screen.getByRole('button', { name: /export csv/i });
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (URL.createObjectURL as jest.Mock).mock.calls[0][0] as Blob;
    expect(blob.type).toContain('text/csv');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });

  it('renders an icon-only, aria-labelled variant', () => {
    render(<ExportButton entries={entries} iconOnly />);
    expect(screen.getByRole('button', { name: 'Download timesheet export' })).toBeInTheDocument();
  });
});
