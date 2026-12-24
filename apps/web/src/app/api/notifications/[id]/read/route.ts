/**
 * `PATCH /api/notifications/:id/read` — mark one of the caller's own
 * notifications read.
 *
 * Mirrors `services/notification-service`'s `PATCH /notifications/:id/read`
 * (`@RequireOwnershipOr('notification.message.manage', selfResolver)`).
 * Ownership enforcement (and the actual `updateMany` scoping) now lives in
 * `src/server/notifications/notifications.service.ts`'s `markNotificationRead`
 * — see that function's own comment. Shared with nothing else yet, but kept
 * out of this file for the same reason `notes.service.ts` isn't inlined into
 * its routes: a second caller (a future bulk mark-all-read route, if one
 * gets a real backend) reuses the query instead of re-deriving it.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';
import { markNotificationRead } from '@/server/notifications/notifications.service';

function ok(): NextResponse<ApiResponse<null>> {
  return NextResponse.json({ success: true, message: 'OK', data: null, errors: [], meta: {} });
}

function notFound(): NextResponse<ApiResponse<null>> {
  return NextResponse.json(
    { success: false, message: 'Notification not found', data: null, errors: [{ code: 'NOT_FOUND', message: 'Notification not found' }], meta: {} },
    { status: 404 },
  );
}

async function handlePatch(
  _request: NextRequest,
  ctx: { params: Promise<{ id: string }> },
  user: AuthenticatedUser,
): Promise<NextResponse> {
  const { id } = await ctx.params;
  const updated = await markNotificationRead(user.tenantId, user.userId, id);
  return updated ? ok() : notFound();
}

export const PATCH = withAuth(handlePatch, { requireAuth: true });
