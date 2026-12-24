/**
 * Real /portal app-shell layout — the piece src/app/portal/layout.tsx's own
 * comment (before this pass) said didn't exist yet: it resolves the session
 * principal and the tenant's session policy up front (no client fetch
 * waterfall), then mounts the client provider stack, the responsive chrome
 * and the global command palette around every routed page.
 *
 * This is a route-GROUP layout `(authenticated)` — it applies to every page
 * placed inside `src/app/portal/(authenticated)/**` (currently just
 * `dashboard/`) but NOT to `src/app/portal/login/page.tsx`, which is a
 * sibling outside the group. That split matters: this layout redirects to
 * `/portal/login` when there is no session, and if `/portal/login` itself
 * were inside the group it would be wrapped by its own redirect target,
 * producing an infinite redirect loop the first time an anonymous visitor
 * reached it (route groups don't affect the URL — `/portal/dashboard` is
 * unchanged by living under `(authenticated)/`, matching
 * `DEFAULT_AUTHED_PATH.portal` in src/lib/middleware/auth.ts). Every future
 * authenticated /portal page belongs inside this group; every future public
 * one (forgot-password, reset-password, invitations/accept — already listed
 * in that same middleware's `PUBLIC_PATHS`) belongs beside `login/`, not
 * inside it.
 *
 * Ported from apps/portal/src/app/(portal)/layout.tsx. That source also
 * loads `loadPortalContext()` (org/tenant/workspace switcher data) and
 * `loadEffectiveFlags()` (doc 22 feature flags) — both deliberately not
 * ported here; see PortalProviders' own comment for why.
 */
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/session';
import { getSessionPolicy } from '@/server/shared/auth/session-policy';
import { PortalProviders } from '@/components/providers/portal-providers';
import { ResponsiveLayout } from '@/components/layout/responsive-layout';
import { CommandPalette } from '@/components/shell/command-palette';

export default async function AuthenticatedPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  // Defense in depth — proxy.ts's authenticate() already redirects an
  // anonymous request for anything under /portal/* before this ever renders.
  if (!user) redirect('/portal/login');

  const sessionPolicy = await getSessionPolicy(user.tenantId);

  return (
    <PortalProviders user={user} sessionPolicy={sessionPolicy}>
      <ResponsiveLayout>{children}</ResponsiveLayout>
      <CommandPalette />
    </PortalProviders>
  );
}
