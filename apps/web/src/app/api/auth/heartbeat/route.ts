/**
 * POST /api/auth/heartbeat: idle-timeout enforcement and live permission
 * drift, as before. Body `{ activity: true }` marks the user as active.
 *
 * Idle time is tracked in the `rc_activity` cookie. Permission drift is read
 * from Laravel (GET /auth/me): when the caller's roles or permissions changed
 * there, the display cookie is rewritten and `permissionsChanged` is true. A
 * token Laravel no longer accepts ends the session.
 */
import { NextResponse } from 'next/server';
import {
  clearSession,
  getLastActivity,
  getSessionUser,
  rewriteSessionUser,
  touchActivity,
} from '@/lib/session';
import type { ApiResponse } from '@/lib/types';
import { LaravelError } from '@/server/laravel/client';
import { computeBranches, fetchLaravelSession } from '@/server/laravel/session';
import { getSessionPolicy } from '@/server/shared/auth/session-policy';

function fail(status: number, message: string, code: string): NextResponse {
  return NextResponse.json<ApiResponse>(
    { success: false, message, data: null, errors: [{ code, message }], meta: {} },
    { status },
  );
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) {
    return fail(401, 'Not authenticated', 'UNAUTHENTICATED');
  }

  const body = await req.json().catch(() => ({}) as { activity?: unknown });
  const isActivity = body?.activity === true;

  const { idleTimeoutSeconds, warningSeconds } = await getSessionPolicy(user.tenantId);

  const lastActivity = await getLastActivity();
  const idleSeconds = lastActivity ? (Date.now() - lastActivity) / 1000 : 0;
  if (lastActivity && idleSeconds > idleTimeoutSeconds) {
    await clearSession();
    return fail(401, 'Session expired due to inactivity', 'SESSION_IDLE');
  }

  let permissionsChanged = false;
  try {
    const current = await fetchLaravelSession();
    if (!sameSet(current.roles, user.roles) || !sameSet(current.permissions, user.permissions)) {
      await rewriteSessionUser({
        roles: current.roles,
        permissions: current.permissions,
        branches: computeBranches(current.roles, current.permissions),
      });
      permissionsChanged = true;
    }
  } catch (error) {
    if (error instanceof LaravelError && error.status === 401) {
      await clearSession();
      return fail(401, 'Session expired', 'UNAUTHENTICATED');
    }
    // Backend briefly unreachable: keep the session, check again next beat.
  }

  if (isActivity) {
    await touchActivity();
  }

  return NextResponse.json<ApiResponse<{ idleTimeoutSeconds: number; warningSeconds: number; permissionsChanged: boolean }>>({
    success: true,
    message: 'OK',
    data: { idleTimeoutSeconds, warningSeconds, permissionsChanged },
    errors: [],
    meta: {},
  });
}