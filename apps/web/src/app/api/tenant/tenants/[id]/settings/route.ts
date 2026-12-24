/**
 * `GET /api/tenant/tenants/:id/settings` — get tenant settings.
 * `PATCH /api/tenant/tenants/:id/settings` — update tenant settings.
 * Mirrors `services/tenant-service/src/modules/settings/settings.controller.ts`
 * (`settings.tenant.read` / `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { getSettings, updateSettings, type UpdateSettingsInput } from '@/server/tenant/settings/settings.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const settings = await getSettings(id);
    return ok(settings);
  } catch (error) {
    return fail(error);
  }
}

async function handlePatch(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateSettingsInput;
    const settings = await updateSettings(id, body);
    return ok(settings, 'Settings updated');
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const PATCH = withAuth(handlePatch, { permission: 'settings.tenant.update' });
