/**
 * `POST /api/tenant/tenants/:id/resume` — resume a suspended tenant. Mirrors
 * `tenants.controller.ts`'s `resume` route (`platform.tenant.suspend` — the
 * original service guards resume with the same permission as suspend).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { resumeTenant } from '@/server/tenant/tenants/tenants.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handlePost(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const tenant = await resumeTenant(id);
    return ok(tenant, 'Tenant resumed');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'platform.tenant.suspend' });
