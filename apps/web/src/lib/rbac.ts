/**
 * Permission matching shared by the RBAC middleware (server) and the RBAC guard
 * component (client). Permission keys follow the authorization-service catalog
 * shape: dot-separated `<module>.<resource>.<action>` (e.g. "crm.lead.read")
 * or the two-part business-module shape `<module>.<action>` (e.g.
 * "project.read"). Wildcards mirror the authorization-service permission
 * engine:
 *   - "*"           — superuser, grants everything
 *   - "crm.*"       — everything under a module
 *   - "crm.lead.*"  — every action on a resource
 */

/** True if `granted` (a held permission key) satisfies `required`. */
function matches(granted: string, required: string): boolean {
  if (granted === '*' || granted === required) return true;

  // Prefix wildcard: "crm.*" grants "crm.lead.read"; "sales.*" grants
  // "sales.approve". The trailing dot is kept so "crm.*" cannot grant
  // "crmother.thing".
  if (granted.endsWith('.*')) {
    return required.startsWith(granted.slice(0, -1));
  }

  return false;
}

/** True if the held permission set grants the single `required` permission. */
export function can(granted: readonly string[], required: string): boolean {
  if (!required) return true;
  return granted.some((g) => matches(g, required));
}

/** True if EVERY required permission is granted. */
export function canAll(granted: readonly string[], required: readonly string[]): boolean {
  return required.every((r) => can(granted, r));
}

/** True if AT LEAST ONE required permission is granted. */
export function canAny(granted: readonly string[], required: readonly string[]): boolean {
  if (required.length === 0) return true;
  return required.some((r) => can(granted, r));
}

/** Case-insensitive role membership check. */
export function hasRole(roles: readonly string[], role: string): boolean {
  const want = role.toLowerCase();
  return roles.some((r) => r.toLowerCase() === want);
}

export function hasAnyRole(roles: readonly string[], wanted: readonly string[]): boolean {
  if (wanted.length === 0) return true;
  return wanted.some((w) => hasRole(roles, w));
}
