/**
 * Caches resolveGrants() behind Upstash Redis. The cache key embeds the
 * user's CURRENT grant version, so a role/override/delegation change that
 * bumps the version is invalidated for free — the next request's key simply
 * misses instead of requiring an active cache-busting push (collapse plan
 * Phase 0's "cache key includes permVersion" design).
 */
import { getCached } from '../shared/cache/redis';
import { resolveGrants, getGrantVersion, type ResolvedGrants } from './grants';

/** Within the plan's specified 30-60s window. */
const GRANTS_CACHE_TTL_SECONDS = 45;

/**
 * Resolve a user's grants, cached for GRANTS_CACHE_TTL_SECONDS. The version
 * lookup itself is always live (cheap: two small indexed rows) so the cache
 * key is never stale — only the (expensive) full role/override/delegation
 * resolution behind it is cached.
 */
export async function getCachedGrants(userId: string, tenantId: string): Promise<ResolvedGrants> {
  const permVersion = await getGrantVersion(tenantId, userId);
  const key = `grants:${userId}:${tenantId}:${permVersion}`;
  return getCached(key, GRANTS_CACHE_TTL_SECONDS, () => resolveGrants(userId, tenantId));
}
