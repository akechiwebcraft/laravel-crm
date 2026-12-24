/**
 * `GET /api/notifications` — the signed-in user's own notifications
 * (paginated via `pageSize`), for the dashboard's notifications widget and
 * the full `/portal/notifications` page (`src/lib/notifications-data.ts`'s
 * server loader calls the same `listNotifications` this route calls, so the
 * server-rendered initial feed and any client refetch are guaranteed
 * identical shape).
 *
 * Direct-DB read against `@rocketcrm/db`'s `Notification` model via
 * `src/server/notifications/notifications.service.ts` — no business-logic
 * layer worth re-implementing sits between this and the row (the real
 * notification-service's `list`/`query` does offset/cursor paging and
 * filtering neither current caller needs; add it here if a future one does).
 * Mirrors `services/notification-service/src/modules/notifications/
 * notifications.controller.ts`'s `GET /notifications`
 * (`@RequireOwnershipOr('notification.message.manage', selfResolver)`) — the
 * BFF equivalent of that self-branch is `requireAuth: true` plus scoping the
 * query to the caller's own `userId`, since with-auth.ts has no ownership
 * primitive of its own.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';
import { listNotifications } from '@/server/notifications/notifications.service';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

function ok<T>(data: T): NextResponse<ApiResponse<T>> {
  return NextResponse.json({ success: true, message: 'OK', data, errors: [], meta: {} });
}

async function handleGet(
  request: NextRequest,
  _ctx: unknown,
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const requested = Number(searchParams.get('pageSize'));
  const pageSize = Number.isFinite(requested) && requested > 0
    ? Math.min(requested, MAX_PAGE_SIZE)
    : DEFAULT_PAGE_SIZE;

  const items = await listNotifications(user.tenantId, user.userId, pageSize);
  return ok(items);
}

export const GET = withAuth(handleGet, { requireAuth: true });
