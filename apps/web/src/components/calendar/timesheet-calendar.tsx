'use client';

/**
 * Timesheet Calendar grid — ported near-verbatim from
 * apps/portal/src/components/calendar/timesheet-calendar.tsx: purple weekday
 * headers, tall day cells with status blocks (red "Timesheet not filled/
 * approved -> Go to timesheets", green approved, amber pending), the
 * salary-release note, a weekend toggle (client-side column hide) and the
 * Previous/Current month segmented switch.
 *
 * Every internal link is prefixed `/portal` (this branch's real mount
 * point) where the source uses a bare root path — same fix class as every
 * prior pass's dashboard-widget/nav hrefs (`recent-projects.tsx`'s fix #1,
 * the fourth pass's defect #3, etc.). The FAQ button's target, `/help`
 * (Help Center), has no ported page in apps/web yet — same "still 404s, but
 * at the correct forward-compatible path" call the Projects pass made for
 * `OpportunityCard`'s title link, not a reason to leave the bare unprefixed
 * source path in place.
 */
import * as React from 'react';
import Link from 'next/link';
import { Button, SegmentedTabs, Switch, cn } from '@rocketcrm/ui';
import { publicEnv } from '@/lib/env';
import { dayOfMonth, inMonth, isWeekend } from '@/lib/dates';

export type DayStatus = 'approved' | 'filled';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function DayBlock({ status, isPast }: { status?: DayStatus; isPast: boolean }) {
  if (status === 'approved') {
    return (
      <div className="rounded-lg bg-success-soft px-2.5 py-2 text-xs font-semibold text-success-soft-foreground">
        Timesheet approved
      </div>
    );
  }
  if (status === 'filled') {
    return (
      <div className="rounded-lg bg-warning/15 px-2.5 py-2 text-xs font-semibold text-warning">
        Awaiting approval
      </div>
    );
  }
  if (!isPast) return null;
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-destructive px-2.5 py-2 text-xs font-semibold text-destructive-foreground">
      Timesheet not filled/approved
      <Link
        href="/portal/timesheets"
        className="font-medium text-destructive-foreground underline underline-offset-2 transition-colors hover:no-underline"
      >
        Go to timesheets
      </Link>
    </div>
  );
}

export function TimesheetCalendar({
  weeks,
  monthIndex,
  title,
  today,
  which,
  statuses,
}: {
  weeks: string[][];
  monthIndex: number;
  title: string;
  today: string;
  which: 'previous' | 'current';
  statuses: Record<string, DayStatus>;
}) {
  const [showWeekends, setShowWeekends] = React.useState(true);
  // Column indexes are Monday-first in the grid; render Sunday-first like the
  // design by rotating each row.
  const rotate = (row: string[]) => [row[6], ...row.slice(0, 6)];
  const visibleDays = showWeekends ? WEEKDAYS : WEEKDAYS.slice(1, 6);

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-sm sm:p-5">
      {/* Title tab */}
      <div className="border-b">
        <span className="-mb-px inline-block border-b-2 border-foreground px-1 pb-2.5 text-sm font-semibold">
          Timesheet Calendar
        </span>
      </div>

      {/* Note + controls */}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium text-destructive">
          Note: Only <strong>green marks</strong> in the current or previous month will qualify for
          salary release for that respective month.
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            Toggle Weekends
            <Switch
              checked={showWeekends}
              onCheckedChange={setShowWeekends}
              aria-label="Toggle weekend columns"
            />
          </label>
          <Button asChild className="bg-warning text-warning-foreground hover:bg-warning/90">
            <Link href="/portal/help">{publicEnv.appName} x Salary FAQs</Link>
          </Button>
        </div>
      </div>

      {/* Month switch + title */}
      <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-3">
        <SegmentedTabs
          as={Link}
          activeKey={which}
          items={[
            { key: 'previous', label: 'Previous Month', href: '/portal/calendar?month=previous' },
            { key: 'current', label: 'Current Month', href: '/portal/calendar?month=current' },
          ]}
        />
        <h2 className="text-center text-2xl font-semibold">{title}</h2>
      </div>

      {/* Grid */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse">
          <thead>
            <tr>
              {visibleDays.map((day) => (
                <th
                  key={day}
                  className="border bg-muted/40 px-2 py-2.5 text-center text-sm font-bold text-brand"
                  scope="col"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((row) => {
              const days = rotate(row).filter((iso) => showWeekends || !isWeekend(iso));
              return (
                <tr key={row[0]}>
                  {days.map((iso) => {
                    const inThisMonth = inMonth(iso, monthIndex);
                    const isToday = iso === today;
                    const isPast = inThisMonth && iso <= today && !isWeekend(iso);
                    return (
                      <td
                        key={iso}
                        className={cn(
                          'h-32 w-[14.2%] border p-1.5 align-top',
                          isToday && 'bg-warning/10',
                          !inThisMonth && 'bg-muted/20',
                        )}
                      >
                        <div className="flex h-full flex-col gap-1.5">
                          <span
                            className={cn(
                              'self-end px-1 text-sm font-semibold',
                              inThisMonth ? 'text-brand' : 'text-muted-foreground',
                            )}
                          >
                            {dayOfMonth(iso)}
                          </span>
                          {inThisMonth && <DayBlock status={statuses[iso]} isPast={isPast} />}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
