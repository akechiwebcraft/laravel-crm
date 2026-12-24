'use client';

/**
 * Notification Center — read/unread tabs, channel filter, full-text search
 * and Today/Yesterday/Earlier grouping over the feed. The initial feed + a
 * stable `now` come from the server so grouping/relative times don't drift on
 * hydration.
 *
 * Ported from apps/portal/src/components/notifications/notification-center.tsx
 * with two real differences from what's actually built here, not silently:
 *   - No cursor/"Load more": `GET /api/notifications` has no keyset
 *     pagination (unlike notification-service's `listCursor`, which the
 *     source calls) — it's a flat `pageSize`-capped list (see
 *     `notifications-data.ts`'s own comment). The full page loads up to that
 *     cap up front instead.
 *   - Mark-all-read has no `POST /api/notifications/read-all` to call (the
 *     source's single request) — apps/web only ported the per-id
 *     `PATCH /api/notifications/:id/read`. Fires one PATCH per unread id in
 *     parallel instead, the same real (not faked) approach
 *     `notifications-widget.tsx`'s own `markAllRead` already established.
 */
import * as React from 'react';
import { Bell, CheckCheck, Search } from 'lucide-react';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  VirtualList,
  cn,
} from '@rocketcrm/ui';
import type { Notification } from '@/lib/types';
import { api } from '@/lib/api-client';
import { EmptyLayout } from '@/components/layout/empty-layout';
import {
  applyFilters,
  channelsOf,
  groupByDate,
  isUnread,
  type NotificationFilter,
} from '@/lib/notification-utils';
import { NotificationRow, VIRTUAL_ROW_HEIGHT, VirtualNotificationRow } from './notification-row';

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
];

// Long groups switch to windowed rendering (doc 12) rather than mounting
// every row — the read/unread/search filters above still apply to the full
// loaded set, this only changes how a large *group* paints.
const VIRTUALIZE_THRESHOLD = 30;
const VIRTUAL_LIST_HEIGHT = 480;

export function NotificationCenter({ initial, now }: { initial: Notification[]; now: number }) {
  const [items, setItems] = React.useState<Notification[]>(initial);
  const [filter, setFilter] = React.useState<NotificationFilter>('all');
  const [channel, setChannel] = React.useState('all');
  const [search, setSearch] = React.useState('');

  const channels = React.useMemo(() => channelsOf(items), [items]);
  const unreadCount = items.filter(isUnread).length;

  const visible = React.useMemo(
    () => applyFilters(items, { filter, channel, search }),
    [items, filter, channel, search],
  );
  const groups = React.useMemo(() => groupByDate(visible, now), [visible, now]);

  // Stable identity so memoized rows don't re-render on unrelated state changes
  // (e.g. typing in the search box).
  const markRead = React.useCallback(
    async (id: string) => {
      let previous: Notification[] = [];
      setItems((prev) => {
        previous = prev;
        return prev.map((n) =>
          n.id === id ? { ...n, readAt: n.readAt ?? new Date(now).toISOString() } : n,
        );
      });
      try {
        await api.patch(`/notifications/${encodeURIComponent(id)}/read`);
      } catch {
        setItems(previous);
      }
    },
    [now],
  );

  const markAllRead = async () => {
    const previous = items;
    const unreadIds = items.filter(isUnread).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date(now).toISOString() })));
    try {
      await Promise.all(unreadIds.map((id) => api.patch(`/notifications/${encodeURIComponent(id)}/read`)));
    } catch {
      setItems(previous);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Filter notifications" className="inline-flex gap-1 rounded-md border p-0.5">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                'flex items-center gap-1.5 rounded px-2.5 py-1 text-sm transition-colors',
                filter === value ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-accent/50',
              )}
            >
              {label}
              {value === 'unread' && unreadCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-[0.625rem] font-medium text-primary-foreground">
                  {unreadCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notifications…"
              aria-label="Search notifications"
              className="pl-8"
            />
          </div>
          {channels.length > 0 && (
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger className="w-36" aria-label="Filter by channel">
                <SelectValue placeholder="Channel" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All channels</SelectItem>
                {channels.map((c) => (
                  <SelectItem key={c} value={c} className="capitalize">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" disabled={unreadCount === 0} onClick={markAllRead}>
            <CheckCheck className="size-4" />
            Mark all read
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyLayout
          icon={<Bell className="size-6" />}
          title={items.length === 0 ? "You're all caught up" : 'No matching notifications'}
          description={
            items.length === 0
              ? 'Notifications will appear here once something needs your attention.'
              : 'Try a different filter, channel or search.'
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section key={group.key} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h2>
              {group.items.length > VIRTUALIZE_THRESHOLD ? (
                <div className="overflow-hidden rounded-lg border">
                  <VirtualList
                    items={group.items}
                    rowHeight={VIRTUAL_ROW_HEIGHT}
                    height={VIRTUAL_LIST_HEIGHT}
                    getKey={(n) => n.id}
                    renderRow={(n) => <VirtualNotificationRow notification={n} now={now} onMarkRead={markRead} />}
                  />
                </div>
              ) : (
                <ul className="divide-y overflow-hidden rounded-lg border">
                  {group.items.map((n) => (
                    <NotificationRow key={n.id} notification={n} now={now} onMarkRead={markRead} />
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
