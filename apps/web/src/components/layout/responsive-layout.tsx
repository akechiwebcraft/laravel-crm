/**
 * Minimal responsive application shell: an icon rail (md and up) plus a navy
 * header band and a rounded content surface. Ported in spirit from
 * apps/portal/src/components/layout/responsive-layout.tsx — the source also
 * renders a mobile drawer triggered from the header's `<MobileNav>`; still
 * left out here, though `portalNavSections` has grown past the single-item
 * table this comment used to justify it with (dashboard, notifications,
 * notes — see src/components/shell/sidebar.tsx's own comment): below `md`
 * the sidebar is hidden and there is genuinely no on-screen link to
 * Notifications/Notes other than the header bell's "View all" and the
 * dashboard widgets' own links. Not fixed in this pass — a real mobile
 * drawer is its own scoped addition (a Sheet/overlay + focus trap, not a
 * one-line change) and this pass's mandate was porting the notifications/
 * notes pages themselves, not app-shell mobile chrome. Flagged here honestly
 * rather than leaving the old (now-inaccurate) justification in place.
 */
import { Header } from '@/components/shell/header';
import { Sidebar } from '@/components/shell/sidebar';

export function ResponsiveLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-header text-foreground">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <div className="hidden md:block">
        <Sidebar />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <Header />

        <main
          id="main-content"
          tabIndex={0}
          className="mx-2 mt-0 flex-1 overflow-y-auto rounded-t-2xl bg-background shadow-lg focus:outline-none sm:mx-3 md:mx-4"
        >
          <div className="mx-auto w-full max-w-[96rem] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
