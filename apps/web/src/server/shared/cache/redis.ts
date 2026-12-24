/**
 * Upstash Redis client wrapper (REST-based — no persistent TCP connection, so
 * it's safe across serverless cold starts). Backs the grants cache, replacing
 * the in-process LRU from packages/authz/src/grants-cache.ts, which doesn't
 * survive separate serverless invocations (collapse-plan Phase 0's
 * "Auth/Authz Port" rationale).
 *
 * Env vars (already documented in apps/web/.env.local.example):
 *   UPSTASH_REDIS_REST_URL
 *   UPSTASH_REDIS_REST_TOKEN
 */
import { Redis } from '@upstash/redis';

let client: Redis | null | undefined;

function getClient(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}

/**
 * Cache-aside helper: return the cached value for `key` if present, otherwise
 * compute it, store it for `ttlSeconds`, and return it. Fails open to a live
 * `compute()` whenever Redis is unconfigured or unreachable — a cache outage
 * must never break the request it's only trying to speed up.
 */
export async function getCached<T>(
  key: string,
  ttlSeconds: number,
  compute: () => Promise<T>,
): Promise<T> {
  const redis = getClient();
  if (!redis) return compute();

  try {
    const cached = await redis.get<T>(key);
    if (cached !== null && cached !== undefined) return cached;
  } catch {
    // Redis unreachable — fall through to a live compute below.
  }

  const value = await compute();
  try {
    await redis.set(key, value, { ex: ttlSeconds });
  } catch {
    // Best-effort cache write; the response is already correct without it.
  }
  return value;
}
