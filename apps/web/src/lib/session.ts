/**
 * Server-side session handling. Tokens live in httpOnly cookies and never reach
 * the browser's JS — the classic Backend-For-Frontend pattern. The browser only
 * ever learns the non-sensitive {@link SessionUser} via GET /api/auth/session.
 *
 * The active organization / tenant / workspace *selection* is stored in
 * non-httpOnly cookies: it is not a secret, the shell reads it on the client to
 * render the switchers without a round-trip, and the BFF reads it to stamp the
 * active-context headers it forwards to the gateway.
 */
import { cookies } from 'next/headers';
import { serverEnv } from './env';
import type { SessionUser, TokenPair } from './types';

export const COOKIE = {
  access: 'rc_access',
  refresh: 'rc_refresh',
  /**
   * Display-only snapshot of {@link SessionUser} (name, roles, permission
   * list) for the shell to render without a round-trip. httpOnly — client JS
   * cannot read it directly, only via GET /api/auth/session — but it is a
   * CACHE, not a security boundary: it can lag a live permVersion bump (doc
   * 08 detects and refreshes the drift) and must never be trusted by any
   * server-side authorization check. Every business-service call is
   * re-authorized from scratch by the gateway/authz stack (doc 02/03); this
   * cookie only controls what buttons/nav items render.
   */
  user: 'rc_user',
  org: 'rc_org',
  tenant: 'rc_tenant',
  workspace: 'rc_workspace',
  /** Last-activity marker (doc 08) — server-authoritative idle-timeout clock. */
  activity: 'rc_activity',
} as const;

/**
 * Session payload format version. Bump when the stored SessionUser's shape or
 * semantics change incompatibly — e.g. the v2 permission-key dialect migration
 * (`resource:action` → catalog `module.resource.action`). Sessions written
 * under an older version are treated as signed out so the user re-authenticates
 * and picks up grants in the current format.
 */
export const SESSION_VERSION = 2;

/** Secret, server-only credential cookies. */
const secretCookie = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: serverEnv.isProduction,
  path: '/',
};

/** Non-secret selection cookies the client may read. */
const selectionCookie = {
  httpOnly: false,
  sameSite: 'lax' as const,
  secure: serverEnv.isProduction,
  path: '/',
  maxAge: 60 * 60 * 24 * 30,
};

/** Persist a freshly issued token pair + user profile into httpOnly cookies. */
export async function writeSession(tokens: TokenPair, user: SessionUser): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE.access, tokens.accessToken, { ...secretCookie, maxAge: tokens.expiresIn });
  // Refresh token outlives the access token; cap it at 30 days.
  jar.set(COOKIE.refresh, tokens.refreshToken, { ...secretCookie, maxAge: 60 * 60 * 24 * 30 });
  jar.set(COOKIE.user, JSON.stringify({ ...user, sv: SESSION_VERSION }), {
    ...secretCookie,
    maxAge: 60 * 60 * 24 * 30,
  });
  jar.set(COOKIE.activity, String(Date.now()), { ...secretCookie, maxAge: 60 * 60 * 24 * 30 });
}

/** Replace just the tokens after a silent refresh (user profile is unchanged). */
export async function rotateTokens(tokens: TokenPair): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE.access, tokens.accessToken, { ...secretCookie, maxAge: tokens.expiresIn });
  jar.set(COOKIE.refresh, tokens.refreshToken, { ...secretCookie, maxAge: 60 * 60 * 24 * 30 });
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  for (const name of Object.values(COOKIE)) jar.delete(name);
}

export async function getAccessToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE.access)?.value;
}

export async function getRefreshToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE.refresh)?.value;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(COOKIE.user)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SessionUser & { sv?: number };
    if (parsed.sv !== SESSION_VERSION) return null;
    delete parsed.sv;
    return parsed;
  } catch {
    return null;
  }
}

/** Rewrite the session user cookie in place (doc 08 permVersion-drift refresh). */
export async function rewriteSessionUser(patch: Partial<SessionUser>): Promise<void> {
  const current = await getSessionUser();
  if (!current) return;
  const jar = await cookies();
  jar.set(
    COOKIE.user,
    JSON.stringify({ ...current, ...patch, sv: SESSION_VERSION }),
    { ...secretCookie, maxAge: 60 * 60 * 24 * 30 },
  );
}

/** Milliseconds since epoch of the last recorded activity, or null if unset. */
export async function getLastActivity(): Promise<number | null> {
  const raw = (await cookies()).get(COOKIE.activity)?.value;
  if (!raw) return null;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Slide the idle-timeout clock forward to now. */
export async function touchActivity(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE.activity, String(Date.now()), { ...secretCookie, maxAge: 60 * 60 * 24 * 30 });
}

// --- Active context selection -------------------------------------------------

export interface ActiveSelection {
  organizationId: string | null;
  tenantId: string | null;
  workspaceId: string | null;
}

export async function getActiveSelection(): Promise<ActiveSelection> {
  const jar = await cookies();
  return {
    organizationId: jar.get(COOKIE.org)?.value ?? null,
    tenantId: jar.get(COOKIE.tenant)?.value ?? null,
    workspaceId: jar.get(COOKIE.workspace)?.value ?? null,
  };
}

export async function setActiveSelection(selection: Partial<ActiveSelection>): Promise<void> {
  const jar = await cookies();
  if (selection.organizationId !== undefined && selection.organizationId !== null) {
    jar.set(COOKIE.org, selection.organizationId, selectionCookie);
  }
  if (selection.tenantId !== undefined && selection.tenantId !== null) {
    jar.set(COOKIE.tenant, selection.tenantId, selectionCookie);
  }
  if (selection.workspaceId !== undefined && selection.workspaceId !== null) {
    jar.set(COOKIE.workspace, selection.workspaceId, selectionCookie);
  }
}
