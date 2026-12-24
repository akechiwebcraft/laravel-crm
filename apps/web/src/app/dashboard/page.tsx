import { redirect } from 'next/navigation';

/**
 * /dashboard — convenience alias for /portal/dashboard (the portal dashboard).
 *
 * Not a route the app ever linked to; it exists because it is a URL people
 * type or bookmark out of habit, and it used to 404. The canonical paths are
 * unchanged and remain what the app links to and what DEFAULT_AUTHED_PATH /
 * loginPath() produce — this is purely a courtesy forward, so there is one
 * place to change if the canonical path moves.
 *
 * `redirect` (307) rather than `permanentRedirect` (308): 308 is cached hard
 * by browsers, which would pin the alias even after the target moves.
 */
export default function DashboardAliasPage() {
  redirect('/portal/dashboard');
}
