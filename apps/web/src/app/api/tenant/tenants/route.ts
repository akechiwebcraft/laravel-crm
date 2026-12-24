/**
 * `GET /api/tenant/tenants` — list tenants (paginated).
 * `POST /api/tenant/tenants` — create a tenant with default
 * settings/branding/subscription.
 *
 * Thin adapter over `src/server/tenant/tenants/tenants.service.ts`. Mirrors
 * `services/tenant-service/src/modules/tenants/tenants.controller.ts`'s
 * `list`/`create` routes (`@RequirePermission('platform.tenant.read'|'platform.tenant.create')`).
 *
 * `withAuth` is imported from `@/server/shared/auth/with-auth`, landed from
 * the concurrently-running identity/authorization port while this module was
 * being written; handler signature is `(req, ctx, user: AuthenticatedUser)`.
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { createTenant, listTenants, type CreateTenantInput } from '@/server/tenant/tenants/tenants.service';
import type { TenantStatus } from '@rocketcrm/db';

async function handleGet(request: NextRequest, _ctx: unknown, _user: AuthenticatedUser) {
  try {
    const { searchParams } = new URL(request.url);
    const page = searchParams.get('page');
    const pageSize = searchParams.get('pageSize');
    const { items, pagination } = await listTenants({
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      status: (searchParams.get('status') as TenantStatus | null) ?? undefined,
      search: searchParams.get('search') ?? undefined,
      sort: searchParams.get('sort') ?? undefined,
    });
    return ok(items, 'OK', 200, { pagination });
  } catch (error) {
    return fail(error);
  }
}

async function handlePost(request: NextRequest, _ctx: unknown, _user: AuthenticatedUser) {
  try {
    const body = (await request.json()) as CreateTenantInput;
    const tenant = await createTenant(body);
    return ok(tenant, 'Tenant created', 201);
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'platform.tenant.read' });
export const POST = withAuth(handlePost, { permission: 'platform.tenant.create' });
