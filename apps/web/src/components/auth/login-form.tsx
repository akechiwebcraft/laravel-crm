'use client';

/**
 * Sign-in form for the /portal branch, posting directly to the real
 * `POST /api/auth/login` BFF route (src/app/api/auth/login/route.ts).
 *
 * Deliberately simpler than apps/portal/src/components/auth/login-form.tsx,
 * which is email-first with an SSO-connection resolve step
 * (`/api/auth/sso/resolve` → "Continue with <IdP>"): apps/web has not ported
 * any SSO route (`/api/auth/sso/{resolve,start,callback}` don't exist here —
 * confirmed by directory listing, not assumed), only the *enforcement* check
 * inside the login route itself (a tenant with `enforceSso` gets a clear
 * `SSO_REQUIRED` error instead of a silent password bypass). Building an
 * email-first UI that hands off to an SSO flow that doesn't exist would be
 * exactly the "fake it" case the task warns against, so this form always
 * asks for workspace + email + password up front, and simply surfaces
 * `SSO_REQUIRED` as a plain error message like any other rejection.
 *
 * MFA follows the login route's own contract: a `MFA_REQUIRED` response
 * reveals the code field; the route's `MFA_NOT_IMPLEMENTED` (501) is shown
 * verbatim rather than pretended away.
 */
import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert, AlertDescription, AlertTitle, Button, Input, Label } from '@rocketcrm/ui';
import { AlertCircle, ChevronRight, ShieldCheck } from 'lucide-react';
import { api, ClientApiError } from '@/lib/api-client';
import type { SessionUser } from '@/lib/types';

const SIGNED_OUT_REASONS: Record<string, string> = {
  idle: 'You were signed out due to inactivity.',
};

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') || '/portal/dashboard';
  const signedOutReason = SIGNED_OUT_REASONS[params.get('reason') ?? ''];

  const [tenant, setTenant] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    // Read what the boxes actually hold: browser autofill and password
    // managers can fill an input without firing the change event React
    // state depends on, which would submit empty values.
    const form = e.currentTarget as HTMLFormElement;
    const live = (id: string, fallback: string) =>
      (form.elements.namedItem(id) as HTMLInputElement | null)?.value ?? fallback;
    try {
      await api.post<{ user: SessionUser }>('/auth/login', {
        tenant: live('tenant', tenant).trim(),
        email: live('email', email).trim(),
        password: live('password', password),
        mfaCode: live('mfa', mfaCode) || undefined,
      });
      router.replace(next);
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        const code = err.errors?.[0]?.code ?? err.code;
        if (code === 'MFA_REQUIRED') {
          setMfaRequired(true);
          setError('Enter your authenticator code to continue.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!error && signedOutReason && (
        <Alert>
          <AlertTitle>Signed out</AlertTitle>
          <AlertDescription>{signedOutReason}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant={mfaRequired ? 'default' : 'destructive'}>
          {mfaRequired ? <ShieldCheck className="size-4" /> : <AlertCircle className="size-4" />}
          <AlertTitle>{mfaRequired ? 'Two-factor required' : 'Sign-in failed'}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tenant">Workspace</Label>
          <Input
            id="tenant"
            placeholder="acme (slug or tenant id)"
            value={tenant}
            onChange={(e) => setTenant(e.target.value)}
            autoComplete="organization"
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>

        {mfaRequired && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mfa">Authenticator code</Label>
            <Input
              id="mfa"
              inputMode="numeric"
              placeholder="123456"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              autoComplete="one-time-code"
            />
          </div>
        )}

        <Button
          type="submit"
          loading={submitting}
          className="h-11 w-full justify-between rounded-lg px-4 text-base font-medium sm:max-w-72"
        >
          {submitting ? 'Signing in…' : 'Sign in'}
          {!submitting && <ChevronRight className="size-4" aria-hidden="true" />}
        </Button>
      </form>
    </div>
  );
}
