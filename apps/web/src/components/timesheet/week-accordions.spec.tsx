import { render, screen, fireEvent } from '@testing-library/react';
import { WeekAccordions } from './week-accordions';
import type { Timesheet } from '@rocketcrm/sdk';

const timesheets: Timesheet[] = [
  {
    id: 't1',
    periodStart: '2026-09-28',
    periodEnd: '2026-10-04',
    status: 'submitted',
    totalHours: 32.5,
    entries: [
      { id: 'e1', date: '2026-09-28', hours: 8, taskName: 'Development', note: 'Worked on X', billable: true },
    ],
  },
];

describe('WeekAccordions', () => {
  it('renders the empty label when there are no timesheets', () => {
    render(<WeekAccordions timesheets={[]} targetHours={40} emptyLabel="No timesheets pending approval." />);
    expect(screen.getByText('No timesheets pending approval.')).toBeInTheDocument();
  });

  it('renders one collapsed header per timesheet, with entries hidden until expanded', () => {
    render(<WeekAccordions timesheets={timesheets} targetHours={40} emptyLabel="Empty" />);
    // Node's ICU renders the short month as "Sept", not "Sep" — match loosely
    // on day/year rather than pin the exact month abbreviation.
    expect(screen.getByText(/28 Sept? 2026 - 04 Oct 2026/)).toBeInTheDocument();
    expect(screen.queryByText('Worked on X')).not.toBeInTheDocument();
  });

  it('expands to show day-level entries on click', () => {
    render(<WeekAccordions timesheets={timesheets} targetHours={40} emptyLabel="Empty" />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText('Worked on X')).toBeInTheDocument();
    expect(screen.getByText('Development')).toBeInTheDocument();
  });

  it('collapses again on a second click', () => {
    render(<WeekAccordions timesheets={timesheets} targetHours={40} emptyLabel="Empty" />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(screen.getByText('Worked on X')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByText('Worked on X')).not.toBeInTheDocument();
  });

  it("shows the no-entries message for a timesheet with entries: []", () => {
    render(
      <WeekAccordions
        timesheets={[{ ...timesheets[0], entries: [] }]}
        targetHours={40}
        emptyLabel="Empty"
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('No day-level entries on this timesheet.')).toBeInTheDocument();
  });
});
