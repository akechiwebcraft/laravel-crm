/**
 * `GET /api/tenant/tenants/resolve?domain=...` or `?slug=...` — resolve a
 * tenant by domain or slug into its full bootstrap payload
 * (settings/branding/subscription/enabled-features/domains).
 *
 * Deliberately `@Public()` in the source
 * (`services/tenant-service/src/modules/tenants/tenants.controller.ts`'s
 * `resolve` route) and stays that way here: this is what the old gateway
 * called *before* a tenant/session was known, so it must not go through
 * `withAuth`. For the narrower, faster lookup that `proxy.ts`/`withAuth`
 * themselves need to bootstrap trust in the first place, see
 * `src/server/tenant/resolve.ts`'s `resolveTenantBySlugOrDomain` instead —
 * this route is for callers that already know they want the full payload
 * (e.g. an authenticated app boot sequence resolving its own tenant).
 *
 * Uses `withAuth(..., { public: true })` rather than a bare export so this
 * route still gets the wrapper's audit-log coverage, matching the source's
 * `@Public()` decorator (which still passed through the same guard
 * pipeline, just without a permission check) instead of bypassing the
 * BFF's request handling entirely.
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import { fail, ok } from '@/server/tenant/http';
import { resolveTenantBootstrap } from '@/server/tenant/tenants/tenants.service';

async function handleGet(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tenant = await resolveTenantBootstrap({
      domain: searchParams.get('domain') ?? undefined,
      slug: searchParams.get('slug') ?? undefined,
    });
    return ok(tenant);
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { public: true });
