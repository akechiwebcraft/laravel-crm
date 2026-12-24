/**
 * Shared validation patterns + a common tenant-existence guard, ported from
 * the `class-validator` decorators scattered across
 * `services/tenant-service/src/modules/**\/dto/*.dto.ts` and the repeated
 * `assertTenant` private helper duplicated in every one of that service's
 * sub-module services (settings/branding/features/domains/subscriptions).
 */
import { prisma } from '@rocketcrm/db';
import { NotFoundError, ValidationError } from './errors';

/** RFC-4122-ish UUID check — replaces Nest's `ParseUUIDPipe` on route params. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** Throws if `value` isn't a UUID — mirrors `ParseUUIDPipe`'s 400 behavior. */
export function requireUuid(value: string, field = 'id'): string {
  if (!isUuid(value)) {
    throw new ValidationError(`"${value}" is not a valid id`, field);
  }
  return value;
}

/** Tenant slug: lowercase alphanumeric words separated by single hyphens (`create-tenant.dto.ts`). */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** RFC-1123-ish fully-qualified hostname (`domains/dto/domain.dto.ts`). */
export const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(?:\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

/** Feature flag key: dot/underscore/hyphen namespaced (`features/dto/feature.dto.ts`). */
export const FEATURE_KEY_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

/** 3- or 6-digit hex color (`branding/dto/update-branding.dto.ts`'s `@IsHexColor`). */
export const HEX_COLOR_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Minimal email shape check (`branding/dto/update-branding.dto.ts`'s `@IsEmail`). */
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Port of the `assertTenant` private helper duplicated verbatim across
 * settings/branding/features/domains/subscriptions services: confirms a
 * non-deleted tenant exists before allowing a sub-resource write, throwing
 * the same `NotFoundException("Tenant ${tenantId} not found")` shape.
 */
export async function assertTenantExists(tenantId: string): Promise<void> {
  requireUuid(tenantId, 'tenantId');
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!tenant) {
    throw new NotFoundError(`Tenant ${tenantId} not found`);
  }
}
