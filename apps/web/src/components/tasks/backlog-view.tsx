/**
 * Backlog — sprint summary on top, then the un-sprinted backlog list.
 * Adapted from apps/portal/src/components/tasks/backlog-view.tsx: renders
 * the read-only `TaskList` (this pass's own, bulk-free component) instead of
 * the source's `BacklogBulkList` — see `task-list.tsx`'s own comment for why.
 */
import { ListTree, Flag } from 'lucide-react';
import { Badge, Card, CardContent } from '@rocketcrm/ui';
import type { Sprint, Task } from '@rocketcrm/sdk';
import { formatDate, statusLabel } from '@/lib/format';
import { EmptyLayout } from '@/components/layout/empty-layout';
import { TaskList } from './task-list';

export function BacklogView({
  sprints,
  tasks,
  hasFilters,
}: {
  sprints: Sprint[];
  tasks: Task[];
  /** Whether an active search/filter is why the list might be empty. */
  hasFilters: boolean;
}) {
  const activeSprints = sprints.filter((s) => ['active', 'planned'].includes(s.status.toLowerCase()));

  return (
    <div className="flex flex-col gap-5">
      {activeSprints.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeSprints.map((sprint) => (
            <Card key={sprint.id} className="gap-2 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Flag className="size-4 text-muted-foreground" />
                  {sprint.name}
                </span>
                <Badge variant={sprint.status.toLowerCase() === 'active' ? 'success' : 'secondary'}>
                  {statusLabel(sprint.status)}
                </Badge>
              </div>
              {sprint.goal && <p className="text-xs text-muted-foreground">{sprint.goal}</p>}
              {(sprint.startDate || sprint.endDate) && (
                <p className="text-xs text-muted-foreground">
                  {formatDate(sprint.startDate)} → {formatDate(sprint.endDate) || 'open'}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Backlog</h3>
        {tasks.length === 0 ? (
          <EmptyLayout
            icon={<ListTree className="size-6" />}
            title={hasFilters ? 'No tasks match these filters' : 'Backlog is empty'}
            description={hasFilters ? 'Try clearing a filter.' : undefined}
          />
        ) : (
          <Card>
            <CardContent className="px-0 py-0">
              <TaskList tasks={tasks} />
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
