/**
 * Shared status / priority / type visuals for tasks. Ported verbatim from
 * apps/portal/src/components/tasks/task-badges.tsx — used by the backlog
 * list's read-only rows (this pass's only consumer; the source's Board/
 * comment/detail surfaces that also import these are out of scope here).
 */
import {
  Bug,
  BookOpen,
  CheckSquare,
  Layers,
  GitBranch,
  ChevronsUp,
  ChevronUp,
  Minus,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';
import { Badge, type BadgeProps, cn } from '@rocketcrm/ui';
import { statusLabel } from '@/lib/format';

const STATUS_VARIANT: Record<string, BadgeProps['variant']> = {
  backlog: 'outline',
  todo: 'secondary',
  to_do: 'secondary',
  in_progress: 'info',
  in_review: 'warning',
  blocked: 'destructive',
  done: 'success',
  completed: 'success',
};

function norm(value: string): string {
  return value.replace(/[\s-]+/g, '_').toLowerCase();
}

export function TaskStatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant={STATUS_VARIANT[norm(status)] ?? 'secondary'} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

/**
 * Bug fixed while porting: apps/portal's own source table here keyed on a
 * fictional 5-value scale (`highest`/`high`/`medium`/`low`/`lowest`) that
 * doesn't match task-service's real `TaskPriority` enum
 * (`services/task-service/src/modules/tasks/tasks.util.ts`'s `toTaskPriority`/
 * `fromTaskPriority`: `low`/`medium`/`high`/`urgent`, the same four values
 * `task-filter-bar.tsx`'s own `PRIORITIES` list already filters on). Since
 * `urgent` was never a key in this map, `norm('urgent')` missed and silently
 * fell through to the `PRIORITY.medium` fallback — a real, currently-open
 * task at the actual highest priority the backend supports would render with
 * a flat "Medium priority" dash icon, indistinguishable from an actual medium
 * task. Fixed here to the real four-value enum; not fixed upstream in
 * apps/portal (out of scope for this pass, which only touches apps/web).
 */
const PRIORITY: Record<string, { icon: LucideIcon; className: string; label: string }> = {
  urgent: { icon: ChevronsUp, className: 'text-destructive', label: 'Urgent' },
  high: { icon: ChevronUp, className: 'text-destructive', label: 'High' },
  medium: { icon: Minus, className: 'text-warning', label: 'Medium' },
  low: { icon: ChevronDown, className: 'text-muted-foreground', label: 'Low' },
};

export function TaskPriority({ priority, withLabel }: { priority?: string; withLabel?: boolean }) {
  if (!priority) return null;
  const p = PRIORITY[norm(priority)] ?? PRIORITY.medium;
  const Icon = p.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs', p.className)} title={`${p.label} priority`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {withLabel && <span>{p.label}</span>}
    </span>
  );
}

const TYPE_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  epic: { icon: Layers, className: 'text-violet-500' },
  story: { icon: BookOpen, className: 'text-emerald-500' },
  task: { icon: CheckSquare, className: 'text-sky-500' },
  subtask: { icon: GitBranch, className: 'text-sky-400' },
  bug: { icon: Bug, className: 'text-destructive' },
};

export function TaskTypeIcon({ type, className }: { type?: string; className?: string }) {
  const t = TYPE_ICON[norm(type ?? 'task')] ?? TYPE_ICON.task;
  const Icon = t.icon;
  return <Icon className={cn('size-3.5', t.className, className)} aria-hidden="true" />;
}
