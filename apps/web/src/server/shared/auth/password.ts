/**
 * Argon2id password hashing, ported from
 * services/identity-service/src/modules/auth/services/password.service.ts.
 * Same algorithm + cost parameters (so any hash migrated from the old DB
 * stays verifiable), just called directly instead of through a NestJS
 * ConfigService-backed provider.
 *
 * Env vars (add to apps/web/.env.local.example; all optional — defaults
 * match the source service's):
 *   ARGON2_MEMORY_COST  - KiB (default 19456)
 *   ARGON2_TIME_COST    - iterations (default 2)
 *   ARGON2_PARALLELISM  - threads (default 1)
 */
import { hash, verify } from '@node-rs/argon2';

// @node-rs/argon2's `Algorithm` is a `const enum`, which isolatedModules
// (required by Next.js's per-file SWC transpilation, set in
// apps/web/tsconfig.json) cannot inline across a module boundary — importing
// it fails with TS2748. Its numeric value is stable (part of the package's
// public d.ts, reproduced in the source comment below) so it's inlined here
// instead of imported.
const ARGON2ID = 2; // Algorithm.Argon2id

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function options() {
  return {
    algorithm: ARGON2ID,
    memoryCost: intEnv('ARGON2_MEMORY_COST', 19456),
    timeCost: intEnv('ARGON2_TIME_COST', 2),
    parallelism: intEnv('ARGON2_PARALLELISM', 1),
  };
}

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, options());
}

export async function verifyPassword(storedHash: string, plain: string): Promise<boolean> {
  try {
    return await verify(storedHash, plain);
  } catch {
    // Malformed hash, etc. — treat as a non-match rather than leaking errors.
    return false;
  }
}
