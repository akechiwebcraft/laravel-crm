/**
 * The signed-in caller as Laravel sees them (GET /auth/me), turned into this
 * app's SessionUser / AuthenticatedUser shapes.
 */
import type { AppBranch, SessionUser } from '@/lib/types';
import { laravel } from './client';

export interface LaravelSession {
  user: { id: string; name: string | null; email: string };
  tenant: { id: string; name: string; slug: string };
  roles: string[];
  permissions: string[];
  disabledPrefixes?: string[];
}

/** Same rule the original login used to pick the branches a user may reach. */
export function computeBranches(roles: string[], permissions: string[]): AppBranch[] {
  const slugs = roles.map((r) => r.toLowerCase());
  const isSuperuser = permissions.includes('*');
  const isAdmin = isSuperuser || slugs.some((s) => s === 'owner' || s === 'admin' || s.includes('admin'));
  const isCustomerOnly = slugs.length > 0 && slugs.every((s) => s.includes('customer'));

  if (isCustomerOnly && !isAdmin) return ['app'];

  const branches: AppBranch[] = ['portal'];
  if (isAdmin) branches.push('admin');
  return branches;
}

/** "Ada Lovelace" -> first "Ada", last "Lovelace"; one word is a first name only. */
function splitName(name: string | null): { firstName?: string; lastName?: string } {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  return { firstName: parts[0], lastName: parts.length > 1 ? parts.slice(1).join(' ') : undefined };
}

export function toSessionUser(s: LaravelSession): SessionUser {
  return {
    userId: s.user.id,
    tenantId: s.tenant.id,
    email: s.user.email,
    ...splitName(s.user.name),
    branches: computeBranches(s.roles, s.permissions),
    roles: s.roles,
    permissions: s.permissions,
  };
}

/** The caller behind `token` (default: the session cookie's). Throws LaravelError (401) when it is not valid. */
export function fetchLaravelSession(token?: string | null): Promise<LaravelSession> {
  return laravel<LaravelSession>('auth/me', token === undefined ? {} : { token });
}