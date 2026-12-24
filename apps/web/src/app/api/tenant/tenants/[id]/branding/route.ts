/**
 * `GET /api/tenant/tenants/:id/branding` — get tenant branding.
 * `PATCH /api/tenant/tenants/:id/branding` — update tenant branding.
 * Mirrors `services/tenant-service/src/modules/branding/branding.controller.ts`
 * (`settings.tenant.read` / `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { getBranding, updateBranding, type UpdateBrandingInput } from '@/server/tenant/branding/branding.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const branding = await getBranding(id);
    return ok(branding);
  } catch (error) {
    return fail(error);
  }
}

async function handlePatch(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateBrandingInput;
    const branding = await updateBranding(id, body);
    return ok(branding, 'Branding updated');
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const PATCH = withAuth(handlePatch, { permission: 'settings.tenant.update' });
