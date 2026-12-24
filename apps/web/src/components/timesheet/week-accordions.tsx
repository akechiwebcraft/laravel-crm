'use client';

/**
 * Read-only weekly accordions for the Pending For Approval / Approved /
 * Rejected tabs — a collapsed header per week (date range, column labels and
 * the HH:MM/target chip) that expands into per-day rows: date + billability
 * pill, hour boxes, the major task chip and the description, exactly like the
 * design's expanded states.
 *
 * Ported verbatim from apps/portal/src/components/timesheet/week-accordions.tsx
 * — pure presentational, no server calls of its own.
 */
import * as React from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { cn } from '@rocketcrm/ui';
import type { Timesheet, TimesheetEntry } from '@rocketcrm/sdk';

function fmt(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function dayLabel(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day}-${month}-${year}`;
}

function hoursLabel(hours: number): string {
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  return `${String(whole).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function EntryRow({ entry }: { entry: TimesheetEntry }) {
  const whole = Math.floor(entry.hours);
  const minutes = Math.round((entry.hours - whole) * 60);

  return (
    <div className="grid grid-cols-1 items-start gap-3 px-4 py-4 sm:grid-cols-[minmax(11rem,1.2fr)_minmax(7rem,0.8fr)_minmax(9rem,1fr)_2fr]">
      <div className="flex flex-col items-start gap-1.5">
        <span className="text-sm font-semibold">{dayLabel(entry.date)}</span>
        <span className="rounded-md bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground">
          {entry.billable === false ? 'Non-billable' : 'Billable & critical'}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="rounded-md border bg-muted/60 px-3 py-1.5 text-sm font-medium">
          {String(whole).padStart(2, '0')}
        </span>
        <span className="rounded-md border bg-muted/60 px-3 py-1.5 text-sm font-medium">
          {String(minutes).padStart(2, '0')}
        </span>
      </div>
      <span className="truncate rounded-md border bg-muted/60 px-3 py-1.5 text-sm">
        {entry.taskName ?? '—'}
      </span>
      <p className="line-clamp-3 rounded-md border bg-muted/40 px-3 py-1.5 text-sm text-foreground/90">
        {entry.note ?? '—'}
      </p>
    </div>
  );
}

export function WeekAccordions({
  timesheets,
  targetHours,
  emptyLabel,
}: {
  timesheets: Timesheet[];
  targetHours: number;
  emptyLabel: string;
}) {
  const [openId, setOpenId] = React.useState<string | null>(null);

  if (timesheets.length === 0) {
    return <p className="px-4 py-16 text-center text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="flex flex-col divide-y">
      {timesheets.map((timesheet) => {
        const open = openId === timesheet.id;
        const entries = timesheet.entries ?? [];
        return (
          <div key={timesheet.id}>
            <button
              type="button"
              onClick={() => setOpenId(open ? null : timesheet.id)}
              aria-expanded={open}
              className="grid w-full grid-cols-[1fr_auto] items-center gap-2 px-4 py-3.5 text-left transition-colors hover:bg-muted/40 sm:grid-cols-[minmax(11rem,1.2fr)_minmax(7rem,0.8fr)_minmax(9rem,1fr)_2fr_auto]"
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {fmt(timesheet.periodStart)} - {fmt(timesheet.periodEnd)}
              </span>
              <span className="hidden text-center text-sm font-semibold sm:block">
                Total Hours
                <br />
                <span className="text-xs font-medium text-muted-foreground">HH&ensp;MM</span>
              </span>
              <span className="hidden text-sm font-semibold sm:block">Major Task</span>
              <span className="hidden text-sm font-semibold sm:block">Description</span>
              <span className="flex items-center gap-2 justify-self-end">
                <span className="rounded-lg border bg-card px-2.5 py-1.5 text-sm">
                  <strong>{hoursLabel(timesheet.totalHours)}</strong>
                  <span className="text-muted-foreground">
                    /{String(targetHours).padStart(2, '0')}:00 Hrs
                  </span>
                </span>
                <ChevronDown
                  className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')}
                  aria-hidden="true"
                />
              </span>
            </button>

            {open && (
              <div className="flex flex-col divide-y border-t bg-background/40">
                {entries.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No day-level entries on this timesheet.
                  </p>
                ) : (
                  entries.map((entry) => <EntryRow key={entry.id} entry={entry} />)
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
