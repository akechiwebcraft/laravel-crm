/**
 * Projects Summary — total projects broken down by status. Empty until the
 * projects backend exists.
 */
import Link from 'next/link';
import { FolderKanban } from 'lucide-react';
import { Badge, Button } from '@rocketcrm/ui';
import { loadProjectsSummary } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';

export async function ProjectsSummary() {
  const summary = await loadProjectsSummary();

  return (
    <WidgetCard
      title="Projects summary"
      icon={<FolderKanban className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/projects">View all</Link>
        </Button>
      }
    >
      {!summary ? (
        <WidgetEmpty
          icon={<FolderKanban className="size-5" />}
          message="No projects yet"
          hint="Status breakdown appears once projects exist."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-3xl font-semibold tabular-nums">{summary.total}</p>
            <p className="text-xs text-muted-foreground">total projects</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {summary.byStatus.map((s) => (
              <Badge key={s.status} variant="secondary" className="gap-1">
                <span className="capitalize">{s.status}</span>
                <span className="tabular-nums opacity-70">{s.count}</span>
              </Badge>
            ))}
          </div>
        </div>
      )}
    </WidgetCard>
  );
}
