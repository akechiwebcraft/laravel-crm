/**
 * Opaque-secret hashing/generation, ported verbatim from
 * services/identity-service/src/modules/auth/services/crypto.util.ts (only
 * the pieces tokens.ts needs — refresh tokens use sha256 lookup hashing plus
 * a high-entropy random opaque value, same as before).
 */
import { createHash, randomBytes } from 'node:crypto';

/**
 * Deterministic hash for opaque secrets (refresh tokens here). Deterministic
 * so the record can be looked up by hash; the raw secret is high-entropy so a
 * plain SHA-256 is appropriate (unlike passwords, which use Argon2id — see
 * ./password.ts).
 */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Generate a URL-safe, high-entropy random token (default 48 bytes). */
export function generateOpaqueToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url');
}
