/**
 * My Timesheet — this week's logged hours vs. target, with submit state. Empty
 * until the timesheets backend exists.
 */
import Link from 'next/link';
import { Clock } from 'lucide-react';
import { Badge, Button } from '@rocketcrm/ui';
import { loadTimesheetSummary } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';

export async function MyTimesheet() {
  const summary = await loadTimesheetSummary();

  return (
    <WidgetCard
      title="My timesheet"
      icon={<Clock className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/timesheets">Open</Link>
        </Button>
      }
    >
      {!summary ? (
        <WidgetEmpty
          icon={<Clock className="size-5" />}
          message="No hours logged"
          hint="This week's progress appears once you log time."
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between">
            <span className="text-3xl font-semibold tabular-nums">{summary.weekHours}h</span>
            <span className="text-xs text-muted-foreground">of {summary.targetHours}h target</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary"
              style={{
                width: `${Math.min(100, Math.round((summary.weekHours / Math.max(1, summary.targetHours)) * 100))}%`,
              }}
            />
          </div>
          <Badge variant={summary.submitted ? 'success' : 'secondary'} className="w-fit">
            {summary.submitted ? 'Submitted' : 'Draft'}
          </Badge>
        </div>
      )}
    </WidgetCard>
  );
}
