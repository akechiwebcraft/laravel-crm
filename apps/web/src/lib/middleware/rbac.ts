/**
 * RBAC middleware (Edge runtime) for the merged app.
 *
 * Runs after authentication: for routes that declare a required permission
 * (via src/lib/navigation.ts), it checks the signed-in user's flattened
 * permission set and rewrites to that branch's /403 when access is denied.
 * This is defense in depth — src/server/shared/auth/with-auth.ts re-checks
 * authorization on every API call — but it keeps users out of shells they
 * can't use and avoids dead-end fetches.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { permissionForPath, branchOf } from '@/lib/navigation';
import { can } from '@/lib/rbac';
import type { AppBranch, SessionUser } from '@/lib/types';

function forbiddenPath(branch: AppBranch): string {
  return `/${branch}/403`;
}

/** Decide whether `user` may view `pathname`; returns a rewrite when denied. */
export function authorize(req: NextRequest, user: SessionUser | null): NextResponse | null {
  const { pathname } = req.nextUrl;
  const branch = branchOf(pathname);
  if (!branch) return null; // marketing — nothing to gate

  const denyPath = forbiddenPath(branch);
  if (pathname === denyPath) return null; // the 403 page itself is always allowed

  const required = permissionForPath(pathname);
  if (!required) return null;

  if (user && can(user.permissions, required)) return null;

  const url = req.nextUrl.clone();
  url.pathname = denyPath;
  url.search = '';
  // Rewrite (not redirect) so the URL the user typed is preserved while we
  // show the 403 shell.
  return NextResponse.rewrite(url);
}
