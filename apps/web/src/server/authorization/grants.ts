/**
 * Grants resolution — ported from
 * services/authorization-service/src/modules/authorization/authorization.service.ts's
 * `getUserAuthorization` (+ grant-versions.service.ts's `getVersion`) as a
 * plain async function called in-process against the shared Prisma client,
 * instead of an HTTP-callable NestJS service.
 *
 * Resolution order (unchanged from the source service, blueprint §5.6): DENY
 * override beats everything; ALLOW override / role grant / delegation are
 * additive; default deny. Scope (`scopeType`/`scopeId`) is tracked on every
 * grant source but not yet enforced — no caller passes a target scope to
 * check against, so (as in the source service) every grant applies
 * tenant-wide regardless of scope.
 *
 * Note: the collapse plan's Phase 2 section suggests deferring the
 * override/delegation layer until the core role-based check is proven; this
 * port includes it anyway because the specific task spec for this pass asked
 * for it explicitly ("layered with UserPermissionOverride/PermissionDelegation
 * ... check the OverrideEffect enum") — see the task report for the note.
 */
import { prisma } from '@rocketcrm/db';
import { hasPermission } from './permission-matcher';

export interface ResolvedGrants {
  /** RBAC role slugs (e.g. "owner", "admin", "member"). */
  roles: string[];
  /** Flattened, sorted permission keys. */
  permissions: string[];
  /** Monotonic grant version — bumps on any role/override/delegation change. */
  permVersion: number;
}

/**
 * The user's effective state in a tenant: assigned (non-deleted) roles and
 * the resolved set of permission keys, after layering per-user overrides and
 * delegations on top of role grants.
 */
export async function resolveGrants(userId: string, tenantId: string): Promise<ResolvedGrants> {
  const assignments = await roleAssignments(tenantId, userId);
  const roles = assignments.map((assignment) => assignment.role.slug);

  const roleKeys = new Set<string>();
  for (const assignment of assignments) {
    for (const rp of assignment.role.permissions) {
      roleKeys.add(rp.permission.key);
    }
  }

  const { allowKeys, denyPatterns } = await overridesAndDelegations(tenantId, userId);

  const permissions = [...new Set([...roleKeys, ...allowKeys])]
    .filter((key) => !hasPermission(denyPatterns, key))
    .sort();

  const permVersion = await getGrantVersion(tenantId, userId);
  return { roles, permissions, permVersion };
}

/** Effective grant version for a user: tenant-wide row + user row (0 when absent). */
export async function getGrantVersion(tenantId: string, userId: string): Promise<number> {
  const rows = await prisma.grantVersion.findMany({
    where: { tenantId, OR: [{ userId }, { userId: null }] },
  });
  return rows.reduce((sum, row) => sum + row.version, 0);
}

function roleAssignments(tenantId: string, userId: string) {
  return prisma.userRole.findMany({
    where: { tenantId, userId, role: { deletedAt: null } },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
    },
  });
}

function activeOverrides(tenantId: string, userId: string) {
  return prisma.userPermissionOverride.findMany({
    where: {
      tenantId,
      userId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  });
}

function activeDelegationsTo(tenantId: string, toUserId: string) {
  const now = new Date();
  return prisma.permissionDelegation.findMany({
    where: { tenantId, toUserId, startsAt: { lte: now }, endsAt: { gt: now } },
  });
}

/**
 * Resolves delegated permission keys to the delegation that grants each.
 * Reads the delegator's *live* role grants only (not their own overrides or
 * delegations, to avoid unbounded recursion) — a delegation dies mid-window
 * if the delegator's role stops granting the permission.
 */
async function resolveDelegatedKeys(
  tenantId: string,
  delegations: { id: string; fromUserId: string; permissionKey: string | null }[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (const delegation of delegations) {
    const assignments = await roleAssignments(tenantId, delegation.fromUserId);
    const delegatorKeys = new Set<string>();
    for (const assignment of assignments) {
      for (const rp of assignment.role.permissions) {
        delegatorKeys.add(rp.permission.key);
      }
    }
    if (delegation.permissionKey) {
      // Specific-key delegation only transfers if the delegator actually
      // holds (or has a wildcard covering) that key today.
      if (hasPermission(delegatorKeys, delegation.permissionKey) && !result.has(delegation.permissionKey)) {
        result.set(delegation.permissionKey, delegation.id);
      }
      continue;
    }
    // permissionKey null = delegate everything the delegator currently holds.
    for (const key of delegatorKeys) {
      if (!result.has(key)) result.set(key, delegation.id);
    }
  }
  return result;
}

async function overridesAndDelegations(
  tenantId: string,
  userId: string,
): Promise<{ allowKeys: string[]; denyPatterns: string[] }> {
  const overrides = await activeOverrides(tenantId, userId);
  const allowOverrideKeys = overrides
    .filter((o) => o.effect === 'ALLOW')
    .map((o) => o.permissionKey);
  const denyPatterns = overrides.filter((o) => o.effect === 'DENY').map((o) => o.permissionKey);

  const delegations = await activeDelegationsTo(tenantId, userId);
  const delegatedKeys = await resolveDelegatedKeys(tenantId, delegations);

  const allowKeys = [...new Set([...allowOverrideKeys, ...delegatedKeys.keys()])];
  return { allowKeys, denyPatterns };
}
