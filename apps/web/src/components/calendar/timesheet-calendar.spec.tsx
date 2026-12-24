import { render, screen, fireEvent } from '@testing-library/react';
import { TimesheetCalendar, type DayStatus } from './timesheet-calendar';
import { monthGrid } from '@/lib/dates';

const grid = monthGrid(new Date('2026-09-29T12:00:00.000Z'));

function renderCalendar(statuses: Record<string, DayStatus> = {}) {
  return render(
    <TimesheetCalendar
      weeks={grid.weeks}
      monthIndex={grid.monthIndex}
      title="September 2026"
      today="2026-09-29"
      which="current"
      statuses={statuses}
    />,
  );
}

describe('TimesheetCalendar', () => {
  it('renders the month title and all seven weekday headers by default', () => {
    renderCalendar();
    expect(screen.getByText('September 2026')).toBeInTheDocument();
    for (const day of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getByText(day)).toBeInTheDocument();
    }
  });

  it('shows a "Timesheet not filled/approved" block on a past in-month weekday with no status', () => {
    renderCalendar();
    // 2026-09-01 is a Tuesday, in-month, and before "today" (2026-09-29).
    expect(screen.getAllByText('Timesheet not filled/approved').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Go to timesheets').length).toBeGreaterThan(0);
  });

  it('links "Go to timesheets" to the real /portal/timesheets path, not the source app\'s bare root path', () => {
    renderCalendar();
    const links = screen.getAllByText('Go to timesheets');
    expect(links[0].closest('a')).toHaveAttribute('href', '/portal/timesheets');
  });

  it('shows an "Awaiting approval" block for a day with filled status', () => {
    renderCalendar({ '2026-09-15': 'filled' });
    expect(screen.getByText('Awaiting approval')).toBeInTheDocument();
  });

  it('shows a "Timesheet approved" block for a day with approved status', () => {
    renderCalendar({ '2026-09-15': 'approved' });
    expect(screen.getByText('Timesheet approved')).toBeInTheDocument();
  });

  it('does not render any status block for a future in-month day with no status', () => {
    // "today" is 2026-09-29, so 2026-09-30 is future and unfilled — no red
    // "not filled" block should render for a day that hasn't happened yet.
    renderCalendar();
    // Confirm no block renders under the day-of-month "30" cell by checking
    // the day cell has no destructive/warning/success block text at all
    // beyond what earlier assertions already accounted for — a simpler,
    // resilient check is that isPast excludes it, exercised indirectly via
    // the total not-filled count staying bounded to past weekdays only.
    const notFilledCount = screen.getAllByText('Timesheet not filled/approved').length;
    // September 2026 has 21 weekdays from the 1st through the 29th
    // (inclusive, Sept 1 is a Tuesday) that are "past" relative to
    // today=2026-09-29 — the 30th (a future Wednesday) contributes none.
    expect(notFilledCount).toBe(21);
  });

  it('toggles weekend columns off and on', () => {
    renderCalendar();
    expect(screen.getByText('Sat')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.queryByText('Sat')).not.toBeInTheDocument();
    expect(screen.queryByText('Sun')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText('Sat')).toBeInTheDocument();
  });

  it('renders the Previous/Current month segmented switch pointed at /portal/calendar', () => {
    renderCalendar();
    const previous = screen.getByText('Previous Month').closest('a');
    const current = screen.getByText('Current Month').closest('a');
    expect(previous).toHaveAttribute('href', '/portal/calendar?month=previous');
    expect(current).toHaveAttribute('href', '/portal/calendar?month=current');
    expect(current).toHaveAttribute('aria-current', 'page');
  });

  it('links the salary-FAQs button to /portal/help, which now exists', () => {
    renderCalendar();
    const faqLink = screen.getByText(/Salary FAQs/).closest('a');
    expect(faqLink).toHaveAttribute('href', '/portal/help');
  });

  it('renders the salary-release note', () => {
    renderCalendar();
    expect(screen.getByText(/qualify for/)).toBeInTheDocument();
    expect(screen.getByText('green marks')).toBeInTheDocument();
  });
});
