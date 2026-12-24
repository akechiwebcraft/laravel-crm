/**
 * Ported from
 * `services/tenant-service/src/modules/branding/{branding.service.ts,branding.controller.ts}`.
 * `TenantBranding` read/write — used by the admin white-label feature.
 */
import type { TenantBranding } from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { NotFoundError, ValidationError } from '../errors';
import { assertTenantExists, EMAIL_PATTERN, HEX_COLOR_PATTERN, requireUuid } from '../validation';

export interface UpdateBrandingInput {
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  emailFromName?: string;
  emailFromEmail?: string;
}

function validate(input: UpdateBrandingInput): void {
  for (const [field, value] of [
    ['primaryColor', input.primaryColor],
    ['secondaryColor', input.secondaryColor],
    ['accentColor', input.accentColor],
  ] as const) {
    if (value !== undefined && !HEX_COLOR_PATTERN.test(value)) {
      throw new ValidationError(`${field} must be a valid hex color`, field);
    }
  }
  if (input.emailFromName !== undefined && input.emailFromName.length > 120) {
    throw new ValidationError('emailFromName must be at most 120 characters', 'emailFromName');
  }
  if (input.emailFromEmail !== undefined && !EMAIL_PATTERN.test(input.emailFromEmail)) {
    throw new ValidationError('emailFromEmail must be a valid email address', 'emailFromEmail');
  }
}

export async function getBranding(tenantId: string): Promise<TenantBranding> {
  requireUuid(tenantId, 'tenantId');
  const branding = await prisma.tenantBranding.findUnique({ where: { tenantId } });
  if (!branding) {
    throw new NotFoundError(`Branding for tenant ${tenantId} not found`);
  }
  return branding;
}

export async function updateBranding(
  tenantId: string,
  input: UpdateBrandingInput,
): Promise<TenantBranding> {
  validate(input);
  await assertTenantExists(tenantId);
  return prisma.tenantBranding.upsert({
    where: { tenantId },
    update: { ...input },
    create: { tenantId, ...input },
  });
}
