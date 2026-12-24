/**
 * Seed for the consolidated database.
 *
 * This replaces the 31 per-service seeds for the one deployment that matters:
 * apps/web, which serves marketing + the CRM portal out of a single database.
 * Running `prisma migrate deploy` gives you 253 empty tables — correct, and
 * completely unusable: RBAC denies by default, so with no permission catalog
 * and no roles every authenticated route 403s, and with no tenant the public
 * contact form writes leads under an id nothing can read back.
 *
 * What it writes, in dependency order:
 *   1. Permission groups and the permission catalog (global, not tenant-scoped).
 *   2. The default tenant.
 *   3. That tenant's system roles, and their role→permission links.
 *   4. OPTIONALLY an owner user — only when SEED_ADMIN_EMAIL and
 *      SEED_ADMIN_PASSWORD are both set (see below).
 *   5. The tenant's grant version row, which `resolveGrants` sums.
 *
 * The catalog is imported from services/authorization-service rather than
 * copied. It is already the single source of truth — `tools/check-permission-
 * keys.mjs` gates CI against it — and a second copy would drift the moment
 * somebody adds a key.
 *
 * IDEMPOTENT: every write is an upsert or a `skipDuplicates` insert, so this
 * is safe to re-run against a live database. It never deletes and never
 * rewrites an existing user's password.
 *
 * NO DEFAULT CREDENTIALS. The admin user is created only if both env vars are
 * present, and the password is never defaulted. A seed that ships a known
 * email and password creates a real account on a public domain that anybody
 * who has read this repository can sign in to.
 */
import { PrismaClient } from '../generated/prisma';
import { hash } from '@node-rs/argon2';
import {
  DEMO_TENANT_ID,
  GROUPS,
  PERMISSIONS,
  ROLES,
} from '../../../services/authorization-service/prisma/permission-catalog';

const prisma = new PrismaClient();

/** Same Argon2id parameters as apps/web/src/server/shared/auth/password.ts. */
const ARGON2ID = 2;
const ARGON2_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: Number(process.env.ARGON2_MEMORY_COST ?? 19456),
  timeCost: Number(process.env.ARGON2_TIME_COST ?? 2),
  parallelism: Number(process.env.ARGON2_PARALLELISM ?? 1),
};

const TENANT_ID = process.env.SEED_TENANT_ID ?? DEMO_TENANT_ID;
const TENANT_NAME = process.env.SEED_TENANT_NAME ?? 'Akechi CRM';
const TENANT_SLUG = process.env.SEED_TENANT_SLUG ?? 'akechi';

async function seedPermissions(): Promise<Map<string, string>> {
  for (const group of GROUPS) {
    await prisma.permissionGroup.upsert({
      where: { key: group.key },
      create: { key: group.key, name: group.name, sortOrder: group.sortOrder },
      update: { name: group.name, sortOrder: group.sortOrder },
    });
  }
  const groupIds = new Map(
    (await prisma.permissionGroup.findMany()).map((g) => [g.key, g.id] as const),
  );

  // One statement rather than ~750 upserts: `key` is unique, and nothing in
  // the catalog changes shape for an existing key, so skipping duplicates is
  // the whole update story.
  await prisma.permission.createMany({
    data: PERMISSIONS.map((p) => ({
      key: p.key,
      module: p.module,
      resource: p.resource,
      action: p.action,
      isSystem: true,
      groupId: p.group ? (groupIds.get(p.group) ?? null) : null,
    })),
    skipDuplicates: true,
  });

  // Note: PERMISSIONS' first entry is the superadmin wildcard
  // `{ key: '*', ... }`, so the createMany above already gives '*' a real
  // Permission row — no synthetic row is needed for it. See seedRoles for why
  // that row was nevertheless never linked to the Owner role.
  const rows = await prisma.permission.findMany({ select: { id: true, key: true } });
  return new Map(rows.map((r) => [r.key, r.id] as const));
}

async function seedTenant(): Promise<void> {
  await prisma.tenant.upsert({
    where: { id: TENANT_ID },
    create: { id: TENANT_ID, name: TENANT_NAME, slug: TENANT_SLUG, status: 'ACTIVE' },
    // Deliberately minimal: re-running must not rename a tenant somebody has
    // since customised, so only the status is reasserted.
    update: { status: 'ACTIVE' },
  });
}

