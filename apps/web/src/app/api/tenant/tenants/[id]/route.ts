/**
 * `GET /api/tenant/tenants/:id` — get a tenant by id.
 * `PATCH /api/tenant/tenants/:id` — update a tenant (name/status).
 * `DELETE /api/tenant/tenants/:id` — soft-delete a tenant.
 *
 * Mirrors `tenants.controller.ts`'s `findOne`/`update`/`remove` routes
 * (`settings.tenant.read` / `settings.tenant.update` / `platform.tenant.delete`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, noContent, ok } from '@/server/tenant/http';
import {
  getTenantById,
  removeTenant,
  updateTenant,
  type UpdateTenantInput,
} from '@/server/tenant/tenants/tenants.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const tenant = await getTenantById(id);
    return ok(tenant);
  } catch (error) {
    return fail(error);
  }
}

async function handlePatch(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateTenantInput;
    const tenant = await updateTenant(id, body);
    return ok(tenant, 'Tenant updated');
  } catch (error) {
    return fail(error);
  }
}

async function handleDelete(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    await removeTenant(id);
    return noContent();
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const PATCH = withAuth(handlePatch, { permission: 'settings.tenant.update' });
export const DELETE = withAuth(handleDelete, { permission: 'platform.tenant.delete' });
