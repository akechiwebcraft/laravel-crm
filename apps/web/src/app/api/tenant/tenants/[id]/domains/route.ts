/**
 * `GET /api/tenant/tenants/:id/domains` — list a tenant's domains.
 * `POST /api/tenant/tenants/:id/domains` — register a domain for a tenant.
 * Mirrors `services/tenant-service/src/modules/domains/domains.controller.ts`
 * (`settings.tenant.read` / `settings.tenant.update`).
 */
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/shared/auth/with-auth';
import type { AuthenticatedUser } from '@/lib/types';
import { fail, ok } from '@/server/tenant/http';
import { addDomain, listDomains } from '@/server/tenant/domains/domains.service';

interface Params {
  params: Promise<{ id: string }>;
}

async function handleGet(_request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const domains = await listDomains(id);
    return ok(domains);
  } catch (error) {
    return fail(error);
  }
}

async function handlePost(request: NextRequest, context: Params, _user: AuthenticatedUser) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { domain: string; isPrimary?: boolean };
    const domain = await addDomain(id, body.domain, body.isPrimary ?? false);
    return ok(domain, 'Domain registered', 201);
  } catch (error) {
    return fail(error);
  }
}

export const GET = withAuth(handleGet, { permission: 'settings.tenant.read' });
export const POST = withAuth(handlePost, { permission: 'settings.tenant.update' });
