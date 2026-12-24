/**
 * Recent Activities — live from the audit log. Shows the latest audited
 * actions across the workspace.
 *
 * Ported from apps/portal's widget of the same name, with one field-shape
 * fix: the source read `log.resourceType`/`log.outcome`, fields that belong
 * to `@rocketcrm/sdk`'s `AuditLog` type — a type its own file comment already
 * flags as "pre-existing, already stale relative to the real backend fields"
 * (packages/sdk/src/services/models.ts). The real `AuditLog` row (and this
 * app's `loadRecentActivity`, which now reads it directly) has `module`/
 * `entity`, and no `outcome` concept at all — every row is a recorded event,
 * not a success/failure flag. So this version was already showing "system"
 * for every entry in the source app; this one shows the real entity.
 */
import Link from 'next/link';
import { Activity } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { loadRecentActivity } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';

function humanizeAction(action: string): string {
  return action.replace(/[._:]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export async function RecentActivities() {
  const logs = await loadRecentActivity(6);

  return (
    <WidgetCard
      title="Recent activity"
      icon={<Activity className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/notifications">View feed</Link>
        </Button>
      }
    >
      {logs.length === 0 ? (
        <WidgetEmpty icon={<Activity className="size-5" />} message="No recent activity" />
      ) : (
        <ul className="flex flex-col divide-y">
          {logs.map((log) => (
            <li key={log.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{humanizeAction(log.action)}</span>
                <span className="truncate text-xs text-muted-foreground">{log.entity}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(log.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}
