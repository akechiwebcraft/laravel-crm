'use client';

/**
 * Notifications widget — live feed from the BFF (`/api/notifications`) with an
 * unread count and a one-click mark-all-read. Tolerant of the service being
 * unavailable (shows an empty state, never fake rows).
 *
 * Ported from apps/portal's widget of the same name, against the local
 * `Notification` type (`@/lib/types`) matching `api/notifications/route.ts`'s
 * real response shape instead of `@rocketcrm/sdk`'s `Notification` (which has
 * a `type` field and a `status` that the source's `isUnread` compared against
 * the string `'read'` — the real `NotificationStatus` enum is PENDING/SENT/
 * FAILED/DEAD_LETTER, a delivery state, not a read flag, and has no `'read'`
 * value at all; `readAt` is the only real read-tracking field). This
 * interface used to be declared inline here; now centralized in `@/lib/types`
 * since `/portal/notifications` (ported alongside the header notification
 * bell) needs the identical shape.
 */
import * as React from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge, Button, Spinner, cn } from '@rocketcrm/ui';
import { api, ClientApiError } from '@/lib/api-client';
import type { Notification } from '@/lib/types';
import { isUnread } from '@/lib/notification-utils';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';

export function NotificationsWidget() {
  const [items, setItems] = React.useState<Notification[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ items?: Notification[] } | Notification[]>('/notifications?pageSize=6');
      const data = res.data;
      setItems(Array.isArray(data) ? data : (data?.items ?? []));
    } catch (err) {
      if (!(err instanceof ClientApiError)) throw err;
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const unread = items.filter(isUnread).length;

  const markAllRead = async () => {
    const previous = items;
    const unreadIds = items.filter(isUnread).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    try {
      await Promise.all(unreadIds.map((id) => api.patch(`/notifications/${encodeURIComponent(id)}/read`)));
    } catch {
      setItems(previous);
    }
  };

  return (
    <WidgetCard
      title="Notifications"
      icon={<Bell className="size-4 text-muted-foreground" />}
      action={
        unread > 0 ? (
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={markAllRead}>
            <CheckCheck className="size-3.5" />
            Mark read
          </Button>
        ) : (
          <Badge variant="secondary" className="text-xs">
            {loading ? '…' : 'All read'}
          </Badge>
        )
      }
    >
      {loading ? (
        <div className="flex min-h-28 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" /> Loading…
        </div>
      ) : items.length === 0 ? (
        <WidgetEmpty icon={<Bell className="size-5" />} message="You're all caught up" />
      ) : (
        <ul className="flex flex-col divide-y">
          {items.map((n) => (
            <li
              key={n.id}
              className={cn('flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0', isUnread(n) && 'font-medium')}
            >
              <span className="flex items-center gap-2 text-sm">
                {isUnread(n) && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                <span className="truncate">{n.subject ?? n.channel}</span>
              </span>
              {n.body && <span className="line-clamp-1 text-xs text-muted-foreground">{n.body}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 text-center">
        <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
          <Link href="/portal/notifications">View all</Link>
        </Button>
      </div>
    </WidgetCard>
  );
}
