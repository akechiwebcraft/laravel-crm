/**
 * `POST /api/tenant/tenants/:id/archive` — archive a tenant (read-only export
 * window before scheduled deletion). Mirrors `tenants.controller.ts`'s
 * `archive` route (`platform.tenant.archive`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { archiveTenant } from '@/server/tenant/tenants/tenants.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handlePost(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const tenant = await archiveTenant(id);
    return ok(tenant, 'Tenant archived');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'platform.tenant.archive' });
