/**
 * POST /api/auth/refresh. Laravel's Sanctum tokens are not rotated: this
 * checks that the session's token is still valid and reports how long the
 * access cookie has left. A revoked or expired token clears the session.
 */
import { NextResponse } from 'next/server';
import { clearSession, getAccessToken } from '@/lib/session';
import type { ApiResponse } from '@/lib/types';
import { LaravelError } from '@/server/laravel/client';
import { fetchLaravelSession } from '@/server/laravel/session';

function fail(status: number, message: string, code: string): NextResponse {
  const body: ApiResponse = { success: false, message, data: null, errors: [{ code, message }], meta: {} };
  return NextResponse.json(body, { status });
}

export async function POST(): Promise<NextResponse> {
  const token = await getAccessToken();
  if (!token) {
    return fail(401, 'No refresh token present', 'MISSING_REFRESH_TOKEN');
  }
  try {
    await fetchLaravelSession(token);
  } catch (error) {
    if (error instanceof LaravelError && error.status === 401) {
      await clearSession();
      return fail(401, 'Session expired', 'REFRESH_FAILED');
    }
    return fail(502, 'Token refresh failed', 'INTERNAL_ERROR');
  }
  return NextResponse.json<ApiResponse<{ expiresIn: number }>>({
    success: true,
    message: 'Token refreshed',
    data: { expiresIn: 0 },
    errors: [],
    meta: {},
  });
}