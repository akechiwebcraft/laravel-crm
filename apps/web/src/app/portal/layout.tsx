import './portal.css';

/**
 * Outermost /portal branch layout. Applies to EVERY route under /portal/*,
 * including src/app/portal/login/page.tsx — so its only job is importing the
 * Projectile theme CSS (so @rocketcrm/ui components render correctly-themed
 * everywhere in the branch, signed in or not). It renders no chrome and does
 * no auth check of its own: the real authenticated shell (session/RBAC
 * providers, ResponsiveLayout sidebar+header, CommandPalette, and the
 * redirect-when-signed-out guard) lives one level down, in
 * src/app/portal/(authenticated)/layout.tsx — see that file's own comment
 * for why the guard can't live here (it would wrap /portal/login too and
 * redirect it to itself).
 *
 * Previously (collapse-plan Phase 2's first pass) this file WAS the whole
 * /portal layout, deliberately minimal because neither the app shell nor
 * `/portal/login` existed yet — an anonymous visitor 404'd at the proxy's
 * redirect target. Both now exist (see docs/MASTER_PROGRESS.md's entry for
 * this pass), so that gap is closed; this comment replaces the stale one
 * that used to describe it.
 */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
