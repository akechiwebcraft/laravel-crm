import { applyFieldDefaults, compileFieldValidator } from '@rocketcrm/contracts';
import { ValidationException } from '../exceptions/domain.exception';
import type { MetadataClient } from './metadata-client';

/**
 * Validate and default-fill a `customFields` payload against a tenant's
 * compiled definitions for an entity.
 *
 * ── Why this is shared ───────────────────────────────────────────────────
 *
 * doc 23 wired custom fields for `leads` and doc 30 for `tasks`, each with its
 * own copy of this twenty-line block. metadata-service's entity registry names
 * eight target entities, so continuing to copy it would put the same logic —
 * including the fail-closed decision below, which is a security property, not a
 * style choice — in eight places for someone to get subtly different one day.
 *
 * ── Fail closed ──────────────────────────────────────────────────────────
 *
 * `getDefinitions` throws `MetadataUnavailableError` when it has nothing
 * cached and metadata-service cannot be reached. That error is deliberately
 * not caught: a caller supplied custom data, and the alternative to rejecting
 * the write is persisting values that nothing has checked against the tenant's
 * schema — the wrong side to fail on for data whose whole purpose is to be
 * validated. A caller supplying no custom data never reaches the lookup, so an
 * unreachable metadata-service does not block ordinary writes.
 */
export async function validateCustomFields(
  metadata: Pick<MetadataClient, 'getDefinitions'>,
  tenantId: string,
  entityKey: string,
  customFields: Record<string, unknown> | undefined,
): Promise<Record<string, unknown> | undefined> {
  if (customFields === undefined) return undefined;

  const definitions = await metadata.getDefinitions(tenantId, entityKey);
  const merged = applyFieldDefaults(definitions, customFields);
  const result = compileFieldValidator(definitions)(merged);
  if (!result.valid) {
    const detail = Object.entries(result.errors)
      .map(([field, message]) => `${field}: ${message}`)
      .join('; ');
    throw new ValidationException(`Invalid custom fields — ${detail}`);
  }
  return merged;
}

/**
 * Merge an update's custom fields over what the record already holds.
 *
 * A PATCH that names one custom field must not clear the others, and the
 * server is the only place that can know the rest — the client sends only what
 * changed. Returns `undefined` when the update did not mention custom fields
 * at all, which callers spread conditionally so the column is left untouched
 * rather than rewritten with its own value.
 */
export function mergeCustomFields(
  current: unknown,
  incoming: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (incoming === undefined) return undefined;
  return { ...((current as Record<string, unknown> | null) ?? {}), ...incoming };
}
