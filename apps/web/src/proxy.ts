/**
 * Edge gate (Next 16 "proxy" convention, formerly middleware.ts) for the
 * merged app. Replaces the three near-identical proxy.ts files that used to
 * live in apps/{portal,admin,customer} — see collapse plan Phase 1.
 *
 * Composes two middlewares in order:
 *   1. Authentication — cookie-presence gate, redirects to the branch's own
 *      /{portal,admin,app}/login. Marketing routes are always public.
 *   2. RBAC           — route permission gate, rewrites to the branch's own
 *      /{portal,admin,app}/403 when denied.
 *
 * Both are UX-level guards; real enforcement lives in
 * src/server/shared/auth/with-auth.ts on every API route.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { authenticate } from '@/lib/middleware/auth';
import { authorize } from '@/lib/middleware/rbac';

export default function proxy(req: NextRequest): NextResponse {
  // 1. Authentication.
  const { redirect, user } = authenticate(req);
  if (redirect) return redirect;

  // 2. RBAC (only meaningful for authenticated users on guarded routes).
  const denied = authorize(req, user);
  if (denied) return denied;

  return NextResponse.next();
}

export const config = {
  // Run on everything except API routes, Next internals and static files.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
