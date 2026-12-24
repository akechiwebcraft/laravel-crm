/**
 * `POST /api/tenant/tenants/:id/suspend` — suspend a tenant (users see a
 * suspension page; data intact). Mirrors `tenants.controller.ts`'s `suspend`
 * route (`platform.tenant.suspend`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { suspendTenant } from '@/server/tenant/tenants/tenants.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handlePost(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { reason: string };
    const tenant = await suspendTenant(id, body.reason);
    return ok(tenant, 'Tenant suspended');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'platform.tenant.suspend' });
