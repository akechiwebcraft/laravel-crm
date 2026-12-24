/**
 * Deny-by-default authorization wrapper for Next.js Route Handlers. This
 * runs in the Node runtime (uses next/headers), NOT the Edge proxy
 * (apps/web/src/proxy.ts), which is a UX-only gate on cookie *presence*.
 *
 * The session's Sanctum token is re-verified with the Laravel API on every
 * call (GET /auth/me), and the caller's roles and permissions come from that
 * answer, never from the display-only `rc_user` cookie. Laravel checks the
 * same permissions again on the calls the handler then makes, and writes the
 * audit trail for them.
 *
 * Deny-by-default: a route with none of `permission`, `requireAuth` or
 * `public: true` always rejects; an unannotated route is a bug, not an open
 * endpoint.
 *
 * A LaravelError a handler lets escape becomes the same envelope with
 * Laravel's status and message (e.g. a 409 "week is approved and locked"),
 * instead of a bare 500.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { getAccessToken } from '@/lib/session';
import { can } from '@/lib/rbac';
import type { ApiResponse, AuthenticatedUser } from '@/lib/types';
import { LaravelError } from '@/server/laravel/client';
import { fetchLaravelSession, type LaravelSession } from '@/server/laravel/session';

export interface WithAuthOptions {
  /** Permission key required to invoke the handler (catalog dialect, e.g. "crm.lead.read"). */
  permission?: string;
  /** Explicitly public route: bypasses authentication/authorization entirely. */
  public?: boolean;
  /**
   * Authenticated-but-unprivileged: any signed-in tenant member may call the
   * handler, no specific permission grant required. The handler must scope
   * what it does to the caller itself.
   */
  requireAuth?: boolean;
}

/**
 * `Ctx` is the route's own Next.js context (e.g. `{ params: Promise<{ id:
 * string }> }` for a dynamic segment); the resolved principal is passed
 * third, as `AuthenticatedUser` from `@/lib/types`.
 */
type RouteHandler<Ctx> = (
  req: NextRequest,
  ctx: Ctx,
  user: AuthenticatedUser,
) => Promise<NextResponse> | NextResponse;

function envelope(status: number, message: string, code: string): NextResponse {
  const body: ApiResponse = {
    success: false,
    message,
    data: null,
    errors: [{ code, message }],
    meta: {},
  };
  return NextResponse.json(body, { status });
}

function toUser(s: LaravelSession): AuthenticatedUser {
  const [firstName, ...rest] = (s.user.name ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    userId: s.user.id,
    tenantId: s.tenant.id,
    sessionId: '',
    email: s.user.email,
    firstName,
    lastName: rest.length ? rest.join(' ') : undefined,
    roles: s.roles,
    permissions: s.permissions,
  };
}

async function run<Ctx>(
  handler: RouteHandler<Ctx>,
  req: NextRequest,
  ctx: Ctx,
  user: AuthenticatedUser,
): Promise<NextResponse> {
  try {
    return await handler(req, ctx, user);
  } catch (error) {
    if (error instanceof LaravelError) {
      return envelope(error.status, error.message, error.code);
    }
    throw error;
  }
}

export function withAuth<Ctx = unknown>(handler: RouteHandler<Ctx>, opts: WithAuthOptions = {}) {
  return async (req: NextRequest, ctx: Ctx): Promise<NextResponse> => {
    if (opts.public) {
      return run(handler, req, ctx, { userId: '', tenantId: '', sessionId: '', roles: [], permissions: [] });
    }

    const token = await getAccessToken();
    if (!token) {
      return envelope(401, 'Missing or invalid access token', 'UNAUTHENTICATED');
    }

    if (!opts.permission && !opts.requireAuth) {
      return envelope(403, 'Route has no authorization annotation', 'FORBIDDEN');
    }

    let session: LaravelSession;
    try {
      session = await fetchLaravelSession(token);
    } catch (error) {
      if (error instanceof LaravelError && error.status === 401) {
        return envelope(401, 'Missing or invalid access token', 'UNAUTHENTICATED');
      }
      if (error instanceof LaravelError) {
        return envelope(error.status >= 500 ? 502 : error.status, error.message, error.code);
      }
      throw error;
    }

    if (opts.permission && !can(session.permissions, opts.permission)) {
      return envelope(403, `Missing required permission: ${opts.permission}`, 'FORBIDDEN');
    }

    return run(handler, req, ctx, toUser(session));
  };
}
