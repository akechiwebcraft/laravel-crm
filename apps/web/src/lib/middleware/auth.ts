/**
 * Authentication middleware (Edge runtime) for the merged app.
 *
 * A UX-level gate based on session-cookie presence: it redirects anonymous
 * users to the branch-appropriate /{portal,admin,app}/login (preserving where
 * they were headed) and bounces already signed-in users away from /login.
 * Token *validity* and real authorization are enforced server-side on every
 * API call by src/server/shared/auth/with-auth.ts — this only decides which
 * shell to render. Marketing routes (no branch prefix) are always public.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, SESSION_VERSION } from '@/lib/session';
import { branchOf } from '@/lib/navigation';
import type { AppBranch, SessionUser } from '@/lib/types';

const DEFAULT_AUTHED_PATH: Record<AppBranch, string> = {
  portal: '/portal/dashboard',
  admin: '/admin/dashboard',
  app: '/app/dashboard',
};

/** Branch-relative public paths that never require a session. */
const PUBLIC_PATHS: Record<AppBranch, Set<string>> = {
  portal: new Set(['/login', '/forgot-password', '/reset-password', '/invitations/accept']),
  admin: new Set(['/login']),
  app: new Set(['/login', '/forgot-password', '/reset-password']),
};

function loginPath(branch: AppBranch): string {
  return `/${branch}/login`;
}

function isPublicPath(branch: AppBranch, pathname: string): boolean {
  const rest = pathname.slice(`/${branch}`.length) || '/';
  return PUBLIC_PATHS[branch].has(rest === '/' ? '/login' : rest) || rest === '/login';
}

/** Read the (possibly httpOnly) session user from the request cookies. */
export function readSessionUser(req: NextRequest): SessionUser | null {
  const raw = req.cookies.get(COOKIE.user)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionUser & { sv?: number };
    // Sessions written under an older payload format are treated as signed
    // out — the redirect to /login re-issues a session in the current format.
    if (parsed.sv !== SESSION_VERSION) return null;
    delete parsed.sv;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthOutcome {
  /** A redirect to perform now, or null to continue the chain. */
  redirect: NextResponse | null;
  /** The authenticated user, when present. */
  user: SessionUser | null;
  /** The branch this request belongs to, or null for marketing/public routes. */
  branch: AppBranch | null;
}

/** Decide whether the request may proceed past authentication. */
export function authenticate(req: NextRequest): AuthOutcome {
  const { pathname } = req.nextUrl;
  const branch = branchOf(pathname);
  const user = readSessionUser(req);

  // Marketing / unrecognized routes: always public, nothing to gate.
  if (!branch) return { redirect: null, user, branch: null };

  const onLoginPage = pathname === loginPath(branch);

  if (!user && !isPublicPath(branch, pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = loginPath(branch);
    if (pathname !== `/${branch}`) url.searchParams.set('next', pathname);
    return { redirect: NextResponse.redirect(url), user: null, branch };
  }

  if (user && onLoginPage) {
    const url = req.nextUrl.clone();
    url.pathname = DEFAULT_AUTHED_PATH[branch];
    url.search = '';
    return { redirect: NextResponse.redirect(url), user, branch };
  }

  return { redirect: null, user, branch };
}
