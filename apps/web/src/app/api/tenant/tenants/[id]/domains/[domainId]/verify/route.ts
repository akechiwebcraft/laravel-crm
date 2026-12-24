/**
 * `POST /api/tenant/tenants/:id/domains/:domainId/verify` — verify domain
 * ownership via the DNS TXT challenge. Mirrors `domains.controller.ts`'s
 * `verify` route (`settings.tenant.update`).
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
    return ok(domain, 'Domain verified');
  } catch (error) {
    return fail(error);
  }
}

export const POST = withAuth(handlePost, { permission: 'settings.tenant.update' });
