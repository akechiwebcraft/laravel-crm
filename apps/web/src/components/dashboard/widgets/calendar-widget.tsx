'use client';

/**
 * Calendar widget — a real interactive month calendar (design-system Calendar /
 * react-day-picker) plus the agenda for the selected day. Events come from the
 * calendar backend when it exists; until then the agenda is an honest empty
 * state for the chosen day.
 */
import * as React from 'react';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { Button, Calendar } from '@rocketcrm/ui';
import { WidgetCard } from '../widget-card';

export function CalendarWidget() {
  const [selected, setSelected] = React.useState<Date | undefined>(undefined);

  const heading = selected
    ? selected.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
    : 'Select a date';

  return (
    <WidgetCard
      title="Calendar"
      icon={<CalendarDays className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/calendar">Open</Link>
        </Button>
      }
      contentClassName="flex flex-col items-center gap-3"
    >
      <Calendar
        mode="single"
        selected={selected}
        onSelect={(day) => setSelected(day)}
        className="p-0"
      />
      <div className="w-full border-t pt-3">
        <p className="text-xs font-medium text-muted-foreground">{heading}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {selected ? 'No events scheduled for this day.' : 'Pick a day to see its agenda.'}
        </p>
      </div>
    </WidgetCard>
  );
}
