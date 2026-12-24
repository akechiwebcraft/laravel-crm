'use client';

/**
 * Root client provider stack for the /portal branch shell (collapse plan
 * Phase 2 app-shell work — see docs/MASTER_PROGRESS.md's entry adding this
 * file, and src/app/portal/layout.tsx which mounts it). Composes, from
 * outside in: theme → session → command palette, mounts the global toast
 * surface, and wires the already-existing (but previously uncalled — see the
 * task report) `/api/auth/heartbeat` route to `@rocketcrm/ui`'s
 * `SessionExpiryWatcher`.
 *
 * Ported from apps/portal/src/components/providers/portal-providers.tsx,
 * MINUS two layers that source composes and this deliberately does not
 * (both real gaps, not fakeable, and stated here rather than silently
 * dropped):
 *   - `PortalContextProvider` (org/tenant/workspace switcher): apps/web's
 *     `SessionUser` (src/lib/types.ts) carries one `tenantId`, not the
 *     multi-org/tenant/workspace membership lists the source's
 *     `PortalContext` needs — there is no `/api/context/select` route or
 *     `loadPortalContext()` equivalent here. Porting the switcher chrome
 *     without that data model behind it would be exactly the kind of fake
 *     stub the task calls out; left for whenever multi-tenant switching is
 *     actually scoped.
 *   - `FlagsProvider` (doc 22 feature flags): apps/web has no tenant-scoped
 *     flag resolution/cache ported yet. `useVisibleNav`
 *     (src/components/shell/use-visible-nav.ts) already calls
 *     `filterVisibleNavSections` without a `hasFlag` checker, which is a
 *     documented no-op today (see that file's comment) rather than a
 *     provider silently missing.
 * `PinnedNavProvider` is also not ported — the rail has exactly one item
 * (src/lib/portal-nav.ts), so there is nothing to pin.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ThemeProvider, Toaster, SessionExpiryWatcher } from '@rocketcrm/ui';
import { api, BASE_PATH } from '@/lib/api-client';
import { SessionProvider } from './session-provider';
import { CommandPaletteProvider } from './command-palette-provider';
import type { SessionUser } from '@/lib/types';
import type { SessionPolicy } from '@/server/shared/auth/session-policy';

interface HeartbeatData {
  idleTimeoutSeconds: number;
  warningSeconds: number;
  permissionsChanged: boolean;
}

export function PortalProviders({
  user,
  sessionPolicy,
  children,
}: {
  user: SessionUser;
  sessionPolicy: SessionPolicy;
  children: React.ReactNode;
}) {
  const router = useRouter();

  const onHeartbeat = React.useCallback(async (opts: { activity: boolean }): Promise<boolean> => {
    try {
      const res = await api.post<HeartbeatData>('/auth/heartbeat', opts);
      if (res.data?.permissionsChanged) {
        // A role/override/delegation changed since login — re-render server
        // components against the freshly rewritten session cookie.
        router.refresh();
      }
      return true;
    } catch {
      return false;
    }
  }, [router]);

  const onExpire = React.useCallback(() => {
    // Same BASE_PATH requirement as session-provider.tsx's logout redirect —
    // a bare '/portal/login' resolves past next.config.mjs's basePath and 404s.
    window.location.assign(`${BASE_PATH}/portal/login?reason=idle`);
  }, []);

  return (
    <ThemeProvider defaultTheme="system" storageKey="rocketcrm-portal-theme">
      <SessionProvider user={user}>
        <CommandPaletteProvider>
          {children}
          <Toaster richColors closeButton position="bottom-right" />
          <SessionExpiryWatcher
            idleTimeoutSeconds={sessionPolicy.idleTimeoutSeconds}
            warningSeconds={sessionPolicy.warningSeconds}
            onHeartbeat={onHeartbeat}
            onExpire={onExpire}
          />
        </CommandPaletteProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}
