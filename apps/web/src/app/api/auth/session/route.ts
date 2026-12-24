/**
 * GET /api/auth/session — returns the current {@link SessionUser} (no
 * tokens), or `data: null` when there is no active session. The "browser
 * learns about itself" endpoint referenced by src/lib/session.ts's own doc
 * comment; used by client components to hydrate without ever touching the
 * httpOnly token cookies directly.
 *
 * Anonymous callers get 200 with `data: null`, NOT 401. "Is anyone signed in?"
 * is a question this endpoint answers successfully either way — a signed-out
 * browser is a valid answer, not a failed request — so a caller can read
 * `data` instead of treating a thrown 4xx as control flow. 401 stays reserved
 * for endpoints where the caller genuinely asked for something it may not
 * have: see /api/notes, /api/notifications and /api/tenant/tenants, which all
 * still refuse anonymous access, and the login route, which still answers a
 * bad credential with 401 INVALID_CREDENTIALS. Nothing about what this
 * endpoint discloses changes — an anonymous caller still learns nothing.
 *
 * Two consequences worth knowing. Dashboards that count 4xx will no longer
 * see a blip per anonymous session check, so "no 401s" here no longer implies
 * "everyone is signed in". And any future caller must branch on `data` being
 * null rather than on the status code; `success` is true in both cases
 * because the request itself succeeded.
 */
import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/session';
import type { ApiResponse, SessionUser } from '@/lib/types';

export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();

  return NextResponse.json<ApiResponse<SessionUser | null>>({
    success: true,
    message: user ? 'OK' : 'No active session',
    data: user ?? null,
    errors: [],
    meta: {},
  });
}
