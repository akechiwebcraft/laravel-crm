/**
 * Token issuance/rotation/revocation, ported from
 * services/identity-service/src/modules/auth/services/token.service.ts as
 * plain async functions over the shared `prisma` client (no NestJS
 * PrismaService wrapper). Reuse-detection and the absolute-session-lifetime
 * cap (doc 08) are preserved verbatim.
 *
 * The mint-time `permVersion` lookup previously went over HTTP to
 * authorization-service via perm-version.client.ts; it now calls
 * ../../authorization/grants.ts#resolveGrants directly (same process, no
 * network hop) and keeps the same "never fail token minting on a lookup
 * hiccup" fail-soft behavior — errors resolve to `permVersion: undefined`.
 *
 * Env vars (add to apps/web/.env.local.example):
 *   JWT_REFRESH_TTL - refresh token lifetime in seconds (default 2592000 / 30 days)
 */
import { randomUUID } from 'node:crypto';
import { prisma } from '@rocketcrm/db';
import type { RefreshToken, User } from '@rocketcrm/db';
import { signAccessToken, accessTokenTtlSeconds } from './jwt';
import { generateOpaqueToken, sha256 } from './crypto';
import { resolveGrants } from '../../authorization/grants';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  tokenType: 'Bearer';
  /** Grant version at mint time; omitted when the lookup failed. */
  permVersion?: number;
}

export interface IssueContext {
  sessionId: string;
  ip?: string;
  userAgent?: string;
  /** Reuse an existing rotation family (set when rotating). */
  familyId?: string;
}

/** Thrown by `rotate()` on any invalid/reused/expired refresh token or session. */
export class TokenError extends Error {
  readonly status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = 'TokenError';
    this.status = status;
  }
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Refresh token lifetime in seconds. */
export function refreshTokenTtlSeconds(): number {
  return intEnv('JWT_REFRESH_TTL', 2_592_000);
}

/** Issue a new access + refresh pair, persisting the refresh token hash. */
export async function issuePair(user: User, ctx: IssueContext): Promise<TokenPair> {
  const refreshTtl = refreshTokenTtlSeconds();
  const rawRefresh = generateOpaqueToken();
  const familyId = ctx.familyId ?? randomUUID();
  const expiresAt = new Date(Date.now() + refreshTtl * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      sessionId: ctx.sessionId,
      familyId,
      tokenHash: sha256(rawRefresh),
      expiresAt,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    },
  });

  let permVersion: number | undefined;
  try {
    const grants = await resolveGrants(user.id, user.tenantId);
    permVersion = grants.permVersion;
  } catch {
    // Token minting must never fail on a grants-resolution hiccup — the
    // claim is simply omitted and guards fall back to a live cache lookup.
    permVersion = undefined;
  }

  return {
    accessToken: signAccessToken(user, ctx.sessionId, permVersion),
    refreshToken: rawRefresh,
    expiresIn: accessTokenTtlSeconds(),
    tokenType: 'Bearer',
    ...(permVersion !== undefined ? { permVersion } : {}),
  };
}

/**
 * Rotate a refresh token. Detects reuse of an already-rotated token: if the
 * presented token was previously replaced or revoked, the entire family is
 * revoked (assume compromise) and the request is rejected.
 */
export async function rotate(
  rawRefresh: string,
  ctx: { ip?: string; userAgent?: string },
): Promise<{ user: User; pair: TokenPair; sessionId: string }> {
  const tokenHash = sha256(rawRefresh);
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record) {
    throw new TokenError('Invalid refresh token');
  }

  if (record.revokedAt || record.replacedById) {
    // Token reuse detected — revoke the whole family defensively.
    console.warn(
      `[tokens] refresh token reuse detected for user ${record.userId} (family ${record.familyId})`,
    );
    await revokeFamily(record.familyId);
    throw new TokenError('Refresh token has already been used');
  }

  if (record.expiresAt.getTime() <= Date.now()) {
    throw new TokenError('Refresh token expired');
  }

  // Absolute session cap: rotation slides refresh-token expiry, but never
  // past the session's own lifetime (set from the tenant policy at login). A
  // revoked or expired session cannot mint fresh tokens.
  if (record.sessionId) {
    const session = await prisma.userSession.findUnique({
      where: { id: record.sessionId },
      select: { revokedAt: true, expiresAt: true },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new TokenError('Session has expired');
    }
  }

  const sessionId = record.sessionId ?? (await fallbackSession(record));
  // Refresh activity is the service-side proxy for "last seen" on a device.
  await prisma.userSession.updateMany({
    where: { id: sessionId },
    data: { lastSeenAt: new Date() },
  });

  const pair = await issuePair(record.user, {
    sessionId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    familyId: record.familyId,
  });

  // Mark the old token as replaced by the newly created one.
  const replacement = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(pair.refreshToken) },
    select: { id: true },
  });
  await prisma.refreshToken.update({
    where: { id: record.id },
    data: { revokedAt: new Date(), replacedById: replacement?.id },
  });

  return { user: record.user, pair, sessionId };
}

/** Revoke the refresh token matching the presented raw token (logout). */
export async function revokeByRawToken(rawRefresh: string): Promise<void> {
  const tokenHash = sha256(rawRefresh);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeFamily(familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllForUser(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function fallbackSession(record: RefreshToken): Promise<string> {
  // Defensive: legacy tokens without a session get a new one bound to them.
  const session = await prisma.userSession.create({
    data: {
      userId: record.userId,
      ip: record.ip ?? undefined,
      userAgent: record.userAgent ?? undefined,
      expiresAt: record.expiresAt,
    },
  });
  return session.id;
}