async function seedRoles(permissionIds: Map<string, string>): Promise<Map<string, string>> {
  const roleIds = new Map<string, string>();

  for (const role of ROLES) {
    const saved = await prisma.role.upsert({
      where: { tenantId_slug: { tenantId: TENANT_ID, slug: role.slug } },
      create: {
        tenantId: TENANT_ID,
        slug: role.slug,
        name: role.name,
        description: role.description,
        isSystem: true,
      },
      update: { name: role.name, description: role.description, isSystem: true },
    });
    roleIds.set(role.slug, saved.id);

    /**
     * `keys` may contain wildcards ('*', 'crm.*') — grant-side patterns the
     * permission engine expands at check time. These used to be filtered out
     * here, on the stated grounds that no Permission row existed to link them
     * to. That was wrong: PERMISSIONS' first entry IS `{ key: '*', ... }`, so
     * the row exists and `permissionIds` has it. The filter was the only thing
     * stopping the link, which left the Owner role (whose only key is '*')
     * with zero RolePermission rows — and therefore, contrary to the comment
     * this replaces, no access at all rather than full access, since
     * `resolveGrants` reads nothing but RolePermission rows.
     *
     * Dropping the filter lets '*' link like any other key, so the matcher
     * finally receives the wildcard it already knows how to honour. A key with
     * genuinely no Permission row (e.g. a future 'crm.*', which the catalog
     * does not define) is still skipped by the `.filter(Boolean)` below rather
     * than failing the role.
     */
    const links = role.keys
      .map((key) => permissionIds.get(key))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: saved.id, permissionId }));

    if (links.length > 0) {
      await prisma.rolePermission.createMany({ data: links, skipDuplicates: true });
    }
  }

  return roleIds;
}

/**
 * The owner account. Returns a short status string for the run summary rather
 * than logging the email itself anywhere it could end up in a build log.
 */
async function seedAdmin(roleIds: Map<string, string>): Promise<string> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email || !password) {
    return 'skipped (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set)';
  }

  const existing = await prisma.user.findFirst({ where: { tenantId: TENANT_ID, email } });
  if (existing) {
    // Never silently reset a password that is already in use.
    await ensureOwnerRole(existing.id, roleIds);
    return 'already present (password left unchanged)';
  }

  const passwordHash = await hash(password, ARGON2_OPTIONS);
  const user = await prisma.user.create({
    data: {
      tenantId: TENANT_ID,
      email,
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          firstName: process.env.SEED_ADMIN_FIRST_NAME ?? 'Akechi',
          lastName: process.env.SEED_ADMIN_LAST_NAME ?? 'Admin',
        },
      },
    },
  });
  await ensureOwnerRole(user.id, roleIds);
  return 'created';
}

async function ensureOwnerRole(userId: string, roleIds: Map<string, string>): Promise<void> {
  const ownerRoleId = roleIds.get('owner');
  if (!ownerRoleId) throw new Error('Owner role missing — role seeding did not run');

  // `scopeId` is nullable and part of the unique key, so a compound `where`
  // cannot express it; find-then-create is the honest form here.
  const existing = await prisma.userRole.findFirst({
    where: { tenantId: TENANT_ID, userId, roleId: ownerRoleId },
  });
  if (!existing) {
    await prisma.userRole.create({
      data: { tenantId: TENANT_ID, userId, roleId: ownerRoleId, scopeType: 'GLOBAL' },
    });
  }
}

/**
 * `resolveGrants` sums every GrantVersion row for the tenant. One tenant-wide
 * row must exist or the version is 0, which reads as "never resolved" to the
 * drift check.
 */
async function seedGrantVersion(): Promise<void> {
  const existing = await prisma.grantVersion.findFirst({
    where: { tenantId: TENANT_ID, userId: null },
  });
  if (!existing) {
    await prisma.grantVersion.create({ data: { tenantId: TENANT_ID, version: 1 } });
  }
}

async function main(): Promise<void> {
  const permissionIds = await seedPermissions();
  await seedTenant();
  const roleIds = await seedRoles(permissionIds);
  const adminStatus = await seedAdmin(roleIds);
  await seedGrantVersion();

  console.log(
    [
      'Seed complete:',
      `  permissions : ${permissionIds.size}`,
      `  groups      : ${GROUPS.length}`,
      `  tenant      : ${TENANT_SLUG} (${TENANT_ID})`,
      `  roles       : ${roleIds.size}`,
      `  admin user  : ${adminStatus}`,
    ].join('\n'),
  );
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
