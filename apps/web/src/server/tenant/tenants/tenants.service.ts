/**
 * Ported from `services/tenant-service/src/modules/tenants/tenants.service.ts`
 * (+ `tenants.controller.ts` for the route-level validation split, folded in
 * here since there's no NestJS pipe layer). Tenant CRUD, lifecycle
 * (suspend/resume/archive), and the full-bootstrap `resolve()` used by the
 * `@Public()` `GET /tenants/resolve` route — for the narrower, auth-free
 * lookup `proxy.ts`/`withAuth` need before a tenant is even known, see the
 * sibling `../resolve.ts` instead.
 *
 * NOT ported: event emission (`EventPublisher.publish(EventName.Tenant*, ...)`
 * on create/update/suspend/resume/archive). `src/server/shared/events/event-bus.ts`
 * (the collapse plan's in-process replacement for the old HTTP event fan-out)
 * doesn't exist yet — it's part of the concurrently-running identity/audit
 * port and its call shape wasn't specified for this task. Wiring these four
 * `TenantCreated`/`TenantUpdated`/`TenantSuspended`/`TenantResumed`/
 * `TenantArchived` events back in is a follow-up once that module lands,
 * same as the withAuth/Redis-cache gaps noted elsewhere in this port.
 */
import {
  Prisma,
  TenantSubscriptionStatus,
  type SubscriptionPlan,
  type Tenant,
  type TenantStatus,
} from '@rocketcrm/db';
import { prisma } from '@rocketcrm/db';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import { buildPaginationMeta, normalizePagination, type PaginationMeta } from '../../shared/pagination';
import { requireUuid, SLUG_PATTERN } from '../validation';

export interface CreateTenantInput {
  name: string;
  slug: string;
  plan?: SubscriptionPlan;
  primaryDomain?: string;
}

export interface UpdateTenantInput {
  name?: string;
  status?: TenantStatus;
}

export interface ListTenantsQuery {
  page?: number;
  pageSize?: number;
  status?: TenantStatus;
  search?: string;
  sort?: string;
}

export interface ResolveTenantQuery {
  domain?: string;
  slug?: string;
}

/** Sort keys the admin tenants list may request (doc 12) — allowlisted to prevent unindexed/injection sorts. */
const TENANTS_SORTABLE = new Set(['name', 'status', 'createdAt']);

/** Parse a `sort` param ("-createdAt") into a Prisma orderBy, restricted to {@link TENANTS_SORTABLE}. */
function parseTenantSort(sort: string | undefined): Record<string, 'asc' | 'desc'> {
  const fallback: Record<string, 'asc' | 'desc'> = { createdAt: 'desc' };
  if (!sort) return fallback;
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  if (!TENANTS_SORTABLE.has(field)) return fallback;
  return { [field]: desc ? 'desc' : 'asc' };
}

/** Full bootstrap payload returned by tenant resolution. */
const RESOLVE_INCLUDE = {
  settings: true,
  branding: true,
  subscription: true,
  features: { where: { enabled: true } },
  domains: true,
} satisfies Prisma.TenantInclude;

function validateName(name: string): void {
  if (typeof name !== 'string' || name.length < 2 || name.length > 120) {
    throw new ValidationError('name must be between 2 and 120 characters', 'name');
  }
}

function validateSlug(slug: string): void {
  if (
    typeof slug !== 'string' ||
    slug.length < 2 ||
    slug.length > 63 ||
    slug !== slug.toLowerCase() ||
    !SLUG_PATTERN.test(slug)
  ) {
    throw new ValidationError(
      'slug must be lowercase alphanumeric words separated by single hyphens (2-63 chars)',
      'slug',
    );
  }
}

/** Create a tenant along with default settings, branding, and subscription. */
export async function createTenant(input: CreateTenantInput): Promise<Tenant> {
  validateName(input.name);
  validateSlug(input.slug);
  if (input.primaryDomain !== undefined && input.primaryDomain.length > 253) {
    throw new ValidationError('primaryDomain must be at most 253 characters', 'primaryDomain');
  }

  const existing = await prisma.tenant.findUnique({ where: { slug: input.slug } });
  if (existing) {
    throw new ConflictError(`Tenant slug "${input.slug}" is already taken`);
  }

  if (input.primaryDomain) {
    const domainTaken = await prisma.tenantDomain.findUnique({
      where: { domain: input.primaryDomain },
    });
    if (domainTaken) {
      throw new ConflictError(`Domain "${input.primaryDomain}" is already registered`);
    }
  }

  return prisma.tenant.create({
    data: {
      name: input.name,
      slug: input.slug,
      status: 'TRIAL',
      settings: { create: {} },
      branding: { create: {} },
      subscription: {
        create: {
          plan: input.plan ?? 'FREE',
          status: TenantSubscriptionStatus.TRIALING,
        },
      },
      domains: input.primaryDomain
        ? { create: { domain: input.primaryDomain, isPrimary: true } }
        : undefined,
    },
  });
}

