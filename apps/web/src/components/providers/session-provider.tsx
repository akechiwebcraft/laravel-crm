'use client';

/**
 * Client-side session context for the /portal branch shell (collapse plan
 * Phase 2 app-shell work — see docs/MASTER_PROGRESS.md's entry adding this
 * file). Hydrated from the server-rendered {@link SessionUser} (no tokens
 * ever reach the client) — src/app/portal/layout.tsx resolves it via
 * `getSessionUser()` and passes it down as a prop, exactly like the BFF
 * routes already do for the same cookie.
 *
 * Ported from apps/portal/src/components/providers/session-provider.tsx,
 * unchanged except for the logout redirect target: apps/web has no top-level
 * `/login`, only branch-prefixed logins (`/portal/login`, `/admin/login`,
 * `/app/login` once those exist) — see src/lib/middleware/auth.ts's
 * `loginPath()`. Only the portal branch exists so far, so this is hardcoded
 * to `/portal/login`; if/when this provider is reused for admin/app it needs
 * to take the branch as a prop instead.
 */
import * as React from 'react';
import { api, BASE_PATH } from '@/lib/api-client';
import type { SessionUser } from '@/lib/types';

interface SessionState {
  user: SessionUser;
  logout: () => Promise<void>;
}

const SessionContext = React.createContext<SessionState | undefined>(undefined);

export function SessionProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const logout = React.useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Best-effort: the BFF revocation call failing (network hiccup, an
      // already-expired session, …) must not block signing the user out of
      // THIS browser — the cookies are cleared below regardless. Ported
      // from apps/portal's identical logout, which used only `finally` here
      // with no `catch` — that let a rejected `api.post` propagate out of
      // this async function uncaught; `onClick={() => void logout()}` never
      // attaches a `.catch`, so it surfaced as an unhandled promise
      // rejection on every failed logout (silent in a browser tab, but real
      // — and it turned a test exercising this exact path into a failure,
      // which is how it was caught). Fixed here; apps/portal's copy has the
      // same defect and is unchanged by this pass (out of scope for apps/web
      // work) — flagged in the task report.
    } finally {
      // Hard navigation so all client state and caches are dropped. Must go
      // through BASE_PATH like every other client-side fetch/navigation in
      // this app (see api-client.ts's comment) — a bare '/portal/login'
      // resolves from the browser's origin root, past next.config.mjs's
      // basePath, and 404s.
      window.location.assign(`${BASE_PATH}/portal/login`);
    }
  }, []);

  const value = React.useMemo<SessionState>(() => ({ user, logout }), [user, logout]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = React.useContext(SessionContext);
  if (ctx === undefined) {
    throw new Error('useSession must be used within a <SessionProvider>');
  }
  return ctx;
}
