/**
 * A single notification row — channel icon, subject, body and an unread
 * marker. Presentational; the center owns selection and read state. Clicking
 * "Mark read" calls the supplied handler.
 *
 * Ported from apps/portal/src/components/notifications/notification-row.tsx
 * against this app's own `Notification` type (`@/lib/types`) instead of
 * `@rocketcrm/sdk`'s — see that type's own comment for why — and
 * `@/lib/format`'s `timeAgo` instead of `@/lib/format`'s portal counterpart
 * (same function, ported alongside this component).
 */
import * as React from 'react';
import { Check, Bell, Mail, MessageSquare, Smartphone } from 'lucide-react';
import { Badge, Button, cn } from '@rocketcrm/ui';
import type { Notification } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { isUnread } from '@/lib/notification-utils';

const CHANNEL_ICON: Record<string, typeof Bell> = {
  email: Mail,
  sms: Smartphone,
  push: Bell,
  in_app: MessageSquare,
  inapp: MessageSquare,
};

function NotificationRowImpl({
  notification,
  now,
  onMarkRead,
}: {
  notification: Notification;
  now: number;
  onMarkRead: (id: string) => void;
}) {
  const unread = isUnread(notification);
  const Icon = CHANNEL_ICON[notification.channel?.toLowerCase() ?? ''] ?? Bell;

  return (
    <li className={cn('flex gap-3 px-3 py-3', unread && 'bg-accent/40')}>
      <span className="mt-0.5 text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          {unread && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
          <span className="truncate text-sm font-medium">
            {notification.subject ?? notification.channel}
          </span>
          {notification.channel && (
            <Badge variant="outline" className="text-[0.625rem] capitalize">{notification.channel}</Badge>
          )}
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(notification.createdAt, now)}</span>
        </div>
        {notification.body && <span className="text-sm text-muted-foreground">{notification.body}</span>}
      </div>
      {unread && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 gap-1 px-2 text-xs"
          onClick={() => onMarkRead(notification.id)}
        >
          <Check className="size-3.5" />
          Mark read
        </Button>
      )}
    </li>
  );
}

/**
 * Memoized so that typing in the center's search box (which doesn't change
 * the underlying notifications) doesn't re-render every row — only rows
 * whose props actually change repaint.
 */
export const NotificationRow = React.memo(NotificationRowImpl);

/** Fixed row height (px) for {@link VirtualNotificationRow} — VirtualList requires uniform rows. */
export const VIRTUAL_ROW_HEIGHT = 56;

/**
 * Single-line variant of {@link NotificationRow} for VirtualList (doc 12):
 * a windowed list needs every row to be the same height, so the body text is
 * clamped to one line here instead of wrapping.
 */
function VirtualNotificationRowImpl({
  notification,
  now,
  onMarkRead,
}: {
  notification: Notification;
  now: number;
  onMarkRead: (id: string) => void;
}) {
  const unread = isUnread(notification);
  const Icon = CHANNEL_ICON[notification.channel?.toLowerCase() ?? ''] ?? Bell;

  return (
    <div
      className={cn('flex h-full items-center gap-3 border-b px-3', unread && 'bg-accent/40')}
      style={{ height: VIRTUAL_ROW_HEIGHT }}
    >
      <span className="text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {unread && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
        <span className="truncate text-sm font-medium">
          {notification.subject ?? notification.channel}
        </span>
        {notification.body && <span className="truncate text-sm text-muted-foreground">{notification.body}</span>}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(notification.createdAt, now)}</span>
      </div>
      {unread && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 shrink-0 gap-1 px-2 text-xs"
          onClick={() => onMarkRead(notification.id)}
        >
          <Check className="size-3.5" />
          Mark read
        </Button>
      )}
    </div>
  );
}

export const VirtualNotificationRow = React.memo(VirtualNotificationRowImpl);
