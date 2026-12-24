/**
 * Renders a list of {@link DashboardListItem}s inside a widget (with optional
 * links). Server-safe; used by the projects/tasks/approvals/recent widgets so
 * they share one consistent row layout.
 */
import Link from 'next/link';
import { cn } from '@rocketcrm/ui';
import type { DashboardListItem } from '@/lib/dashboard-data';

export function WidgetList({ items, className }: { items: DashboardListItem[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col divide-y', className)}>
      {items.map((item) => {
        const body = (
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{item.title}</span>
            {item.subtitle && (
              <span className="truncate text-xs text-muted-foreground">{item.subtitle}</span>
            )}
          </span>
        );
        return (
          <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            {item.href ? (
              <Link href={item.href} className="min-w-0 flex-1 hover:underline">
                {body}
              </Link>
            ) : (
              <span className="min-w-0 flex-1">{body}</span>
            )}
            {item.meta && (
              <span className="shrink-0 text-xs text-muted-foreground">{item.meta}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
