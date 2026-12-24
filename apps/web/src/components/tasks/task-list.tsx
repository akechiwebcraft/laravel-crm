/**
 * The read-only task list row set, adapted from apps/portal/src/components/
 * tasks/backlog-bulk-list.tsx: same row visuals (type icon, title + key,
 * story points, priority, status), but with the entire multi-select/bulk-
 * action layer stripped out — no checkboxes, no `BulkActionBar`, no confirm
 * dialog, no `/api/tasks/bulk` calls. That layer is doc 30 W6's own addition
 * on top of the plain list (see its header comment: "the backlog list with
 * multi-select + bulk actions"), a whole feature bundle rather than a missing
 * wire — deferred here for the same reason Projects deferred
 * `ProjectsBulkGrid`'s bulk bar (see the Tasks page's own comment). What
 * remains is a plain, server-renderable list — no client state needed at
 * all, unlike the source file.
 *
 * The source's own rows have no title link to a task detail page even in
 * apps/portal (selection was the row's only affordance there) — so unlike
 * Projects' `OpportunityCard`, there is no pre-existing "correct but 404ing"
 * detail link to carry over here; nothing is linked, honestly matching what
 * the source itself renders.
 */
import type { Task } from '@rocketcrm/sdk';
import { TaskStatusBadge, TaskPriority, TaskTypeIcon } from './task-badges';

export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="divide-y">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
          <TaskTypeIcon type={task.type} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{task.title}</span>
            {task.key && <span className="font-mono text-xs text-muted-foreground">{task.key}</span>}
          </span>
          {typeof task.storyPoints === 'number' && (
            <span className="rounded bg-muted px-1.5 text-xs font-medium tabular-nums">{task.storyPoints}</span>
          )}
          <TaskPriority priority={task.priority} />
          <TaskStatusBadge status={task.status} />
        </li>
      ))}
    </ul>
  );
}
