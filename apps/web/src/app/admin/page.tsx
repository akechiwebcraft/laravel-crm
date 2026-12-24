import { redirect } from 'next/navigation';

/**
 * /admin — placeholder for the admin shell, which is NOT ported yet (see
 * docs/ADMIN_CUSTOMER_PORT_ORDER.md).
 *
 * This exists because the login route advertises an `admin` branch:
 * `computeBranches` in src/app/api/auth/login/route.ts pushes 'admin' for any
 * owner/admin/superuser, so every such account is told it has a branch whose
 * URL returned a 404. Nothing in the app links there today (`branches` is
 * computed but not yet consumed outside tests), so the dead end was only
 * reachable by typing it — but an advertised branch should not 404.
 *
 * Forwarding to the portal dashboard is safe for exactly the accounts that
 * are offered this branch: 'admin' is only ever granted alongside 'portal'
 * (see computeBranches), so anyone reaching here already has portal access.
 * Note this is NOT true of the 'app' (customer) branch — per that function's
 * comment an external customer must never see an internal shell — which is
 * why /app is deliberately left alone rather than given the same treatment.
 *
 * Replace this with the real admin shell when that port lands; the redirect
 * is a stopgap, not the destination.
 */
export default function AdminIndexPage() {
  redirect('/portal/dashboard');
}
