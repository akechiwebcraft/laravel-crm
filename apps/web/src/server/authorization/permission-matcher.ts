/**
 * Permission matching for the RBAC engine, ported verbatim from
 * services/authorization-service/src/modules/authorization/permission-matcher.ts.
 *
 * A granted key satisfies a requested key when:
 *  - they are identical (`crm.lead.create` === `crm.lead.create`), or
 *  - the grant is the global wildcard `*` (superadmin), or
 *  - the grant is a trailing wildcard whose prefix covers the request:
 *      `crm.*`      matches `crm.lead.create`, `crm.deal.read`, …
 *      `crm.lead.*` matches `crm.lead.create`, `crm.lead.read`, …
 *
 * Matching is done on dot-segment boundaries so `crm.lead.*` never matches
 * `crm.leads.create`. This is the internal DENY/ALLOW-pattern matcher used
 * while resolving grants (./grants.ts); the final permission check in
 * with-auth.ts reuses apps/web/src/lib/rbac.ts's `can()` instead, per the
 * task spec.
 */
export function permissionMatches(granted: string, requested: string): boolean {
  if (granted === requested) return true;
  if (granted === '*') return true;
  if (granted.endsWith('.*')) {
    const prefix = granted.slice(0, -2);
    return requested === prefix || requested.startsWith(prefix + '.');
  }
  return false;
}

/** True if any granted key satisfies the requested permission. */
export function hasPermission(grantedKeys: Iterable<string>, requested: string): boolean {
  for (const granted of grantedKeys) {
    if (permissionMatches(granted, requested)) return true;
  }
  return false;
}
