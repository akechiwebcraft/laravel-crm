'use client';

/**
 * Notification bell — a popover summarizing recent notifications with an
 * unread count badge. Reads through the BFF (`/api/notifications`); tolerant
 * of the endpoint being unavailable so the shell never breaks on a
 * notification fetch.
 *
 * Ported from apps/portal/src/components/shell/notification-bell.tsx.
 * `header.tsx`'s own comment deferred this specifically because
 * `/portal/notifications` didn't exist yet to link to — now that it does
 * (this pass), the remaining half of that deferral's stated reason ("needs a
 * shared polling/read-count store") doesn't actually hold up: the source
 * component this is ported from has no such store either — it's the same
 * independent fetch-on-mount `notifications-widget.tsx` already uses, just
 * rendered in the header instead of the dashboard grid. No new
 * infrastructure was needed to close this out.
 */
import * as React from 'react';
import Link from 'next/link';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Spinner,
  cn,
} from '@rocketcrm/ui';
import { api, ClientApiError } from '@/lib/api-client';
import type { Notification } from '@/lib/types';
import { isUnread } from '@/lib/notification-utils';

export function NotificationBell() {
  const [items, setItems] = React.useState<Notification[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ items?: Notification[] } | Notification[]>(
        '/notifications?pageSize=8',
      );
      const data = res.data;
      const list = Array.isArray(data) ? data : (data?.items ?? []);
      setItems(list);
    } catch (err) {
      // A missing/forbidden notifications service shouldn't break the shell.
      setItems([]);
      setError(err instanceof ClientApiError ? err.message : 'Could not load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // Fetch notifications once on mount; `load` owns its own loading/error
    // state. This is the canonical data-on-mount pattern, not a render cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const unread = items.filter(isUnread).length;

  const markAllRead = async () => {
    // Optimistically clear; best-effort upstream. No bulk mark-all-read
    // route exists (see notification-center.tsx's own comment) — fires one
    // PATCH per unread id, same as that component and
    // notifications-widget.tsx's markAllRead.
    const previous = items;
    const unreadIds = items.filter(isUnread).map((n) => n.id);
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    try {
      await Promise.all(unreadIds.map((id) => api.patch(`/notifications/${encodeURIComponent(id)}/read`)));
    } catch {
      setItems(previous);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          {unread > 0 ? <BellRing className="size-4" /> : <Bell className="size-4" />}
          {unread > 0 && (
            <Badge
              variant="destructive"
              className="absolute -top-0.5 -right-0.5 size-4 justify-center rounded-full p-0 text-[0.625rem] leading-none"
            >
              {unread > 9 ? '9+' : unread}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => void markAllRead()}>
              <CheckCheck className="size-3.5" />
              Mark all read
            </Button>
          )}
        </div>

        <ScrollArea className="max-h-80">
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-3 py-8 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              Loading…
            </div>
          ) : items.length === 0 ? (
            <div className="px-3 py-6">
              <EmptyState
                icon={<Bell className="size-5" />}
                title="You're all caught up"
                description={error ?? 'No notifications yet.'}
              />
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={cn(
                    'flex flex-col gap-0.5 px-3 py-2.5 text-sm',
                    isUnread(n) && 'bg-accent/40',
                  )}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {isUnread(n) && (
                      <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    )}
                    <span className="truncate">{n.subject ?? n.channel}</span>
                  </span>
                  {n.body && <span className="line-clamp-2 text-muted-foreground">{n.body}</span>}
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>

        <div className="border-t px-3 py-2 text-center">
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
            <Link href="/portal/notifications">View all notifications</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
