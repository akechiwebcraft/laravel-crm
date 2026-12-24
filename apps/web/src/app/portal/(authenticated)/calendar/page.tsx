/**
 * Timesheets Calendar — the month grid of per-day timesheet statuses (red
 * "not filled/approved" blocks linking to My Timesheets, green approved
 * marks, a weekend toggle, a Previous/Current month switch). Ported from
 * apps/portal/src/app/(portal)/calendar/page.tsx as the dashboard's
 * `calendar-widget.tsx` "Open" link already points at (404ing, at the
 * correct forward-compatible path, since the second pass prefixed every
 * dashboard-widget href with `/portal`).
 *
 * "Calendar" here is NOT a dedicated backend and NOT a cross-domain
 * aggregation (tasks due dates / project milestones / meetings) — confirmed
 * by reading this page's own data-loading code and its nav entry, not
 * assumed from the name: `services/` has no `calendar-service` (confirmed by
 * directory listing), and this page calls only `loadEntries`/
 * `loadTimesheets` from `@/lib/timesheet-data` (both already ported and
 * tested for `/portal/timesheets`, reused verbatim here with a different
 * query shape — no new SDK call, no new loader). apps/portal's own
 * navigation.ts gates its `calendar` nav item on `timesheet.read`, the same
 * key as `timesheets` itself — this genuinely is the Timesheets domain's own
 * calendar view, not a general-purpose one; the dashboard widget's generic
 * "Calendar" framing (any-domain agenda, `calendar-widget.tsx`'s own
 * comment: "Events come from the calendar backend when it exists") is a
 * different, broader concept than what this page actually renders — a real
 * mismatch between the widget's aspiration and the page it links to, same as
 * the project-requests pass's nav-vs-backend permission mismatch: copied
 * faithfully, not silently reconciled either direction, since the widget
 * itself was pre-existing and out of scope to redesign here.
 *
 * Scoped to view-only, same as every prior pass: this page (and its source)
 * has no create/edit affordance for calendar events at all — it only reads
 * derived per-day status from timesheet entries/approvals, so there is
 * nothing write-related to defer.
 */
import type { Metadata } from 'next';
import { loadEntries, loadTimesheets } from '@/lib/timesheet-data';
import { monthGrid, toISODate, addMonths, monthLabel } from '@/lib/dates';
import { TimesheetCalendar, type DayStatus } from '@/components/calendar/timesheet-calendar';

export const metadata: Metadata = { title: 'Timesheets Calendar' };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const which = first(sp.month) === 'previous' ? 'previous' : 'current';

  const today = toISODate(new Date());
  const anchorIso = which === 'previous' ? addMonths(today, -1) : today;
  const grid = monthGrid(new Date(`${anchorIso}T00:00:00.000Z`));
  const rangeStart = grid.weeks[0][0];
  const rangeEnd = grid.weeks[5][6];

  const [entries, timesheets] = await Promise.all([
    loadEntries({ from: rangeStart, to: rangeEnd }),
    loadTimesheets({ from: rangeStart, to: rangeEnd, pageSize: 50 }),
  ]);

  // Per-day status: approved timesheet > logged entries > nothing.
  const statuses: Record<string, DayStatus> = {};
  for (const entry of entries) {
    const day = entry.date?.slice(0, 10);
    if (day && entry.hours > 0) statuses[day] = 'filled';
  }
  for (const timesheet of timesheets) {
    if (timesheet.status.toLowerCase() !== 'approved') continue;
    let day = timesheet.periodStart.slice(0, 10);
    const end = timesheet.periodEnd.slice(0, 10);
    while (day <= end) {
      statuses[day] = 'approved';
      day = toISODate(new Date(new Date(`${day}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000));
    }
  }

  return (
    <TimesheetCalendar
      weeks={grid.weeks}
      monthIndex={grid.monthIndex}
      title={monthLabel(grid.year, grid.monthIndex)}
      today={today}
      which={which}
      statuses={statuses}
    />
  );
}
