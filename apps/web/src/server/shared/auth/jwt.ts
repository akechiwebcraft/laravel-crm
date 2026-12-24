/**
 * Access-token signing/verification for the merged app's BFF, ported from
 * services/identity-service/src/modules/auth/services/token.service.ts's
 * `AccessTokenClaims` shape and `signAccessToken`. NestJS's `JwtService` was a
 * thin wrapper over the `jsonwebtoken` package, used directly here.
 *
 * Env vars (add to apps/web/.env.local.example):
 *   JWT_ACCESS_SECRET  - HMAC signing secret for access tokens (required)
 *   JWT_ACCESS_TTL     - access token lifetime in seconds (default 900)
 *   JWT_ISSUER         - `iss` claim (default "rocketcrm")
 *   JWT_AUDIENCE       - `aud` claim (default "rocketcrm-web")
 */
import jwt, { type JwtPayload } from 'jsonwebtoken';

/** Same shape as identity-service's AccessTokenClaims. */
export interface AccessTokenClaims {
  sub: string;
  tenantId: string;
  sid: string;
  type: 'ACCESS';
  /**
   * Grant version at mint time. Kept for parity with the source claims shape
   * and for any future BFF-side drift detection (doc 08's pattern); the
   * authoritative freshness check for every request is the live lookup in
   * src/server/authorization/grants-cache.ts, not this claim.
   */
  permVersion?: number;
}

function accessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) {
    throw new Error('Missing required environment variable: JWT_ACCESS_SECRET');
  }
  return secret;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Access token lifetime in seconds. */
export function accessTokenTtlSeconds(): number {
  return intEnv('JWT_ACCESS_TTL', 900);
}

const ISSUER = process.env.JWT_ISSUER ?? 'rocketcrm';
const AUDIENCE = process.env.JWT_AUDIENCE ?? 'rocketcrm-web';

/** Sign a short-lived access JWT for the given user/session. */
export function signAccessToken(
  user: { id: string; tenantId: string },
  sessionId: string,
  permVersion?: number,
): string {
  const claims: AccessTokenClaims = {
    sub: user.id,
    tenantId: user.tenantId,
    sid: sessionId,
    type: 'ACCESS',
    ...(permVersion !== undefined ? { permVersion } : {}),
  };
  return jwt.sign(claims, accessSecret(), {
    expiresIn: accessTokenTtlSeconds(),
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

/** Verify + decode an access token. Returns null on any invalid/expired/malformed token. */
export function verifyAccessToken(token: string): AccessTokenClaims | null {
  try {
    const decoded = jwt.verify(token, accessSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
    }) as JwtPayload | string;

    if (typeof decoded === 'string') return null;
    const { sub, tenantId, sid, type } = decoded as Record<string, unknown>;
    if (
      typeof sub !== 'string' ||
      typeof tenantId !== 'string' ||
      typeof sid !== 'string' ||
      type !== 'ACCESS'
    ) {
      return null;
    }
    const permVersion = typeof decoded.permVersion === 'number' ? decoded.permVersion : undefined;
    return {
      sub,
      tenantId,
      sid,
      type: 'ACCESS',
      ...(permVersion !== undefined ? { permVersion } : {}),
    };
  } catch {
    return null;
  }
}
