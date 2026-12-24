'use client';

/**
 * Minimal portal header band. Ported in spirit (not verbatim) from
 * apps/portal/src/components/shell/header.tsx, which also renders a mobile
 * nav trigger, org/tenant switchers, breadcrumbs and a user dropdown menu.
 * Deliberately left out here, each for a real, stated reason rather than
 * being silently dropped:
 *   - org/tenant switchers: apps/web's SessionUser has a single tenantId,
 *     no multi-org/workspace model (PortalContextProvider isn't ported —
 *     see components/providers/portal-providers.tsx's own comment);
 *   - breadcrumbs: need a real per-branch route→label registry
 *     (collapse-plan Phase 3, alongside navigation.ts's ROUTE_RULES);
 *   - mobile nav drawer: still missing, and — now that portalNavSections has
 *     grown past its original single item — genuinely worth having; see
 *     `ResponsiveLayout`'s own comment for why this pass didn't add one.
 * The notification bell — deferred by an earlier pass because
 * `/portal/notifications` didn't exist to link to — is wired in now that it
 * does (see `notification-bell.tsx`'s own comment for why no further
 * infrastructure was actually needed to close that out). What's real here:
 * search opens the actual command palette, the theme toggle is the actual
 * shared ThemeProvider, the bell reads the actual `/api/notifications` BFF,
 * and sign-out calls the actual /api/auth/logout route via useSession().
 */
import { LogOut, Search } from 'lucide-react';
import { Button, ThemeToggle } from '@rocketcrm/ui';
import { usePalette } from '@/components/providers/command-palette-provider';
import { useSession } from '@/components/providers/session-provider';
import { NotificationBell } from './notification-bell';

export function Header() {
  const { openPalette } = usePalette();
  const { user, logout } = useSession();
  const displayName = user.firstName || user.email.split('@')[0];

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-2 bg-header px-4 text-header-foreground sm:px-6">
      <span className="text-sm font-semibold">Welcome, {displayName}</span>

      <div className="ml-auto flex items-center gap-0.5 [&_button:hover]:bg-white/10 [&_button:hover]:text-header-foreground [&_button]:text-header-foreground/90">
        <Button variant="ghost" size="icon" onClick={openPalette} aria-label="Search (Ctrl+K)">
          <Search className="size-4" aria-hidden="true" />
        </Button>
        <NotificationBell />
        <ThemeToggle />
        <Button variant="ghost" size="icon" onClick={() => void logout()} aria-label="Sign out">
          <LogOut className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