export async function listTenants(
  query: ListTenantsQuery,
): Promise<{ items: Tenant[]; pagination: PaginationMeta }> {
  const { page, pageSize, skip, take } = normalizePagination(query);

  const where: Prisma.TenantWhereInput = {
    deletedAt: null,
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { slug: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, totalItems] = await prisma.$transaction([
    prisma.tenant.findMany({ where, skip, take, orderBy: parseTenantSort(query.sort) }),
    prisma.tenant.count({ where }),
  ]);

  return { items, pagination: buildPaginationMeta(totalItems, page, pageSize) };
}

export async function getTenantById(id: string): Promise<Tenant> {
  requireUuid(id);
  const tenant = await prisma.tenant.findFirst({ where: { id, deletedAt: null } });
  if (!tenant) {
    throw new NotFoundError(`Tenant ${id} not found`);
  }
  return tenant;
}

export async function updateTenant(id: string, input: UpdateTenantInput): Promise<Tenant> {
  await getTenantById(id);
  if (input.name !== undefined) validateName(input.name);

  return prisma.tenant.update({
    where: { id },
    data: { name: input.name, status: input.status },
  });
}

/** Soft-delete: marks the tenant cancelled and stamps deletedAt. */
export async function removeTenant(id: string): Promise<void> {
  await getTenantById(id);
  await prisma.tenant.update({
    where: { id },
    data: { deletedAt: new Date(), status: 'CANCELLED' },
  });
}

/**
 * Resolve a tenant from a custom domain or slug into the full bootstrap
 * payload the (old) gateway needed before routing to business services.
 * Public/unauthenticated — see the file header for why.
 */
export async function resolveTenantBootstrap(query: ResolveTenantQuery) {
  if (!query.domain && !query.slug) {
    throw new ValidationError('Provide either a domain or a slug to resolve');
  }

  const tenant = query.domain
    ? await prisma.tenant.findFirst({
        where: { deletedAt: null, domains: { some: { domain: query.domain } } },
        include: RESOLVE_INCLUDE,
      })
    : await prisma.tenant.findFirst({
        where: { deletedAt: null, slug: query.slug },
        include: RESOLVE_INCLUDE,
      });

  if (!tenant) {
    throw new NotFoundError('No active tenant matches the given domain/slug');
  }

  return tenant;
}

/** Suspend a tenant with a reason. Data is intact; users see a suspension page. */
export async function suspendTenant(id: string, reason: string): Promise<Tenant> {
  if (typeof reason !== 'string' || reason.trim().length < 3) {
    throw new ValidationError('reason must be at least 3 characters', 'reason');
  }

  const tenant = await getTenantById(id);
  if (tenant.status === 'SUSPENDED') return tenant;
  if (tenant.status === 'ARCHIVED') {
    throw new ValidationError('Cannot suspend an archived tenant');
  }

  return prisma.tenant.update({
    where: { id },
    data: { status: 'SUSPENDED', suspendedAt: new Date(), suspendReason: reason },
  });
}

/** Resume a suspended tenant. */
export async function resumeTenant(id: string): Promise<Tenant> {
  const tenant = await getTenantById(id);
  if (tenant.status !== 'SUSPENDED') {
    throw new ValidationError('Tenant is not suspended');
  }

  return prisma.tenant.update({
    where: { id },
    data: { status: 'ACTIVE', suspendedAt: null, suspendReason: null },
  });
}

/** Archive a tenant (read-only export window before scheduled deletion). */
export async function archiveTenant(id: string): Promise<Tenant> {
  const tenant = await getTenantById(id);
  if (tenant.status === 'ARCHIVED') return tenant;

  return prisma.tenant.update({
    where: { id },
    data: { status: 'ARCHIVED', archivedAt: new Date() },
  });
}
