/**
 * `GET /api/tenant/tenants/:id/features` — list a tenant's feature flags.
 * `PUT /api/tenant/tenants/:id/features` — create or update a feature flag.
 * Mirrors `services/tenant-service/src/modules/features/features.controller.ts`
 * (`settings.tenant.read` / `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { listFeatures, upsertFeature, type UpsertFeatureInput } from '@/server/tenant/features/features.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const features = await listFeatures(id);
    return ok(features);
  } catch (error) {
    return fail(error);
  }
}

async function handlePut(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpsertFeatureInput;
    const feature = await upsertFeature(id, body);
    return ok(feature, 'Feature saved');
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const PUT = withAuth(handlePut, { permission: 'settings.tenant.update' });
