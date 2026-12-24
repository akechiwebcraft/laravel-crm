/**
 * Ported from
 * `services/tenant-service/src/modules/settings/{settings.service.ts,settings.controller.ts}`.
 * `TenantSettings` (locale/timezone/dateFormat/currency + a free-form
 * `custom` JSON bag) read/write.
 */
import { Prisma, type TenantSettings } from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { NotFoundError, ValidationError } from '../errors';
import { assertTenantExists, requireUuid } from '../validation';

export interface UpdateSettingsInput {
  locale?: string;
  timezone?: string;
  dateFormat?: string;
  currency?: string;
  custom?: Record<string, unknown>;
}

function validate(input: UpdateSettingsInput): void {
  if (input.locale !== undefined && input.locale.length > 35) {
    throw new ValidationError('locale must be at most 35 characters', 'locale');
  }
  if (input.timezone !== undefined && input.timezone.length > 64) {
    throw new ValidationError('timezone must be at most 64 characters', 'timezone');
  }
  if (input.dateFormat !== undefined && input.dateFormat.length > 32) {
    throw new ValidationError('dateFormat must be at most 32 characters', 'dateFormat');
  }
  if (input.currency !== undefined && input.currency.length > 3) {
    throw new ValidationError('currency must be at most 3 characters', 'currency');
  }
}

export async function getSettings(tenantId: string): Promise<TenantSettings> {
  requireUuid(tenantId, 'tenantId');
  const settings = await prisma.tenantSettings.findUnique({ where: { tenantId } });
  if (!settings) {
    throw new NotFoundError(`Settings for tenant ${tenantId} not found`);
  }
  return settings;
}

export async function updateSettings(
  tenantId: string,
  input: UpdateSettingsInput,
): Promise<TenantSettings> {
  validate(input);
  await assertTenantExists(tenantId);

  const data = {
    locale: input.locale,
    timezone: input.timezone,
    dateFormat: input.dateFormat,
    currency: input.currency,
    ...(input.custom !== undefined ? { custom: input.custom as Prisma.InputJsonValue } : {}),
  };

  return prisma.tenantSettings.upsert({
    where: { tenantId },
    update: data,
    create: { tenantId, ...data },
  });
}
