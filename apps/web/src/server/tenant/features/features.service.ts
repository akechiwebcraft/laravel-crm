/**
 * Ported from
 * `services/tenant-service/src/modules/features/{features.service.ts,features.controller.ts}`.
 * `TenantFeature` — per-tenant feature toggles, distinct from the global
 * `FeatureFlag`/`License` system (a different, not-yet-ported service).
 */
import { Prisma, type TenantFeature } from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { NotFoundError, ValidationError } from '../errors';
import { assertTenantExists, FEATURE_KEY_PATTERN, requireUuid } from '../validation';

export interface UpsertFeatureInput {
  key: string;
  enabled: boolean;
  config?: Record<string, unknown>;
}

function validateKey(key: string): void {
  if (typeof key !== 'string' || key.length > 120 || !FEATURE_KEY_PATTERN.test(key)) {
    throw new ValidationError(
      'key must be lowercase alphanumeric separated by . _ or - (max 120 chars)',
      'key',
    );
  }
}

export async function listFeatures(tenantId: string): Promise<TenantFeature[]> {
  requireUuid(tenantId, 'tenantId');
  return prisma.tenantFeature.findMany({
    where: { tenantId },
    orderBy: { key: 'asc' },
  });
}

export async function upsertFeature(
  tenantId: string,
  input: UpsertFeatureInput,
): Promise<TenantFeature> {
  validateKey(input.key);
  if (typeof input.enabled !== 'boolean') {
    throw new ValidationError('enabled must be a boolean', 'enabled');
  }
  await assertTenantExists(tenantId);

  const config = (input.config ?? {}) as Prisma.InputJsonValue;
  return prisma.tenantFeature.upsert({
    where: { tenantId_key: { tenantId, key: input.key } },
    update: { enabled: input.enabled, config },
    create: { tenantId, key: input.key, enabled: input.enabled, config },
  });
}

export async function removeFeature(tenantId: string, key: string): Promise<void> {
  requireUuid(tenantId, 'tenantId');
  const feature = await prisma.tenantFeature.findUnique({
    where: { tenantId_key: { tenantId, key } },
  });
  if (!feature) {
    throw new NotFoundError(`Feature "${key}" not found for tenant ${tenantId}`);
  }
  await prisma.tenantFeature.delete({
    where: { tenantId_key: { tenantId, key } },
  });
}
