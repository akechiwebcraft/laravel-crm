/**
 * `POST /api/tenant/tenants/:id/domains/:domainId/recheck` — re-trigger DNS
 * verification (alias for `verify`, kept for clarity — same as the source's
 * `domains.controller.ts`'s `recheck` route, `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { verifyDomain } from '@/server/tenant/domains/domains.service';

interface Params {
  params: Promise<{ id: string; domainId: string }>;
}

async function handlePost(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id, domainId } = await context.params;
    const domain = await verifyDomain(id, domainId);
    return ok(domain, 'Domain verification rechecked');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'settings.tenant.update' });
