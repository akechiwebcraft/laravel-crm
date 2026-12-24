import { redirect } from 'next/navigation';

/**
 * /portal — the branch index.
 *
 * Until now this did not exist, so /portal itself 404'd even though every
 * route under it worked: a perfectly ordinary URL to type or bookmark landed
 * on a dead end. It forwards to the dashboard, which is the branch's real
 * landing page (the same target `src/lib/middleware/auth.ts`'s
 * `DEFAULT_AUTHED_PATH` already uses after a successful sign-in).
 *
 * Deliberately OUTSIDE the `(authenticated)` group, next to `login/`, so it
 * does no session check of its own — the destination is gated, so an
 * anonymous visitor is forwarded to /portal/dashboard and from there to
 * /portal/login?next=%2Fportal%2Fdashboard by that group's layout. Putting it
 * inside the group would gate the alias itself and send anonymous visitors to
 * ?next=%2Fportal, i.e. back through this redirect after signing in.
 *
 * `redirect` (307) rather than `permanentRedirect` (308) on purpose: 308 is
 * cached hard by browsers, which would pin this alias to the dashboard even
 * after the branch's landing page changes.
 */
export default function PortalIndexPage() {
  redirect('/portal/dashboard');
}
