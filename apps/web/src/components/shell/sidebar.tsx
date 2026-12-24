'use client';

/**
 * Minimal portal icon rail. Ported in spirit (not verbatim) from
 * apps/portal/src/components/shell/sidebar.tsx: the source rail supports
 * pinning/unpinning modules onto/off a customizable rail
 * (PinnedNavProvider) plus a "more modules" overflow popover, both of which
 * only matter once there are enough real destinations to need curating.
 * apps/web's `portalNavSections` (src/lib/portal-nav.ts) has three entries
 * today (dashboard, notifications, notes) — still short of needing an
 * overflow — so this renders a plain, unpinnable list — add the
 * pin/overflow affordances back once Phase 3 gives the rail enough items to
 * need them.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@rocketcrm/ui';
import { publicEnv } from '@/lib/env';
import { useVisibleNav } from './use-visible-nav';

export function Sidebar() {
  const pathname = usePathname();
  const sections = useVisibleNav();

  return (
    <nav
      aria-label="Portal navigation"
      className="flex h-full w-56 flex-col gap-1 border-r border-white/10 bg-header px-3 py-4 text-header-foreground"
    >
      <Link href="/portal/dashboard" className="mb-4 px-2 text-sm font-semibold tracking-tight">
        {publicEnv.portalName}
      </Link>

      {sections.map((section, i) => (
        <div key={section.label ?? i} className="flex flex-col gap-0.5">
          {section.label && (
            <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-header-foreground/50">
              {section.label}
            </p>
          )}
          {section.items.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-md px-2 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-white/10 text-header-foreground'
                    : 'text-header-foreground/70 hover:bg-white/5 hover:text-header-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
