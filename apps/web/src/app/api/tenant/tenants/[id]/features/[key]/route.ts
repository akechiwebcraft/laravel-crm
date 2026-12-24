/**
 * `DELETE /api/tenant/tenants/:id/features/:key` — delete a feature flag.
 * Mirrors `features.controller.ts`'s `remove` route (`settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, noContent } from '@/server/tenant/http';
import { removeFeature } from '@/server/tenant/features/features.service';

interface Params {
  params: Promise<{ id: string; key: string }>;
}

async function handleDelete(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id, key } = await context.params;
    await removeFeature(id, key);
    return noContent();
  } catch (error) {
    return fail(error);
  }
}

export const DELETE = withAuth(handleDelete, { permission: 'settings.tenant.update' });
