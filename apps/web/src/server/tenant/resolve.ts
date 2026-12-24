/**
 * Standalone, auth-independent tenant resolution.
 *
 * This is the chicken-and-egg case: `proxy.ts` and `withAuth` itself need to
 * figure out which tenant a request belongs to *before* any auth/permission
 * check can run (the tenant id feeds `x-tenant-id` stamping and, later,
 * per-tenant suspension checks). It therefore takes no dependency on
 * `withAuth` and must not — nothing here is permission-gated.
 *
 * Ported from two sources:
 *  - `services/tenant-service/src/modules/tenants/tenants.service.ts`'s
 *    `resolve()` — the domain/slug lookup query logic (the `@Public()`
 *    `GET /tenants/resolve` route). That method returns the *full bootstrap
 *    payload* (settings/branding/subscription/features/domains included) for
 *    the old gateway to hand to business services; this function is the
 *    narrower, faster lookup proxy.ts actually needs up front — see
 *    `./tenants/tenants.service.ts`'s `resolveTenantBootstrap()` for the full
 *    payload version, exposed at `GET /api/tenant/tenants/resolve`.
 *  - `apps/gateway/src/middleware/gateway.middleware.ts`'s private
 *    `tenantHint()` — the Host-header heuristic for turning a raw request
 *    host into a slug or domain hint: an explicit `x-tenant-slug` /
 *    `x-tenant-domain` header wins; otherwise a 3+ label host whose first
 *    label isn't "www" is treated as `<slug>.<platform-base-domain>`
 *    (e.g. "acme.rocketcrm.com" -> slug "acme"); anything else is treated as
 *    a literal registered custom domain. That header-splitting lives in
 *    proxy.ts (not ported here — this function takes the single resolved
 *    string, mirroring only the *value* heuristic, not the header plumbing).
 *
 * NOT ported: `apps/gateway/src/tenant/tenant-resolver.service.ts`'s and
 * `tenant-status-cache.ts`'s in-memory `Map`-based TTL caching — that's a
 * later wiring task once `apps/web/src/server/shared/cache/redis.ts` exists
 * (Upstash-Redis-backed, per the collapse plan's Phase 0 §2), not something
 * to reintroduce as a per-process cache in a serverless deployment. The
 * fail-open behavior on lookup error (`tenant-status-cache.ts`'s `catch`)
 * belongs to that Redis-backed status check, not to this resolver: a failed
 * *resolution* (unknown tenant) is a real "no tenant" result — this function
 * simply returns `null` when nothing matches, same as a DB miss.
 */
import { prisma } from '@rocketcrm/db';
import type { TenantStatus } from '@rocketcrm/db';

export interface ResolvedTenant {
  id: string;
  slug: string;
  status: TenantStatus;
}

const SELECT = { id: true, slug: true, status: true } as const;

async function findBySlug(slug: string): Promise<ResolvedTenant | null> {
  if (!slug) return null;
  return prisma.tenant.findFirst({ where: { deletedAt: null, slug }, select: SELECT });
}

async function findByDomain(domain: string): Promise<ResolvedTenant | null> {
  if (!domain) return null;
  return prisma.tenant.findFirst({
    where: { deletedAt: null, domains: { some: { domain } } },
    select: SELECT,
  });
}

/**
 * Resolve a tenant from either a bare slug (e.g. "acme") or a request host
 * (e.g. "acme.rocketcrm.com" or a verified custom domain such as
 * "portal.acme-corp.com"). Returns `null` on no match or malformed input —
 * callers decide how to react (this mirrors the old gateway's fail-open
 * "unresolved tenant" path, not a hard error).
 */
export async function resolveTenantBySlugOrDomain(
  hostOrSlug: string,
): Promise<ResolvedTenant | null> {
  const raw = hostOrSlug?.trim().toLowerCase();
  if (!raw) return null;

  // Strip a port, if present (Host headers may include one, e.g. "localhost:3100").
  const host = raw.split(':')[0];
  const labels = host.split('.').filter(Boolean);

  if (labels.length <= 1) {
    // No dots at all — this is a bare slug, not a hostname.
    return findBySlug(host);
  }

  if (labels.length >= 3 && labels[0] !== 'www') {
    // Subdomain pattern <slug>.<platform-base-domain...>, per
    // GatewayMiddleware.tenantHint(). Try the slug first.
    const bySlug = await findBySlug(labels[0]);
    if (bySlug) return bySlug;
  }

  // Fall back to (or, for a bare 2-label host, go straight to) a literal
  // registered custom domain match.
  return findByDomain(host);
}
