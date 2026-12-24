/**
 * `GET /api/tenant/tenants/:id/subscription` — get tenant subscription.
 * `PATCH /api/tenant/tenants/:id/subscription` — update tenant subscription
 * (plan, status, seats, quota). Mirrors
 * `services/tenant-service/src/modules/subscriptions/subscriptions.controller.ts`
 * (`settings.tenant.read` / `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import {
  getSubscription,
  updateSubscription,
  type UpdateSubscriptionInput,
} from '@/server/tenant/subscriptions/subscriptions.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const subscription = await getSubscription(id);
    return ok(subscription);
  } catch (error) {
    return fail(error);
  }
}

async function handlePatch(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as UpdateSubscriptionInput;
    const subscription = await updateSubscription(id, body);
    return ok(subscription, 'Subscription updated');
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const PATCH = withAuth(handlePatch, { permission: 'settings.tenant.update' });
