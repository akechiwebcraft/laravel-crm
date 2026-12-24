/**
 * Ported from
 * `services/tenant-service/src/modules/subscriptions/{subscriptions.service.ts,subscriptions.controller.ts}`.
 * This tenant's own `TenantSubscription` record (plan/status/seats/quota) —
 * NOT billing-service's full billing/invoicing system, which is a separate,
 * later-phase domain; kept to what tenant-service itself owns.
 */
import type { SubscriptionPlan, TenantSubscription, TenantSubscriptionStatus } from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { NotFoundError, ValidationError } from '../errors';
import { assertTenantExists, requireUuid } from '../validation';

export interface UpdateSubscriptionInput {
  plan?: SubscriptionPlan;
  status?: TenantSubscriptionStatus;
  seats?: number;
  storageQuotaMb?: number;
  trialEndsAt?: Date;
  currentPeriodEnd?: Date;
}

function validate(input: UpdateSubscriptionInput): void {
  if (input.seats !== undefined) {
    if (!Number.isInteger(input.seats) || input.seats < 1 || input.seats > 100000) {
      throw new ValidationError('seats must be an integer between 1 and 100000', 'seats');
    }
  }
  if (input.storageQuotaMb !== undefined) {
    if (!Number.isInteger(input.storageQuotaMb) || input.storageQuotaMb < 0) {
      throw new ValidationError('storageQuotaMb must be a non-negative integer', 'storageQuotaMb');
    }
  }
}

export async function getSubscription(tenantId: string): Promise<TenantSubscription> {
  requireUuid(tenantId, 'tenantId');
  const subscription = await prisma.tenantSubscription.findUnique({ where: { tenantId } });
  if (!subscription) {
    throw new NotFoundError(`Subscription for tenant ${tenantId} not found`);
  }
  return subscription;
}

export async function updateSubscription(
  tenantId: string,
  input: UpdateSubscriptionInput,
): Promise<TenantSubscription> {
  validate(input);
  await assertTenantExists(tenantId);
  return prisma.tenantSubscription.upsert({
    where: { tenantId },
    update: { ...input },
    create: { tenantId, ...input },
  });
}
