/**
 * `POST /api/tenant/tenants/:id/domains/:domainId/primary` — mark a domain as
 * the tenant's primary domain. Mirrors `domains.controller.ts`'s `setPrimary`
 * route (`settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { setPrimaryDomain } from '@/server/tenant/domains/domains.service';

interface Params {
  params: Promise<{ id: string; domainId: string }>;
}

async function handlePost(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id, domainId } = await context.params;
    const domain = await setPrimaryDomain(id, domainId);
    return ok(domain, 'Primary domain updated');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'settings.tenant.update' });
