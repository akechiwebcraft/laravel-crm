/**
 * `DELETE /api/tenant/tenants/:id/domains/:domainId` — remove a domain.
 * Mirrors `domains.controller.ts`'s `remove` route (`settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, noContent } from '@/server/tenant/http';
import { removeDomain } from '@/server/tenant/domains/domains.service';

interface Params {
  params: Promise<{ id: string; domainId: string }>;
}

async function handleDelete(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id, domainId } = await context.params;
    await removeDomain(id, domainId);
    return noContent();
  } catch (error) {
    return fail(error);
  }
}

export const DELETE = withAuth(handleDelete, { permission: 'settings.tenant.update' });
