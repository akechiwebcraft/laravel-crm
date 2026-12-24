/**
 * Server-side data access for `/portal/notifications`'s initial render.
 * TOLERANT — resolves to an empty feed (with the error message preserved) so
 * the center shows an honest empty state, matching
 * apps/portal/src/lib/notification-data.ts's stated policy. SERVER-ONLY
 * (imports getSessionUser → next/headers).
 *
 * Calls `src/server/notifications/notifications.service.ts`'s
 * `listNotifications` — the exact function `GET /api/notifications` itself
 * calls — so the server-rendered initial feed and the client's own refetches
 * (mark-read, mark-all-read) are guaranteed the same shape.
 *
 * No cursor/keyset pagination here, unlike apps/portal's
 * `loadNotificationsCursor`: `GET /api/notifications` only ever supports a
 * flat `pageSize` cap (`MAX_PAGE_SIZE`, see that route's own comment) — there
 * is no cursor to load more with. Porting a "Load more" control this backend
 * can't satisfy would be exactly the disguised-dead-link mistake this
 * collapse plan's history keeps flagging, so this loads the max page size
 * up front instead and the page has no load-more affordance.
 */
import type { Notification } from './types';
import { getSessionUser } from './session';
import { listNotifications } from '@/server/notifications/notifications.service';

/** Mirrors `api/notifications/route.ts`'s own cap — see that route's comment. */
const MAX_PAGE_SIZE = 100;

export interface NotificationFeed {
  items: Notification[];
  error?: string;
}

export async function loadNotifications(): Promise<NotificationFeed> {
  const user = await getSessionUser();
  if (!user) return { items: [] };
  try {
    const items = await listNotifications(user.tenantId, user.userId, MAX_PAGE_SIZE);
    return { items };
  } catch {
    return { items: [], error: 'Failed to load notifications' };
  }
}
