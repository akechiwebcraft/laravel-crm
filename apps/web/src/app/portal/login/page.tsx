import { Suspense } from 'react';
import type { Metadata } from 'next';
import { publicEnv } from '@/lib/env';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Sign in',
};

/**
 * /portal/login — the real sign-in page the redirect target
 * (src/lib/middleware/auth.ts's `DEFAULT_AUTHED_PATH`/`loginPath()`) already
 * pointed at before this page existed; an anonymous visit to any /portal/*
 * route 404'd here until now (see the previous version of
 * src/app/portal/layout.tsx's own comment, corrected alongside this page).
 *
 * Deliberately plain compared to apps/portal/src/app/login/page.tsx, which
 * ships a two-column layout with a hand-drawn illustration — cosmetic, not
 * part of the app-shell gap this pass closes. `<LoginForm>` is the real
 * part: it posts to the actual `/api/auth/login` route.
 */
export default function PortalLoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-card px-6 py-12">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-semibold">{publicEnv.portalName}</h1>
        <p className="mb-6 text-sm text-muted-foreground">Sign in to your workspace.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
